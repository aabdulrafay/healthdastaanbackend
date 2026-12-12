import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Request } from 'express';
import { SessionService } from '../session.service';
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
    private readonly sessions: SessionService,
  ) {
    const secret =
      configService.get<string>('app.jwt.accessSecret') ||
      process.env.JWT_ACCESS_SECRET;

    if (!secret) {
      throw new Error('JWT_ACCESS_SECRET is not configured');
    }

    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: true,
      passReqToCallback: true,
      secretOrKey: secret,
      algorithms: ['HS256'],
    });
  }

  async validate(request: Request, payload: JwtPayload) {
    const accessExpired = typeof payload?.exp !== 'number' || payload.exp * 1000 <= Date.now();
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

    if (accessExpired && (payload.type || !payload.fid)) {
      throw new UnauthorizedException('Access credential has expired.');
    }

    if (payload.type === 'client_credentials') {
      const apiClient = await this.authRepository.findApiClientById(payload.sub);
      if (!apiClient) {
        throw new UnauthorizedException({
          errorCode: 'UNAUTHORIZED',
          message: 'API client could not be authenticated.',
        });
      }
      if (apiClient.status !== 'active' || apiClient.organization?.status !== 'verified') {
        throw new ForbiddenException({
          errorCode: 'API_CLIENT_DISABLED',
          message: 'Your API client is disabled. Contact support for assistance.',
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
        message: 'Account is unavailable. Contact support if you need help.'
      });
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

    const foreground =
      !accessExpired &&
      (!user.adminProfile || (payload.mfaVerified === true && user.mfaEnabled)) &&
      request.headers['x-background-request'] !== '1' &&
      request.route?.path !== '/v1/auth/session';
    const session = await this.sessions.authenticate(
      user.id, payload.fid, Boolean(user.adminProfile), foreground, payload.activeRole,
    );
    if (accessExpired) throw new UnauthorizedException('Access credential has expired.');

    const mfaVerified = Boolean(
      payload.mfaVerified === true && session.mfaVerified && user.adminProfile && user.mfaEnabled,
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
      sessionStatus: session.status,
    };
  }
}
