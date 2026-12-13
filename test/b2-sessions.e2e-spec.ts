import { Controller, Get, INestApplication, UseGuards, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { Test } from '@nestjs/testing';
import { RefreshToken } from '@prisma/client';
import { createHash, randomUUID } from 'crypto';
import * as request from 'supertest';
import { JwtAuthGuard } from '../src/common/guards/jwt-auth.guard';
import { GlobalExceptionFilter } from '../src/common/filters/global-exception.filter';
import { createValidationException } from '../src/common/validators/validation-error.util';
import { PrismaService } from '../src/database/prisma.service';
import { AdminSessionsController } from '../src/modules/auth/admin-sessions.controller';
import { AuthController } from '../src/modules/auth/auth.controller';
import { AuthRepository } from '../src/modules/auth/auth.repository';
import { AuthService } from '../src/modules/auth/auth.service';
import { SessionPolicy, SessionPortal } from '../src/modules/auth/session-policy';
import { SessionService } from '../src/modules/auth/session.service';
import { JwtStrategy } from '../src/modules/auth/strategies/jwt.strategy';
import { AuditService } from '../src/modules/audit/audit.service';
import { FeatureFlagsController } from '../src/modules/feature-flags/feature-flags.controller';
import { FeatureFlagsGuard, RequireFeatureFlag } from '../src/modules/feature-flags';
import { FeatureFlagsService } from '../src/modules/feature-flags/feature-flags.service';
import { OrganizationsService } from '../src/modules/organizations/organizations.service';

@Controller('b2-probe')
class SessionProbeController {
  @Get('protected')
  @UseGuards(JwtAuthGuard)
  protectedRoute() { return { ok: true }; }

  @Get('appointments')
  @UseGuards(FeatureFlagsGuard)
  @RequireFeatureFlag('appointments')
  appointments() { return { ok: true }; }

  @Get('failure')
  unexpected() { throw new Error('SELECT private_email FROM internal_table'); }
}

describe('B2 session and error HTTP contracts with isolated storage', () => {
  const secret = 'synthetic-access-credential-for-b2-http-tests';
  const start = new Date('2026-12-10T10:00:00Z');
  const adminId = randomUUID();
  const otherAdminId = randomUUID();
  const patientId = randomUUID();
  const doctorId = randomUUID();
  const orgId = randomUUID();
  const fakeUsers = new Map<string, {
    role: string;
    adminProfile?: { isSuperAdmin: boolean; roles: string[] };
    mfaEnabled?: boolean;
    patient?: { id: string };
    practitioner?: { id: string; verificationStatus: string };
    organizationMembers?: Array<{ status: string; organizationId: string; organization: { status: string } }>;
  }>([
    [adminId, { role: 'admin', adminProfile: { isSuperAdmin: true, roles: [] }, mfaEnabled: true }],
    [otherAdminId, { role: 'admin', adminProfile: { isSuperAdmin: false, roles: ['support_admin'] }, mfaEnabled: true }],
    [patientId, { role: 'patient', patient: { id: randomUUID() } }],
    [doctorId, { role: 'practitioner', practitioner: { id: randomUUID(), verificationStatus: 'approved' } }],
    [orgId, { role: 'org_staff', organizationMembers: [{ status: 'active', organizationId: randomUUID(), organization: { status: 'verified' } }] }],
  ]);
  const tokens = new Map<string, RefreshToken>();
  const audit = { logInTransaction: jest.fn() };
  const hash = (value: string) => createHash('sha256').update(value).digest('hex');
  const members = (where: any) => [...tokens.values()].filter((token) =>
    (!where.userId || token.userId === where.userId) &&
    (typeof where.familyId === 'string' ? token.familyId === where.familyId : token.familyId !== where.familyId?.not) &&
    (typeof where.id === 'string' ? token.id === where.id : !where.id || where.id.in.includes(token.id)) &&
    (where.revokedAt !== null || !token.revokedAt) &&
    (!where.expiresAt || token.expiresAt > where.expiresAt.gt) &&
    (!where.sessionExpiryCode || token.sessionExpiryCode !== null),
  );
  const tx = {
    refreshToken: {
      findFirst: async ({ where }: any) => members(where).sort((a, b) =>
        (b.revokedAt?.getTime() ?? Infinity) - (a.revokedAt?.getTime() ?? Infinity) || +b.createdAt - +a.createdAt,
      )[0],
      findMany: async ({ where }: any) => members(where),
      create: async ({ data }: { data: Partial<RefreshToken> }) => {
        const now = new Date();
        const row = {
          id: randomUUID(), createdAt: now, updatedAt: now, revokedAt: null,
          replacedById: null, sessionExpiryCode: null, ...data,
        } as RefreshToken;
        tokens.set(row.id, row);
        return row;
      },
      update: async ({ where, data }: any) => Object.assign(tokens.get(where.id)!, data),
      updateMany: async ({ where, data }: any) => {
        const rows = members(where);
        rows.forEach((token) => Object.assign(token, data));
        return { count: rows.length };
      },
    },
    adminProfile: { findUnique: async ({ where }: any) => fakeUsers.get(where.userId)?.adminProfile },
  };
  const rotationRepository = new AuthRepository({} as PrismaService);
  const repo = {
    findUserById: async (id: string) => fakeUsers.has(id) ? { id, status: 'active', ...fakeUsers.get(id) } : null,
    findApiClientById: async () => ({ status: 'revoked', organization: { status: 'verified' } }),
    findRefreshTokenByHash: async (tokenHash: string) => [...tokens.values()].find((token) => token.tokenHash === tokenHash),
    withSessionLock: async (_userId: string, callback: (transaction: typeof tx) => unknown) => callback(tx),
    rotateRefreshToken: rotationRepository.rotateRefreshToken.bind(rotationRepository),
  };
  const flags = {
    findMany: jest.fn().mockResolvedValue([
      { key: 'auth.register.patient', isEnabled: false, disabledReason: 'Internal operations note' },
      { key: 'appointments', isEnabled: false },
      { key: 'internal.synthetic', isEnabled: true },
    ]),
  };
  let app: INestApplication;
  let jwt: JwtService;

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [PassportModule.register({ defaultStrategy: 'jwt' }), JwtModule.register({ secret, signOptions: { expiresIn: '15m' } })],
      controllers: [AuthController, AdminSessionsController, FeatureFlagsController, SessionProbeController],
      providers: [AuthService, JwtStrategy, SessionPolicy, SessionService, FeatureFlagsService, FeatureFlagsGuard,
        { provide: ConfigService, useValue: new ConfigService({ app: { jwt: { accessSecret: secret } } }) },
        { provide: AuthRepository, useValue: repo }, { provide: AuditService, useValue: audit },
        { provide: PrismaService, useValue: { systemFeatureFlag: flags } },
        { provide: OrganizationsService, useValue: {} },
      ],
    }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, exceptionFactory: createValidationException }));
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();
    jwt = app.get(JwtService);
  });

  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'hrtime', 'performance', 'queueMicrotask'] });
    jest.setSystemTime(start);
    tokens.clear();
    audit.logInTransaction.mockClear();
  });

  afterEach(() => jest.useRealTimers());
  afterAll(async () => { await app?.close(); });

  function session(userId: string, portal: SessionPortal, createdAt = start, lastActivityAt = createdAt) {
    const raw = randomUUID();
    const role = fakeUsers.get(userId)!.role;
    const token: RefreshToken = {
      id: randomUUID(), userId, familyId: randomUUID(), tokenHash: hash(raw),
      sessionPortal: portal, sessionCreatedAt: createdAt, lastActivityAt, createdAt,
      updatedAt: createdAt, expiresAt: new Date(+start + 7 * 86400_000), revokedAt: null,
      replacedById: null, sessionExpiryCode: null, mfaVerified: role === 'admin',
      userAgent: 'Synthetic Browser', ipAddress: null,
    };
    tokens.set(token.id, token);
    const access = jwt.sign({ sub: userId, fid: token.familyId, roles: [role], activeRole: role, mfaVerified: token.mfaVerified });
    return { token, raw, access };
  }

  const get = (route: string, token: string) => request(app.getHttpServer()).get(route).auth(token, { type: 'bearer' });
  const refresh = (raw: string) => request(app.getHttpServer()).post('/v1/auth/refresh').send({ refreshToken: raw });
  const protectedRoute = '/v1/b2-probe/protected';

  it('uses the original idle limit for status polls, background access and refresh', async () => {
    const admin = session(adminId, 'admin');
    jest.setSystemTime(+start + 14 * 60_000);
    const status = await get('/v1/auth/session', admin.access).expect(200);
    expect(status.body.remainingSeconds).toBe(60);
    await get(protectedRoute, admin.access).set('X-Background-Request', '1').expect(200);
    expect(admin.token.lastActivityAt).toEqual(start);
    jest.setSystemTime(+start + 15 * 60_000);
    const expired = await get(protectedRoute, admin.access).set('X-Background-Request', '1').expect(401);
    expect(expired.body.errorCode).toBe('SESSION_IDLE_TIMEOUT');
    expect((await refresh(admin.raw).set('X-Background-Request', '1').expect(401)).body.errorCode).toBe('SESSION_IDLE_TIMEOUT');
    expect(admin.token.revokedAt).toEqual(new Date(+start + 15 * 60_000));
    expect(audit.logInTransaction).toHaveBeenCalledWith(tx, expect.objectContaining({ actionCode: 'ADMIN_SESSION_IDLE_EXPIRED' }));
  });

  it('rejects refresh first at the idle boundary and invalidates the existing access token', async () => {
    const admin = session(adminId, 'admin', new Date(+start - 15 * 60_000));
    expect((await refresh(admin.raw).expect(401)).body.errorCode).toBe('SESSION_IDLE_TIMEOUT');
    expect((await get(protectedRoute, admin.access).expect(401)).body.errorCode).toBe('SESSION_IDLE_TIMEOUT');
  });

  it('preserves original creation and activity on rotation and enforces the eight-hour cap', async () => {
    const admin = session(adminId, 'admin', new Date(+start - (8 * 3600 - 1) * 1000), new Date(+start - 5_000));
    const rotated = await refresh(admin.raw).set('X-Background-Request', '1').expect(200);
    const replacement = await repo.findRefreshTokenByHash(hash(rotated.body.refreshToken));
    expect(replacement).toMatchObject({
      sessionCreatedAt: admin.token.sessionCreatedAt, lastActivityAt: admin.token.lastActivityAt,
      familyId: admin.token.familyId, sessionPortal: 'admin', mfaVerified: true,
    });
    expect(admin.token.revokedAt).toEqual(start);
    expect(admin.token.replacedById).toBe(replacement?.id);
    jest.setSystemTime(+start + 1_000);
    expect((await get(protectedRoute, rotated.body.accessToken).expect(401)).body.errorCode).toBe('SESSION_EXPIRED');
    expect((await refresh(rotated.body.refreshToken).expect(401)).body.errorCode).toBe('SESSION_EXPIRED');
  });

  it.each(['doctor', 'org'] as const)('enforces the 30-minute %s portal timeout', async (portal) => {
    const userId = portal === 'doctor' ? doctorId : orgId;
    const portalSession = session(userId, portal, new Date(+start - 30 * 60_000));
    expect((await get(protectedRoute, portalSession.access).expect(401)).body.errorCode).toBe('SESSION_IDLE_TIMEOUT');
  });

  it('keeps mobile patient sessions renewable without a portal idle or age cap', async () => {
    const patient = session(patientId, 'mobile', new Date(+start - 2 * 86400_000));
    const rotated = await refresh(patient.raw).expect(200);
    await get(protectedRoute, rotated.body.accessToken).expect(200);
  });

  it('rejects an expired access token while its mobile refresh token is still valid', async () => {
    const patient = session(patientId, 'mobile');
    await get(protectedRoute, patient.access).expect(200);
    jest.setSystemTime(+start + 15 * 60_000);
    await get(protectedRoute, patient.access).expect(401);
    const rotated = await refresh(patient.raw).expect(200);
    await get(protectedRoute, rotated.body.accessToken).expect(200);
  });

  it('revokes the session family when a rotated refresh token is reused', async () => {
    const patient = session(patientId, 'mobile');
    const rotated = await refresh(patient.raw).expect(200);
    await get(protectedRoute, rotated.body.accessToken).expect(200);
    await refresh(patient.raw).expect(401);
    await refresh(rotated.body.refreshToken).expect(401);
    await get(protectedRoute, rotated.body.accessToken).expect(401);
  });

  it('lists own sessions, rejects another owner’s ID and signs out other sessions only', async () => {
    const current = session(adminId, 'admin');
    const other = session(adminId, 'admin');
    const third = session(adminId, 'admin');
    const foreign = session(otherAdminId, 'admin');
    const listing = await get('/v1/auth/sessions', current.access).expect(200);
    expect(listing.body).toHaveLength(3);
    expect(listing.body).toContainEqual({ id: current.token.familyId, device: 'Synthetic Browser', createdAt: start.toISOString(), lastActiveAt: start.toISOString(), current: true });
    const remove = (id: string) => request(app.getHttpServer()).delete('/v1/auth/sessions/' + id).auth(current.access, { type: 'bearer' });
    await remove(foreign.token.familyId).expect(404);
    await remove(other.token.familyId).expect(200);
    await get(protectedRoute, other.access).expect(401);
    await request(app.getHttpServer()).post('/v1/auth/sessions/sign-out-others').auth(current.access, { type: 'bearer' }).expect(200, { revokedCount: 1 });
    await get(protectedRoute, third.access).expect(401);
    await get(protectedRoute, current.access).expect(200);
    await get(protectedRoute, foreign.access).expect(200);
  });

  it('requires a reason and super-admin authorization and audits another administrator’s revocation', async () => {
    const admin = session(adminId, 'admin');
    const target = session(otherAdminId, 'admin');
    const revoke = (id: string, access: string, reason: string) => request(app.getHttpServer())
      .post('/v1/admin/admins/' + id + '/sessions/revoke').auth(access, { type: 'bearer' }).send({ reason });
    await revoke(adminId, target.access, 'Support case').expect(403);
    const invalid = await revoke(otherAdminId, admin.access, ' ').expect(400);
    expect(invalid.body.errors).toEqual([{ field: 'reason', errorCode: 'VALIDATION_FAILED', message: expect.any(String) }]);
    await revoke(otherAdminId, admin.access, 'Support case').expect(200, { revokedCount: 1 });
    expect(audit.logInTransaction).toHaveBeenCalledWith(tx, expect.objectContaining({ actorUserId: adminId, actionCode: 'SESSION_REVOKED', metadata: { targetUserId: otherAdminId, reason: 'Support case', revokedCount: 1 } }));
    await get(protectedRoute, target.access).expect(401);
  });

  it('returns cached public feature rows and stable disabled responses', async () => {
    const response = await request(app.getHttpServer()).get('/v1/features').expect('Cache-Control', 'public, max-age=60').expect(200);
    expect(response.body).not.toEqual(expect.arrayContaining([expect.objectContaining({ key: 'auth.login' })]));
    expect(response.body).not.toEqual(expect.arrayContaining([expect.objectContaining({ key: 'appointments.create' })]));
    expect(response.body).not.toEqual(expect.arrayContaining([expect.objectContaining({ key: 'internal.synthetic' })]));
    expect(response.body.find(({ key }: { key: string }) => key === 'auth.register.patient')).toEqual({ key: 'auth.register.patient', enabled: false, message: 'This feature is temporarily disabled. Try again later.' });
    expect(response.text).not.toContain('Internal operations note');
    for (const entry of response.body) {
      expect(Object.keys(entry).sort()).toEqual(['enabled', 'key', 'message']);
    }
    const initialLoads = flags.findMany.mock.calls.length;
    jest.setSystemTime(+start + 59_000);
    await request(app.getHttpServer()).get('/v1/features').expect(200, response.body);
    expect(flags.findMany).toHaveBeenCalledTimes(initialLoads);
    jest.setSystemTime(+start + 60_000);
    await request(app.getHttpServer()).get('/v1/features').expect(200, response.body);
    expect(flags.findMany).toHaveBeenCalledTimes(initialLoads + 1);
    const disabled = await request(app.getHttpServer()).post('/v1/auth/register/patient').send({}).expect(503);
    expect(disabled.body).toMatchObject({ errorCode: 'FEATURE_DISABLED', feature: 'auth.register.patient' });
    const group = await request(app.getHttpServer()).get('/v1/b2-probe/appointments').expect(503);
    expect(group.body).toMatchObject({ errorCode: 'SERVICE_TEMPORARILY_DISABLED', feature: 'appointments' });
  });

  it('returns API_CLIENT_DISABLED and a safe HTTP 500 with a request ID', async () => {
    const apiToken = jwt.sign({ sub: randomUUID(), type: 'client_credentials' });
    expect((await get(protectedRoute, apiToken).expect(403)).body.errorCode).toBe('API_CLIENT_DISABLED');
    const response = await request(app.getHttpServer()).get('/v1/b2-probe/failure').expect(500);
    expect(response.body).toEqual({ statusCode: 500, errorCode: 'INTERNAL_SERVER_ERROR', message: 'Something went wrong. Try again in a moment.', requestId: response.headers['x-request-id'] });
    expect(response.body.requestId).toMatch(/^[a-f0-9-]{36}$/);
  });
});
