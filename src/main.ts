import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { Logger } from 'nestjs-pino';
import helmet from 'helmet';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule, {
    bufferLogs: true,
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
  app.use(helmet());
  app.enableCors({
    origin: corsOrigins,
    credentials: true,
  });

  // Global Prefix: URI versioning (/v1)
  app.setGlobalPrefix('v1');

  // Global ValidationPipe: strict DTO validation
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );

  // Swagger OpenAPI Documentation at /v1/docs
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

  await app.listen(port);
  pinoLogger.log(`HealthDastaan backend running on port ${port} with prefix /v1`);
  pinoLogger.log(`Swagger OpenAPI documentation available at http://localhost:${port}/v1/docs`);
}

bootstrap();
