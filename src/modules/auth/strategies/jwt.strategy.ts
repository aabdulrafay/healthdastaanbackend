import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { AuthRepository } from '../auth.repository';

export interface JwtPayload {
  sub: string;
  roles: string[];
  role?: string;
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
      process.env.JWT_ACCESS_SECRET ||
      'dev_jwt_access_secret_change_in_production_min_32_chars';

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

    const user = await this.authRepository.findUserById(payload.sub);
    if (!user) {
      throw new UnauthorizedException('User account not found');
    }

    if (user.status === 'suspended' || user.status === 'locked' || user.status === 'blocked') {
      throw new UnauthorizedException(
        user.blockedReason
          ? `Account is ${user.status}: ${user.blockedReason}`
          : `Account is ${user.status}`,
      );
    }

    const roles: string[] = [];
    if (user.patient) roles.push('patient');
    if (user.practitioner) roles.push('practitioner');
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
    if (roles.length === 0 && user.role) roles.push(user.role);

    const fullName = user.patient
      ? `${user.patient.givenName} ${user.patient.familyName}`.trim()
      : user.practitioner
        ? `${user.practitioner.givenName} ${user.practitioner.familyName}`.trim()
        : null;

    return {
      id: user.id,
      roles,
      role: roles[0] || user.role,
      status: user.status,
      nationalityCode: user.nationalityCode || null,
      fullName,
      email: user.email,
      phone: user.phone,
      patientId: user.patient?.id || null,
      practitionerId: user.practitioner?.id || null,
    };
  }
}
