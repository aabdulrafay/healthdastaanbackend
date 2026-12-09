import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { writeFileSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';

async function exportOpenApi() {
  if (!process.env.NODE_ENV) {
    process.env.NODE_ENV = 'test';
  }
  if (!process.env.JWT_ACCESS_SECRET) {
    process.env.JWT_ACCESS_SECRET = 'openapi_export_jwt_access_secret_min_32_chars';
  }
  if (!process.env.JWT_REFRESH_SECRET) {
    process.env.JWT_REFRESH_SECRET = 'openapi_export_jwt_refresh_secret_min_32_chars';
  }
  if (!process.env.CNIC_HMAC_SECRET) {
    process.env.CNIC_HMAC_SECRET = 'openapi_export_cnic_hmac_secret_min_32_chars';
  }
  if (!process.env.CNIC_ENCRYPTION_KEY) {
    process.env.CNIC_ENCRYPTION_KEY = 'openapi_export_cnic_enc_key_32b!';
  }

  const [{ AppModule }, { buildOpenApiDocument }] = await Promise.all([
    import('../src/app.module'),
    import('../src/swagger.config'),
  ]);
  const app = await NestFactory.create(AppModule, { logger: false, abortOnError: false });
  app.setGlobalPrefix('v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: false },
      stopAtFirstError: false,
    }),
  );

  const document = buildOpenApiDocument(app);
  const outPath = join(process.cwd(), 'docs', '03-api', 'openapi.json');
  mkdirSync(dirname(outPath), { recursive: true });
  writeFileSync(outPath, JSON.stringify(document, null, 2) + '\n', 'utf8');

  await app.close();
  console.log(`Exported OpenAPI specification to ${outPath}`);
  process.exit(0);
}

exportOpenApi().catch((err) => {
  console.error('Failed to export OpenAPI specification:', err);
  process.exit(1);
});
