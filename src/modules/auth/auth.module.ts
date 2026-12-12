import { Module, forwardRef } from '@nestjs/common';
import { PassportModule } from '@nestjs/passport';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { DatabaseModule } from 'src/database/database.module';
import { AuthController } from './auth.controller';
import { IdentityRevealController } from './identity-reveal.controller';
import { AuthService } from './auth.service';
import { SessionPolicy } from './session-policy';
import { SessionService } from './session.service';
import { AdminSessionsController } from './admin-sessions.controller';
import { AuthRepository } from './auth.repository';
import { JwtStrategy } from './strategies/jwt.strategy';
import { OrganizationsModule } from '../organizations/organizations.module';
import { AuditModule } from '../audit/audit.module';
import { IdentityModule } from '../identity/identity.module';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [
    DatabaseModule,
    ConfigModule,
    AuditModule,
    IdentityModule,
    NotificationsModule,
    forwardRef(() => OrganizationsModule),
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const secret =
          configService.get<string>('app.jwt.accessSecret') ||
          process.env.JWT_ACCESS_SECRET;
        if (!secret) {
          throw new Error('JWT_ACCESS_SECRET must be configured');
        }
        return {
          secret,
          verifyOptions: { algorithms: ['HS256' as const] },
          signOptions: {
            algorithm: 'HS256' as const,
            expiresIn:
              configService.get<string>('app.jwt.accessExpiration') ||
              process.env.JWT_ACCESS_EXPIRATION ||
              '15m',
          },
        };
      },
    }),
  ],
  controllers: [AuthController, IdentityRevealController, AdminSessionsController],
  providers: [AuthService, AuthRepository, JwtStrategy, SessionPolicy, SessionService],
  exports: [AuthService, AuthRepository, JwtStrategy, PassportModule, JwtModule],
})
export class AuthModule {}
