import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import * as bcrypt from 'bcrypt';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { UserRole, UserStatus, AdminRole } from '@prisma/client';
import { loginAdminWithMfa } from './helpers/mfa.helper';

jest.setTimeout(60000);

describe('Admin & Feature Flags System (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const testRunId = Date.now().toString().slice(-6);
  const superAdminEmail = `superadmin_${testRunId}@test.com`;
  const supportAdminEmail = `supportadmin_${testRunId}@test.com`;
  const testUserEmail = `targetuser_${testRunId}@test.com`;
  const password = 'SuperSecurePass123!';

  let superAdminUserId: string;
  let superAdminToken: string;
  let supportAdminUserId: string;
  let supportAdminToken: string;
  let targetUserId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    prisma = app.get<PrismaService>(PrismaService);

    // Create a seed Super Admin in DB for E2E tests
    const passwordHash = await bcrypt.hash(password, 10);
    const superUser = await prisma.user.create({
      data: {
        email: superAdminEmail,
        passwordHash,
        role: UserRole.admin,
        status: UserStatus.active,
        nationalityCode: 'PK',
        adminProfile: {
          create: {
            isSuperAdmin: true,
            roles: [
              AdminRole.super_admin,
              AdminRole.support_admin,
              AdminRole.api_control_admin,
              AdminRole.compliance_admin,
            ],
            department: 'Master Security',
          },
        },
      },
    });
    superAdminUserId = superUser.id;

    // Create a target regular user
    const targetUser = await prisma.user.create({
      data: {
        email: testUserEmail,
        passwordHash,
        role: UserRole.patient,
        status: UserStatus.active,
        nationalityCode: 'PK',
      },
    });
    targetUserId = targetUser.id;

    // Login as Super Admin (S2-01 MFA flow)
    const loginRes = await loginAdminWithMfa(app, superAdminEmail, password, { prisma });

    expect(loginRes.user.roles).toContain('super_admin');
    superAdminToken = loginRes.accessToken;
  });

  afterAll(async () => {
    try {
      if (supportAdminUserId) {
        await prisma.refreshToken.deleteMany({ where: { userId: supportAdminUserId } });
        await prisma.adminProfile.deleteMany({ where: { userId: supportAdminUserId } });
        await prisma.user.deleteMany({ where: { id: supportAdminUserId } });
      }
      if (targetUserId) {
        await prisma.refreshToken.deleteMany({ where: { userId: targetUserId } });
        await prisma.user.deleteMany({ where: { id: targetUserId } });
      }
      if (superAdminUserId) {
        await prisma.refreshToken.deleteMany({ where: { userId: superAdminUserId } });
        await prisma.adminProfile.deleteMany({ where: { userId: superAdminUserId } });
        await prisma.user.deleteMany({ where: { id: superAdminUserId } });
      }
      // Re-enable auth.login flag if altered
      await prisma.systemFeatureFlag.updateMany({
        where: { key: 'auth.forgot_password' },
        data: { isEnabled: true, disabledReason: null },
      });
      await app.close();
    } catch {
      // ignore cleanup errors
    }
  });

  describe('Admin Authentication & Self Profile', () => {
    it('GET /v1/auth/me should return admin identity and roles', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/auth/me')
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.email).toBe(superAdminEmail);
      expect(res.body.roles).toContain('super_admin');
    });
  });

  describe('Feature Flags Management & Guard Enforcement', () => {
    it('GET /v1/admin/feature-flags should list system flags', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/admin/feature-flags')
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      const forgotFlag = res.body.find((f: any) => f.key === 'auth.forgot_password');
      expect(forgotFlag).toBeDefined();
      expect(forgotFlag.isProtected).toBe(false);
      const withdrawFlag = res.body.find((f: any) => f.key === 'consents.withdraw');
      expect(withdrawFlag).toMatchObject({
        isProtected: true,
        criticality: 'critical',
        category: 'compliance',
      });
    });

    it('PATCH /v1/admin/feature-flags/:key should reject disabling protected safeguard flags (403) and unknown flags (404)', async () => {
      await request(app.getHttpServer())
        .patch('/v1/admin/feature-flags/consents.withdraw')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          isEnabled: false,
          reason: 'Attempting unsafe safeguard disable',
        })
        .expect(403);

      await request(app.getHttpServer())
        .patch('/v1/admin/feature-flags/auth.login')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          isEnabled: false,
          reason: 'Attempting unsafe login disable',
        })
        .expect(403);

      await request(app.getHttpServer())
        .patch('/v1/admin/feature-flags/unknown.unapproved_flag')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          isEnabled: false,
          reason: 'Unknown flag check',
        })
        .expect(404);
    });

    it('PATCH /v1/admin/feature-flags/:key should reject disabling flag without a reason', async () => {
      const res = await request(app.getHttpServer())
        .patch('/v1/admin/feature-flags/auth.forgot_password')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          isEnabled: false,
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('reason');
    });

    it('PATCH /v1/admin/feature-flags/:key should disable a flag', async () => {
      const res = await request(app.getHttpServer())
        .patch('/v1/admin/feature-flags/auth.forgot_password')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          isEnabled: false,
          reason: 'Emergency maintenance on mail gateway',
        });

      expect(res.status).toBe(200);
      expect(res.body.isEnabled).toBe(false);
      expect(res.body.disabledReason).toContain('maintenance');
      expect(res.body.lastToggledBy).toMatchObject({ email: superAdminEmail });
      expect(res.body.lastToggledAt).toEqual(expect.any(String));
    });

    it('POST /v1/auth/forgot-password should return 503 when feature is disabled', async () => {
      const res = await request(app.getHttpServer()).post('/v1/auth/forgot-password').send({
        identifier: testUserEmail,
      });

      expect(res.status).toBe(503);
      // Callers get the catalogue message; the admin's internal reason is not exposed
      expect(res.body.errorCode).toBe('FEATURE_DISABLED');
      expect(res.body.message).toBe('This feature is temporarily disabled. Try again later.');
      expect(res.body.message).not.toContain('Emergency maintenance on mail gateway');
    });

    it('PATCH /v1/admin/feature-flags/:key should re-enable the flag', async () => {
      const res = await request(app.getHttpServer())
        .patch('/v1/admin/feature-flags/auth.forgot_password')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          isEnabled: true,
        });

      expect(res.status).toBe(200);
      expect(res.body.isEnabled).toBe(true);
    });
  });

  describe('User Status Management (Block / Suspend / Activate)', () => {
    it('GET /v1/admin/users/:id should reject invalid non-UUID parameter', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/admin/users/not-a-valid-uuid')
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('uuid');
    });

    it('PATCH /v1/admin/users/:id/status should reject blocking without reason', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/v1/admin/users/${targetUserId}/status`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          status: 'blocked',
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('reason');
    });

    it('PATCH /v1/admin/users/:id/status should block a user', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/v1/admin/users/${targetUserId}/status`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          status: 'blocked',
          reason: 'Terms violation (suspicious activities detected)',
        });

      expect(res.status).toBe(200);
      expect(res.body.user.status).toBe('blocked');
      expect(res.body.user.blockedReason).toBe('Terms violation (suspicious activities detected)');
    });

    it('POST /v1/auth/login should reject login for blocked user', async () => {
      const res = await request(app.getHttpServer()).post('/v1/auth/login').send({
        identifier: testUserEmail,
        password,
      });

      expect(res.status).toBe(403);
      expect(res.body.message).toContain('Account has been blocked');
    });

    it('PATCH /v1/admin/users/:id/status should unblock and re-activate user', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/v1/admin/users/${targetUserId}/status`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          status: 'active',
        });

      expect(res.status).toBe(200);
      expect(res.body.user.status).toBe('active');
      expect(res.body.user.blockedReason).toBeNull();
    });

    it('POST /v1/auth/login should now succeed for re-activated user', async () => {
      const res = await request(app.getHttpServer()).post('/v1/auth/login').send({
        identifier: testUserEmail,
        password,
      });

      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBeDefined();
    });
  });

  describe('Practitioner category availability & capability governance', () => {
    beforeAll(async () => {
      await prisma.withContext({ isAdmin: true }, async (tx) => {
        for (const cat of [
          { code: 'psychiatrist', display: 'Psychiatrist', active: true, canPrescribeMedicines: true },
          { code: 'clinical_psychologist', display: 'Clinical Psychologist', active: true, canPrescribeMedicines: false },
          { code: 'counselor', display: 'Counselor', active: true, canPrescribeMedicines: false },
          { code: 'medical_doctor', display: 'Medical doctor', active: false, canPrescribeMedicines: true },
        ]) {
          await tx.practitionerCategoryReference.upsert({
            where: { code: cat.code },
            update: { active: cat.active, display: cat.display, canPrescribeMedicines: cat.canPrescribeMedicines },
            create: {
              code: cat.code,
              display: cat.display,
              active: cat.active,
              canPrescribeMedicines: cat.canPrescribeMedicines,
              canOrderLabTests: false,
              canRecordDiagnoses: false,
              canWriteClinicalNotes: false,
            },
          });
        }
        await tx.qualificationReference.upsert({
          where: { code: 'MBBS' },
          update: { active: true },
          create: { code: 'MBBS', display: 'MBBS', active: true },
        });
        await tx.specializationReference.upsert({
          where: { code: 'General Medicine' },
          update: { active: true },
          create: { code: 'General Medicine', display: 'General Medicine', active: true },
        });
      });
    });

    it('returns only active categories publicly and all categories to admin', async () => {
      const publicRes = await request(app.getHttpServer())
        .get('/v1/reference/practitioner-categories')
        .expect(200);
      const publicCodes = (publicRes.body.data as Array<{ code: string }>).map((c) => c.code);
      expect(publicCodes).toEqual(
        expect.arrayContaining(['clinical_psychologist', 'counselor', 'psychiatrist']),
      );
      expect(publicCodes).not.toContain('medical_doctor');

      const adminRes = await request(app.getHttpServer())
        .get('/v1/admin/reference/practitioner-categories')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);
      const adminList = adminRes.body.data as Array<{ code: string; active: boolean }>;
      expect(adminList.find((c) => c.code === 'psychiatrist')?.active).toBe(true);
      expect(adminList.find((c) => c.code === 'medical_doctor')?.active).toBe(false);
    });

    it('rejects practitioner registration with an inactive category using PRACTITIONER_CATEGORY_INACTIVE', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/auth/register/practitioner')
        .send({
          fullName: 'Dr. Inactive Category Test',
          email: `inactive_cat_${testRunId}@example.com`,
          phone: `0301${testRunId.padStart(7, '0')}`,
          nationality_code: 'PK',
          password: 'StrongPassword123!',
          registrationNumber: `9${testRunId.slice(-4)}-P`,
          category: 'general_physician',
          categoryReferenceCode: 'medical_doctor',
          qualificationCodes: ['MBBS'],
          specializationCodes: ['General Medicine'],
        })
        .expect(400);

      expect(res.body.errorCode).toBe('PRACTITIONER_CATEGORY_INACTIVE');
    });

    it('allows super_admin to toggle category active status with an audited reason and denies non-super_admin', async () => {
      const verifEmail = `verifcat_${testRunId}@test.com`;
      const verifCreate = await request(app.getHttpServer())
        .post('/v1/admin/admins')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          fullName: 'Verification Category Admin',
          email: verifEmail,
          password,
          roles: [AdminRole.verification_admin],
        })
        .expect(201);
      const verifLogin = await loginAdminWithMfa(app, verifEmail, password, { prisma });

      await request(app.getHttpServer())
        .patch('/v1/admin/reference/practitioner-categories/medical_doctor/active')
        .set('Authorization', `Bearer ${verifLogin.accessToken}`)
        .send({ active: true, reason: 'Non super admin should be rejected' })
        .expect(403);

      await prisma.refreshToken.deleteMany({ where: { userId: verifLogin.user.id } });
      await prisma.user.update({ where: { id: verifLogin.user.id }, data: { status: UserStatus.blocked } });

      const enableRes = await request(app.getHttpServer())
        .patch('/v1/admin/reference/practitioner-categories/medical_doctor/active')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ active: true, reason: 'Temporarily enabling medical_doctor in E2E' })
        .expect(200);
      expect(enableRes.body.data.active).toBe(true);

      const disableRes = await request(app.getHttpServer())
        .patch('/v1/admin/reference/practitioner-categories/medical_doctor/active')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ active: false, reason: 'Restoring inactive state after E2E' })
        .expect(200);
      expect(disableRes.body.data.active).toBe(false);

      const auditRes = await request(app.getHttpServer())
        .get('/v1/admin/audit-logs?actionCode=PRACTITIONER_CATEGORY_STATUS_UPDATED')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .expect(200);
      expect((auditRes.body.items as unknown[]).length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('Admin Privilege & Role Control', () => {
    it('POST /v1/admin/admins should allow super_admin to create privileged admin', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/admin/admins')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          email: supportAdminEmail,
          password,
          fullName: 'Support Representative',
          roles: ['support_admin'],
          department: 'Customer Care',
        });

      expect(res.status).toBe(201);
      expect(res.body.email).toBe(supportAdminEmail);
      expect(res.body.adminProfile.roles).toContain('support_admin');
      supportAdminUserId = res.body.id;
    });

    it('Non-super admin cannot access /v1/admin/admins', async () => {
      // Login as support admin (S2-01 MFA flow)
      const loginRes = await loginAdminWithMfa(app, supportAdminEmail, password, { prisma });
      supportAdminToken = loginRes.accessToken;

      // Try creating another admin with support_admin token
      const res = await request(app.getHttpServer())
        .post('/v1/admin/admins')
        .set('Authorization', `Bearer ${supportAdminToken}`)
        .send({
          email: `attacker_${testRunId}@test.com`,
          password,
          fullName: 'Fake Admin',
          roles: ['super_admin'],
        });

      expect(res.status).toBe(403);
    });

    it('DELETE /v1/admin/admins/:id prevents self-deletion', async () => {
      const res = await request(app.getHttpServer())
        .delete(`/v1/admin/admins/${superAdminUserId}`)
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('cannot delete their own account');
    });

    it('PATCH /v1/admin/admins/:id prevents deactivating the last active super admin', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/v1/admin/admins/${superAdminUserId}`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ status: 'deactivated' });

      expect(res.status).toBe(400);
    });

    it('Deactivation lifecycle: immediate token revocation, access denial, refresh denial, and login block', async () => {
      // 1. Authenticate the support admin (S2-01 MFA flow)
      const authRes = await loginAdminWithMfa(app, supportAdminEmail, password, { prisma });
      const activeAccessToken = authRes.accessToken;
      const activeRefreshToken = authRes.refreshToken;

      // Verify active access token works
      const testReq1 = await request(app.getHttpServer())
        .get(`/v1/admin/users/${targetUserId}`)
        .set('Authorization', `Bearer ${activeAccessToken}`);
      expect(testReq1.status).toBe(200);

      // 2. Super admin deactivates this support admin
      const deactRes = await request(app.getHttpServer())
        .patch(`/v1/admin/admins/${supportAdminUserId}`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ status: 'deactivated' });
      expect(deactRes.status).toBe(200);

      // 3. Attempt protected API access with the existing access token -> 401 Unauthorized
      const testReq2 = await request(app.getHttpServer())
        .get(`/v1/admin/users/${targetUserId}`)
        .set('Authorization', `Bearer ${activeAccessToken}`);
      expect(testReq2.status).toBe(401);

      // 4. Attempt refresh-token exchange with the existing refresh token -> 401 Unauthorized
      const refreshRes = await request(app.getHttpServer())
        .post('/v1/auth/refresh')
        .send({ refreshToken: activeRefreshToken });
      expect(refreshRes.status).toBe(401);

      // 5. Attempt new authentication with correct credentials -> 403 Forbidden (Suspended)
      const reLoginRes = await request(app.getHttpServer()).post('/v1/auth/login').send({
        identifier: supportAdminEmail,
        password,
      });
      expect(reLoginRes.status).toBe(403);
      expect(reLoginRes.body.message).toContain('Account has been suspended');

      // 6. Verify actual database account status
      const dbUser = await prisma.user.findUnique({
        where: { id: supportAdminUserId },
        include: { refreshTokens: true },
      });
      expect(dbUser?.status).toBe('suspended');
      expect(dbUser?.refreshTokens.filter((t) => !t.revokedAt)).toHaveLength(0);
    });
  });

  describe('Audit Logging Verification', () => {
    it('GET /v1/admin/audit-logs should retrieve recorded admin actions', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/admin/audit-logs?limit=10')
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.items).toBeDefined();
      expect(Array.isArray(res.body.items)).toBe(true);

      const actionCodes = res.body.items.map((i: any) => i.actionCode);
      // We performed USER_BLOCKED, FEATURE_FLAG_DISABLED, ADMIN_CREATED during this test suite
      expect(
        actionCodes.some(
          (code: string) =>
            code === 'USER_BLOCKED' || code === 'FEATURE_FLAG_DISABLED' || code === 'ADMIN_CREATED',
        ),
      ).toBe(true);
    });
  });
});
