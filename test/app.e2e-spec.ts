import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';

jest.setTimeout(30000);

describe('HealthController (e2e)', () => {
  let app: INestApplication;
  const mockPrismaService = {
    onModuleInit: jest.fn().mockResolvedValue(undefined),
    onModuleDestroy: jest.fn().mockResolvedValue(undefined),
    isHealthy: jest.fn().mockResolvedValue(true),
    $connect: jest.fn().mockResolvedValue(undefined),
    $disconnect: jest.fn().mockResolvedValue(undefined),
    systemFeatureFlag: {
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue({}),
    },
  };

  beforeAll(async () => {
    // Set minimal environment variables for test execution if not present
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL =
      process.env.DATABASE_URL ||
      'postgresql://healthdastaan_user:healthdastaan_dev_secret@localhost:5432/healthdastaan_db?schema=public';
    process.env.DATABASE_URL_UNPOOLED =
      process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
    process.env.JWT_ACCESS_SECRET =
      process.env.JWT_ACCESS_SECRET || 'dev_jwt_access_secret_change_in_production_min_32_chars';
    process.env.JWT_REFRESH_SECRET =
      process.env.JWT_REFRESH_SECRET || 'dev_jwt_refresh_secret_change_in_production_min_32_chars';
    process.env.CNIC_HMAC_SECRET =
      process.env.CNIC_HMAC_SECRET || 'dev_cnic_hmac_secret_key_minimum_32_characters_long';
    process.env.AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://localhost:8000';
    process.env.MINIO_ROOT_USER = process.env.MINIO_ROOT_USER || 'minioadmin';
    process.env.MINIO_ROOT_PASSWORD = process.env.MINIO_ROOT_PASSWORD || 'minioadmin';

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue(mockPrismaService)
      .compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('v1');
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('GET /v1/health returns health status payload and requestId header', async () => {
    const response = await request(app.getHttpServer()).get('/v1/health').expect(200);

    expect(response.headers['x-request-id']).toBeDefined();
    expect(response.body).toHaveProperty('status');
    expect(response.body).toHaveProperty('version');
    expect(response.body).toHaveProperty('time');
    expect(response.body).toHaveProperty('db');
    expect(response.body).toHaveProperty('ai');
    expect(['ok', 'error']).toContain(response.body.status);
    expect(response.body.db).toBe('ok');
    expect(['ok', 'down', 'unconfigured']).toContain(response.body.ai);
  });

  it('GET /v1/health respects custom X-Request-Id header', async () => {
    const customId = 'custom-test-trace-id-999';
    const response = await request(app.getHttpServer())
      .get('/v1/health')
      .set('x-request-id', customId)
      .expect(200);

    expect(response.headers['x-request-id']).toBe(customId);
  });
});
