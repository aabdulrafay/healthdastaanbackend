import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import { SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { createValidationException } from '../common/validators/validation-error.util';
import { buildOpenApiDocument } from '../swagger.config';

export function configureHttpSecurity(app: NestExpressApplication, config: ConfigService) {
  app.disable('x-powered-by');
  app.use(helmet());
  app.enableCors({
    origin: (origin, callback) => callback(null,
      !origin || config.get<string[]>('app.security.corsAllowedOrigins', []).includes(origin)),
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Origin', 'X-Requested-With', 'X-Background-Request', 'Content-Type',
      'Accept', 'Authorization', 'X-Request-Id',
    ],
    exposedHeaders: ['X-Request-Id'],
    credentials: true,
    optionsSuccessStatus: 204,
  });
  app.useBodyParser('json', { limit: '100kb' });
  app.useBodyParser('urlencoded', { extended: true, limit: '100kb', parameterLimit: 1000 });

  app.setGlobalPrefix('v1');
  app.useGlobalPipes(new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    transformOptions: { enableImplicitConversion: false },
    exceptionFactory: createValidationException,
  }));

  if (config.get('app.env') !== 'production' && config.get<boolean>('app.enableSwagger', false)) {
    SwaggerModule.setup('v1/docs', app, buildOpenApiDocument(app));
  }
}
