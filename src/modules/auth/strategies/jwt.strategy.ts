import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { AuthRepository } from '../auth.repository';

export interface JwtPayload {
  sub: string;
  type?: string;
  roles: string[];
  role?: string;
  activeRole?: string;
  organizationId?: string;
  scopes?: string[];
  fid?: string;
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
      throw new UnauthorizedException('Invalid token payload');
    }

    if (payload.type === 'client_credentials') {
      const apiClient = await this.authRepository.findApiClientById(payload.sub);
      if (!apiClient || apiClient.status !== 'active') {
        throw new UnauthorizedException('API client is missing or revoked');
      }
      if (!apiClient.organization || apiClient.organization.status !== 'verified') {
        throw new UnauthorizedException('API client organization is not verified');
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

    const user = await this.authRepository.findUserById(payload.sub);
    if (!user) {
      throw new UnauthorizedException('User account not found');
    }

    if (user.lockedUntil && user.lockedUntil > new Date()) {
      throw new UnauthorizedException('Account is temporarily locked');
    }

    if (user.status !== 'active') {
      throw new UnauthorizedException(
        user.blockedReason
          ? `Account is ${user.status}: ${user.blockedReason}`
          : `Account is ${user.status}`,
      );
    }

    // If token is bound to a refresh-token session family, ensure the session has not been revoked
    if (payload.fid && typeof this.authRepository.hasActiveSessionInFamily === 'function') {
      const hasActiveSession = await this.authRepository.hasActiveSessionInFamily(
        payload.sub,
        payload.fid,
      );
      if (!hasActiveSession) {
        throw new UnauthorizedException('Session has been revoked');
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

    // Reject tokens for accounts whose professional/organization approval is pending, rejected, or revoked
    if (roles.length === 0) {
      throw new UnauthorizedException('Account does not have an approved active role');
    }

    if (payload.activeRole && !roles.includes(payload.activeRole)) {
      throw new UnauthorizedException('Requested active role is no longer approved or active');
    }

    const fullName = user.patient
      ? `${user.patient.givenName} ${user.patient.familyName}`.trim()
      : user.practitioner
        ? `${user.practitioner.givenName} ${user.practitioner.familyName}`.trim()
        : null;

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
    };
  }
}
