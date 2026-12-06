import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { AuthRepository } from '../auth.repository';

export interface JwtPayload {
  sub: string;
  type?: string;
  scope?: string;
  aud?: string | string[];
  jti?: string;
  purpose?: string;
  roles: string[];
  role?: string;
  activeRole?: string;
  organizationId?: string;
  scopes?: string[];
  fid?: string;
  mfaVerified?: boolean;
  email?: string | null;
  phone?: string | null;
  iat?: number;
  exp?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
  constructor(
    private readonly configService: ConfigService,
    private readonly authRepository: AuthRepository,
  ) {
    const secret =
      configService.get<string>('app.jwt.accessSecret') ||
      process.env.JWT_ACCESS_SECRET;

    if (!secret) {
      throw new Error('JWT_ACCESS_SECRET is not configured');
    }

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: JwtPayload) {
    if (!payload?.sub) {
      throw new UnauthorizedException({
        errorCode: 'UNAUTHORIZED',
        message: 'Invalid token payload',
      });
    }

    if (payload.type === 'mfa_challenge') {
      throw new UnauthorizedException({
        errorCode: 'UNAUTHORIZED',
        message: 'MFA challenge token cannot be used as an access token',
      });
    }

    if (payload.type === 'client_credentials') {
      const apiClient = await this.authRepository.findApiClientById(payload.sub);
      if (!apiClient || apiClient.status !== 'active') {
        throw new UnauthorizedException({
          errorCode: 'UNAUTHORIZED',
          message: 'API client is missing or revoked',
        });
      }
      if (!apiClient.organization || apiClient.organization.status !== 'verified') {
        throw new UnauthorizedException({
          errorCode: 'UNAUTHORIZED',
          message: 'API client organization is not verified',
        });
      }
      return {
        id: apiClient.id,
        roles: ['api_client'],
        activeRole: 'api_client',
        status: 'active',
        patientId: null,
        practitionerId: null,
        organizationIds: [apiClient.organizationId],
        scopes: apiClient.scopes || [],
        isApiClient: true,
      };
    }

    // Limited practitioner_application session token (AUTH_FLOWS.md g, S2-05)
    if (
      payload.type === 'practitioner_application' ||
      payload.aud === 'practitioner_application'
    ) {
      if (
        payload.type !== 'practitioner_application' ||
        payload.aud !== 'practitioner_application' ||
        payload.scope !== 'practitioner_application' ||
        !payload.jti
      ) {
        throw new UnauthorizedException({
          errorCode: 'UNAUTHORIZED',
          message: 'Invalid application session token',
        });
      }

      if (typeof this.authRepository.findActiveApplicationSession === 'function') {
        const appSession = await this.authRepository.findActiveApplicationSession(
          payload.jti,
          payload.sub,
        );
        if (!appSession) {
          throw new UnauthorizedException({
            errorCode: 'UNAUTHORIZED',
            message: 'Application session is invalid or has been revoked',
          });
        }
      }

      const user = await this.authRepository.findUserById(payload.sub);
      if (!user) {
        throw new UnauthorizedException({
          errorCode: 'UNAUTHORIZED',
          message: 'User account not found',
        });
      }
      if (user.lockedUntil && user.lockedUntil > new Date()) {
        throw new UnauthorizedException({
          errorCode: 'UNAUTHORIZED',
          message: 'Account is temporarily locked',
        });
      }
      if (user.status !== 'active') {
        throw new UnauthorizedException({
          errorCode: 'UNAUTHORIZED',
          message: 'Account is not active',
        });
      }
      if (!user.practitioner) {
        throw new UnauthorizedException({
          errorCode: 'UNAUTHORIZED',
          message: 'Practitioner application not found',
        });
      }

      return {
        id: user.id,
        roles: ['practitioner_application'],
        role: 'practitioner_application',
        activeRole: 'practitioner_application',
        status: user.status,
        nationalityCode: user.nationalityCode || null,
        fullName: `${user.practitioner.givenName} ${user.practitioner.familyName}`.trim(),
        email: user.email,
        phone: user.phone,
        patientId: null,
        practitionerId: user.practitioner.id,
        practitionerVerificationStatus: user.practitioner.verificationStatus,
        organizationIds: [],
        isApplicationSession: true,
        applicationSessionId: payload.jti,
      };
    }

    // S2-22: Require a revocable session family (`fid`) for human access tokens
    if (!payload.fid) {
      throw new UnauthorizedException({
        errorCode: 'UNAUTHORIZED',
        message: 'Session family identifier is required',
      });
    }

    const user = await this.authRepository.findUserById(payload.sub);
    if (!user) {
      throw new UnauthorizedException({
        errorCode: 'UNAUTHORIZED',
        message: 'User account not found',
      });
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new UnauthorizedException({
        errorCode: 'UNAUTHORIZED',
        message: 'Account is temporarily locked',
      });
    }

    if (user.status !== 'active') {
      throw new UnauthorizedException({
        errorCode: 'UNAUTHORIZED',
        message: user.blockedReason
          ? `Account is ${user.status}: ${user.blockedReason}`
          : `Account is ${user.status}`,
      });
    }

    if (typeof this.authRepository.hasActiveSessionInFamily === 'function') {
      const hasActiveSession = await this.authRepository.hasActiveSessionInFamily(
        payload.sub,
        payload.fid,
      );
      if (!hasActiveSession) {
        throw new UnauthorizedException({
          errorCode: 'UNAUTHORIZED',
          message: 'Session has been revoked',
        });
      }
    }

    // Recompute active, administrator-approved roles dynamically from live database state
    const roles: string[] = [];
    if (user.patient) {
      roles.push('patient');
    }

    const isPractitionerApproved = Boolean(
      user.practitioner && user.practitioner.verificationStatus === 'approved',
    );
    if (isPractitionerApproved) {
      roles.push('practitioner');
    }

    const verifiedMemberships = (user.organizationMembers || []).filter(
      (m: any) => m.status === 'active' && m.organization?.status === 'verified',
    );
    if (verifiedMemberships.length > 0) {
      roles.push('org_staff');
      for (const m of verifiedMemberships) {
        if (m.staffRole && !roles.includes(`org_${m.staffRole}`)) {
          roles.push(`org_${m.staffRole}`);
        }
      }
    }

    if (user.adminProfile) {
      roles.push('admin');
      if (user.adminProfile.isSuperAdmin && !roles.includes('super_admin')) {
        roles.push('super_admin');
      }
      if (Array.isArray(user.adminProfile.roles)) {
        user.adminProfile.roles.forEach((r: string) => {
          if (!roles.includes(r)) roles.push(r);
        });
      }
    }

    if (roles.length === 0 && user.role === 'patient') {
      roles.push('patient');
    }

    if (roles.length === 0) {
      throw new UnauthorizedException({
        errorCode: 'UNAUTHORIZED',
        message: 'Account does not have an approved active role',
      });
    }

    if (payload.activeRole && !roles.includes(payload.activeRole)) {
      throw new UnauthorizedException({
        errorCode: 'UNAUTHORIZED',
        message: 'Requested active role is no longer approved or active',
      });
    }

    const fullName = user.patient
      ? `${user.patient.givenName} ${user.patient.familyName}`.trim()
      : user.practitioner
        ? `${user.practitioner.givenName} ${user.practitioner.familyName}`.trim()
        : null;

    const mfaVerified = Boolean(
      payload.mfaVerified === true && user.adminProfile && user.mfaEnabled,
    );

    return {
      id: user.id,
      roles,
      role: payload.activeRole || roles[0] || user.role,
      activeRole: payload.activeRole || roles[0] || user.role,
      status: user.status,
      nationalityCode: user.nationalityCode || null,
      fullName,
      email: user.email,
      phone: user.phone,
      patientId: user.patient?.id || null,
      practitionerId: isPractitionerApproved ? user.practitioner?.id || null : null,
      practitionerVerificationStatus: user.practitioner?.verificationStatus || null,
      organizationIds: verifiedMemberships.map((m: any) => m.organizationId),
      fid: payload.fid,
      mfaVerified,
    };
  }
}
