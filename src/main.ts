import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import helmet from 'helmet';
import { join } from 'path';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: true,
  });

  // Serve static assets from public/ (e.g. public/logo/ for emails and UI branding)
  app.useStaticAssets(join(process.cwd(), 'public'), {
    prefix: '/public/',
  });

  // Attach nestjs-pino structured logger
  const pinoLogger = app.get(Logger);
  app.useLogger(pinoLogger);

  const configService = app.get(ConfigService);
  const port = configService.get<number>('app.port', 3000);
  const corsOrigins = configService.get<string[]>('app.security.corsAllowedOrigins', [
    'http://localhost:3000',
  ]);

  // Security Middleware
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  const defaultAllowedOrigins = [
    'http://localhost:3000',
    'http://localhost:3001',
    'http://localhost:5173',
    'https://healthdastaan.com',
    'https://www.healthdastaan.com',
    'https://admin.healthdastaan.com',
  ];

  const allowedOriginsSet = new Set([...defaultAllowedOrigins, ...corsOrigins]);
  const allowAll = corsOrigins.includes('*');

  app.enableCors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g. mobile apps, curl, server-to-server)
      if (!origin) {
        return callback(null, true);
      }

      if (allowAll) {
        return callback(null, true);
      }

      const isAllowed =
        allowedOriginsSet.has(origin) ||
        /^https?:\/\/localhost(:\d+)?$/.test(origin) ||
        /^https?:\/\/127\.0\.0\.1(:\d+)?$/.test(origin) ||
        /^https:\/\/([a-z0-9-]+\.)*healthdastaan\.com$/.test(origin);

      if (isAllowed) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: [
      'Origin',
      'X-Requested-With',
      'Content-Type',
      'Accept',
      'Authorization',
      'X-Request-Id',
      'x-request-id',
    ],
    exposedHeaders: ['X-Request-Id', 'x-request-id'],
    credentials: true,
    preflightContinue: false,
    optionsSuccessStatus: 204,
  });

  // Global Prefix: URI versioning (/v1)
  app.setGlobalPrefix('v1');

  // Global ValidationPipe: strict DTO validation (ADR-BE-001)
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
      stopAtFirstError: false,
    }),
  );

  // Swagger OpenAPI Documentation at /v1/docs (Hidden in production for security, unless explicitly enabled via ENABLE_SWAGGER=true)
  const enableSwagger = configService.get<boolean>('app.enableSwagger', false);

  if (enableSwagger) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('HealthDastaan API')
      .setDescription(
        'HealthDastaan Backend - Modular Monolith for Personal Health Records (FHIR R4), Mental Health & AI Recommender',
      )
      .setVersion('1.0.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('v1/docs', app, document);
    pinoLogger.log(`Swagger OpenAPI documentation available at http://localhost:${port}/v1/docs`);
  } else {
    pinoLogger.log(
      'Swagger documentation is disabled in production for security (anti-reconnaissance)',
    );
  }

  await app.listen(port);
  pinoLogger.log(`HealthDastaan backend running on port ${port} with prefix /v1`);
}

bootstrap();
