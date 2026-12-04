import { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, OpenAPIObject } from '@nestjs/swagger';

export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const swaggerConfig = new DocumentBuilder()
    .setTitle('HealthDastaan API')
    .setDescription(
      'HealthDastaan Backend - Modular Monolith for Personal Health Records (FHIR R4), Mental Health & AI Recommender',
    )
    .setVersion('1.0.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
      },
      'JWT',
    )
    .build();

  return SwaggerModule.createDocument(app, swaggerConfig);
}
