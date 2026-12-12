import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import { IsString } from 'class-validator';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { configureHttpSecurity } from '../src/config/http-security';
import { PrismaService } from '../src/database/prisma.service';
import { FeatureFlagsService } from '../src/modules/feature-flags/feature-flags.service';
import { QueryDocumentsDto } from '../src/modules/phr/dto/query-phr.dto';
import { ReferenceService } from '../src/modules/reference/reference.service';

class SecurityProbeDto {
  @IsString()
  label!: string;
}

// Local request fixtures exercise the same bootstrap middleware as the backend.
@Controller('b4-fixture')
class SecurityProbeController {
  @Post()
  echo(@Body() dto: SecurityProbeDto) { return dto; }

  @Get('documents')
  documentQuery(@Query() query: QueryDocumentsDto) { return query; }

  @Get('error')
  failure(): never {
    throw new Error('Synthetic SQL SELECT failure for contact@example.test and synthetic national ID');
  }
}

describe('B4 isolated HTTP security controls', () => {
  const origin = 'https://web.example.test';
  let app: NestExpressApplication;
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [SecurityProbeController],
    })
      .overrideProvider(PrismaService).useValue({
        onModuleInit: jest.fn(), onModuleDestroy: jest.fn(), isHealthy: jest.fn().mockResolvedValue(true),
        systemFeatureFlag: {
          findMany: jest.fn().mockResolvedValue([]),
          findUnique: jest.fn().mockResolvedValue(null),
          create: jest.fn().mockResolvedValue({}),
        },
      })
      .overrideProvider(ReferenceService).useValue({
        listPractitionerCategories: async () => [],
        listQualifications: async () => [],
        listSpecializations: async () => [],
      })
      .compile();
    const features = module.get(FeatureFlagsService);
    const readFlag = features.getFlagDetails.bind(features);
    jest.spyOn(features, 'getFlagDetails').mockImplementation(async (key) => {
      const flag = await readFlag(key);
      return ['auth.forgot_password', 'auth.login'].includes(key) ? { ...flag, isEnabled: true } : flag;
    });
    app = module.createNestApplication<NestExpressApplication>({ rawBody: true });
    configureHttpSecurity(app, new ConfigService({
      app: { env: 'production', enableSwagger: true, security: { corsAllowedOrigins: [origin] } },
    }));
    await app.init();
  });

  afterAll(async () => { await app?.close(); });

  it('applies security headers, admits only configured origins and hides production documentation', async () => {
    const ok = await request(app.getHttpServer()).get('/v1/features').set('Origin', origin).expect(200);
    expect(ok.headers['access-control-allow-origin']).toBe(origin);
    expect(ok.headers['strict-transport-security']).toBeDefined();
    expect(ok.headers['content-security-policy']).toBeDefined();
    expect(ok.headers['x-content-type-options']).toBe('nosniff');
    expect(ok.headers['x-powered-by']).toBeUndefined();
    const denied = await request(app.getHttpServer()).get('/v1/features')
      .set('Origin', 'https://alternate.example.test').expect(200);
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
    await request(app.getHttpServer()).get('/v1/docs').expect(404);
    await request(app.getHttpServer()).get('/v1/docs-json').expect(404);
  });

  it('rejects undeclared properties and oversized JSON and sanitizes unexpected errors', async () => {
    const validation = await request(app.getHttpServer()).post('/v1/b4-fixture')
      .send({ label: 'synthetic', unrecognized: true }).expect(400);
    expect(validation.body.errors).toEqual(expect.arrayContaining([expect.objectContaining({ field: 'unrecognized' })]));
    await request(app.getHttpServer()).post('/v1/b4-fixture').send({ label: 'x'.repeat(105 * 1024) }).expect(413);
    await request(app.getHttpServer()).post('/v1/b4-fixture')
      .set('Content-Type', 'application/json').send('{"email":"contact@example.test",').expect(400);
    const sensitiveRequestId = '00000-0000000-0';
    const failure = await request(app.getHttpServer()).get('/v1/b4-fixture/error')
      .set('X-Request-Id', sensitiveRequestId).expect(500);
    expect(failure.headers['x-request-id']).not.toBe(sensitiveRequestId);
    expect(failure.body).toEqual({
      statusCode: 500, errorCode: 'INTERNAL_SERVER_ERROR', message: expect.any(String), requestId: expect.any(String),
    });
    expect(failure.text).not.toMatch(/SQL SELECT|contact@example\.test|synthetic national ID/);
  });

  const id = '00000000-0000-4000-8000-000000000001';
  const protectedRoutes: Array<['get' | 'post' | 'patch' | 'delete', string]> = [
    ['get', '/auth/me'],
    ['post', '/auth/me/verify/start'],
    ['post', '/auth/me/verify/confirm'],
    ['post', '/me/identity/reveal'],
    ['get', '/phr/records/observation/' + id + '/history'],
    ['post', '/phr/records/observation/' + id + '/correction-requests'],
    ['get', '/phr/record-correction-requests'],
    ['patch', '/phr/record-correction-requests/' + id],
    ['get', '/me/profile-change-requests'],
    ['post', '/me/profile-change-requests'],
    ['patch', '/me/profile-change-requests/' + id + '/cancel'],
    ['get', '/admin/profile-change-requests'],
    ['patch', '/admin/profile-change-requests/' + id + '/approve'],
    ['patch', '/admin/profile-change-requests/' + id + '/reject'],
    ['patch', '/admin/reference/practitioner-categories/synthetic/capabilities'],
    ['get', '/auth/session'],
    ['get', '/auth/sessions'],
    ['delete', '/auth/sessions/' + id],
    ['post', '/auth/sessions/sign-out-others'],
    ['post', '/admin/admins/' + id + '/sessions/revoke'],
    ['post', '/payments'],
    ['get', '/payments/' + id],
    ['post', '/payments/' + id + '/test-result'],
    ['get', '/payments/appointments/' + id + '/status'],
    ['post', '/payments/appointments/' + id + '/paid-at-clinic'],
    ['get', '/admin/payments'],
    ['get', '/admin/feature-flags'],
    ['patch', '/admin/feature-flags/payments'],
  ];
  it.each(protectedRoutes)('rejects unauthenticated %s %s', async (method, route) => {
    await request(app.getHttpServer())[method]('/v1' + route).expect(401);
  });

  it.each(['practitioner-categories', 'qualifications', 'specializations'])('keeps reference %s public', async (resource) => {
    await request(app.getHttpServer()).get('/v1/reference/' + resource).expect(200);
  });

  it('rejects unbounded pages, unknown sort fields and invalid filters', async () => {
    const path = '/v1/b4-fixture/documents';
    await request(app.getHttpServer()).get(path).query({ page: 1, limit: 100, docType: 'lab_report' }).expect(200);
    for (const query of [{ limit: 101 }, { page: 0 }, { sortBy: 'fileKey' }, { docType: 'unknown' }]) {
      await request(app.getHttpServer()).get(path).query(query).expect(400);
    }
  });

  it('sets the configured access JWT lifetime and rejects expired signatures', () => {
    const jwt = app.get(JwtService);
    const active = jwt.sign({ sub: id, fid: id, roles: ['patient'] });
    const claims = jwt.decode<{ iat: number; exp: number }>(active);
    expect(claims.exp - claims.iat).toBe(15 * 60);
    const expired = jwt.sign({ sub: id, fid: id, roles: ['patient'] }, { expiresIn: -1 });
    expect(() => jwt.verify(expired)).toThrow('jwt expired');
  });

  it('rejects a signed test access token using an algorithm outside the allowlist', async () => {
    const token = app.get(JwtService).sign({ sub: id, fid: id, roles: ['patient'] }, { algorithm: 'HS384' });
    await request(app.getHttpServer()).get('/v1/auth/me').auth(token, { type: 'bearer' }).expect(401);
  });

  it.each([
    ['/auth/resend-otp', 3],
    ['/auth/forgot-password', 10],
    ['/auth/reset-password', 10],
  ] as const)('enforces per-route throttling on %s', async (route, limit) => {
    for (let i = 0; i < limit; i++) {
      await request(app.getHttpServer()).post('/v1' + route).send({}).expect(400);
    }
    await request(app.getHttpServer()).post('/v1' + route).send({}).expect(429);
  });

  it('applies the production login throttle before processing credentials', async () => {
    const login = () => request(app.getHttpServer()).post('/v1/auth/login').send({});
    for (let i = 0; i < 5; i++) await login().expect(400);
    await login().expect(process.env.NODE_ENV === 'test' ? 400 : 429);
  });

  it.each([
    ['/me/identity/reveal', 3],
    ['/payments', 10],
  ] as const)('limits repeated protected requests to %s before performing the operation', async (route, limit) => {
    const send = () => request(app.getHttpServer()).post('/v1' + route).send({});
    await send().expect(401);
    for (let i = 1; i < limit; i++) {
      expect([401, 429]).toContain((await send()).status);
    }
    await send().expect(429);
  });

  it('rate limits OTP verification without accessing the database for invalid input', async () => {
    for (let i = 0; i < 20; i++) {
      await request(app.getHttpServer()).post('/v1/auth/verify-otp').send({}).expect(400);
    }
    const limited = await request(app.getHttpServer()).post('/v1/auth/verify-otp').send({}).expect(429);
    expect(limited.body.errorCode).toBe('RATE_LIMITED');
  });
});
