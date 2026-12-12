import { randomUUID } from 'node:crypto';
import { safeRequestId } from './common/utils/api-error.util';
import { Module, NestModule, MiddlewareConsumer } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD, APP_FILTER } from '@nestjs/core';
import { LoggerModule } from 'nestjs-pino';
import configuration from './config/configuration';
import { validateEnv } from './config/env.validation';
import { RequestIdMiddleware } from './common/middleware/request-id.middleware';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { DatabaseModule } from './database/database.module';
import { HealthModule } from './modules/health/health.module';
import { AuthModule } from './modules/auth/auth.module';
import { PhrModule } from './modules/phr/phr.module';
import { FhirModule } from './modules/fhir/fhir.module';
import { ConsentModule } from './modules/consent/consent.module';
import { AppointmentsModule } from './modules/appointments/appointments.module';
import { MentalHealthModule } from './modules/mental-health/mental-health.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { AuditModule } from './modules/audit/audit.module';
import { FeatureFlagsModule } from './modules/feature-flags/feature-flags.module';
import { AdminModule } from './modules/admin/admin.module';
import { OrganizationsModule } from './modules/organizations/organizations.module';
import { IdentityModule } from './modules/identity/identity.module';
import { MailModule } from './modules/mail/mail.module';
import { SharedModule } from './modules/shared/shared.module';
import { ReferenceModule } from './modules/reference/reference.module';
import { PractitionersModule } from './modules/practitioners/practitioners.module';
import { ProfileChangesModule } from './modules/profile-changes/profile-changes.module';

@Module({
  imports: [
    // Configuration with fail-fast Zod validation
    ConfigModule.forRoot({
      isGlobal: true,
      load: [configuration],
      validate: validateEnv,
    }),

    // Structured JSON Logging via nestjs-pino (no secrets or bodies logged)
    LoggerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const isDev = config.get<string>('app.env') === 'development';
        return {
          pinoHttp: {
            level: isDev ? 'debug' : 'info',
            genReqId: (req) => safeRequestId(req.headers['x-request-id']) ?? randomUUID(),
            transport: isDev
              ? {
                  target: 'pino-pretty',
                  options: {
                    colorize: true,
                    singleLine: true,
                    translateTime: 'SYS:standard',
                  },
                }
              : undefined,
            // Redact sensitive headers and parameters
            redact: {
              paths: [
                'req.headers.authorization',
                'req.headers.cookie',
                'req.headers["set-cookie"]',
                'req.headers["x-api-key"]',
                'req.headers["x-payment-signature"]',
              ],
              remove: true,
            },
            // Explicitly do NOT log request or response bodies
            serializers: {
              req: (req: any) => ({
                id: req.id,
                method: req.method,
                route: req.raw?.route?.path,
                remoteAddress: req.remoteAddress,
              }),
              res: (res: any) => ({
                statusCode: res.statusCode,
              }),
            },
          },
        };
      },
    }),

    // Rate Limiting
    ThrottlerModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => [
        {
          ttl: config.get<number>('app.security.throttleTtl', 60) * 1000,
          limit: config.get<number>('app.security.throttleLimit', 100),
        },
      ],
    }),

    // Global Database Module
    DatabaseModule,

    // Health Check Probe
    HealthModule,

    // Modular Monolith Domain Modules
    AuthModule,
    PhrModule,
    FhirModule,
    ConsentModule,
    AppointmentsModule,
    MentalHealthModule,
    NotificationsModule,
    AuditModule,
    FeatureFlagsModule,
    AdminModule,
    OrganizationsModule,
    IdentityModule,
    MailModule,
    SharedModule,
    ReferenceModule,
    PractitionersModule,
    ProfileChangesModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    // Apply Request ID middleware to all routes
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}
