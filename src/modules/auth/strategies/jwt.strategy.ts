import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { AuthRepository } from '../auth.repository';

export interface JwtPayload {
  sub: string;
  role: string;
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

    if (user.status === 'suspended' || user.status === 'locked') {
      throw new UnauthorizedException(`Account is ${user.status}`);
    }

    return {
      id: user.id,
      role: user.role,
      status: user.status,
      email: user.email,
      phone: user.phone,
      patientId: user.patient?.id || null,
      practitionerId: user.practitioner?.id || null,
    };
  }
}
