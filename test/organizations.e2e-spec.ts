import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import * as crypto from 'crypto';
import * as bcrypt from 'bcrypt';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { UserRole, UserStatus, AdminRole, OrganizationStatus } from '@prisma/client';
import { loginAdminWithMfa } from './helpers/mfa.helper';

jest.setTimeout(60000);

describe('Organizations & API Clients System (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const testRunId = Date.now().toString().slice(-6);
  const superAdminEmail = `superadmin_org_${testRunId}@test.com`;
  const orgOfficialEmail = `info_hospital_${testRunId}@shifa.pk`;
  const orgAdminEmail = `admin_hospital_${testRunId}@shifa.pk`;
  const doctorEmail = `independent_dr_${testRunId}@clinic.pk`;
  const password = 'SuperSecurePass123!';

  let superAdminToken: string;
  let orgAdminToken: string;
  let createdOrgId: string;
  let createdClientId: string;
  let createdClientSecret: string;
  let createdApiClientDbId: string;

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
    await prisma.user.create({
      data: {
        email: superAdminEmail,
        passwordHash,
        role: UserRole.admin,
        status: UserStatus.active,
        nationalityCode: 'PK',
        adminProfile: {
          create: {
            isSuperAdmin: true,
            roles: [AdminRole.super_admin, AdminRole.verification_admin],
          },
        },
      },
    });

    // Obtain Super Admin JWT (S2-01 MFA flow)
    superAdminToken = (await loginAdminWithMfa(app, superAdminEmail, password, { prisma })).accessToken;
  });

  afterAll(async () => {
    try {
      // Clean up test data
      await prisma.pendingRegistration.deleteMany({
        where: { email: orgAdminEmail },
      });
      await prisma.apiClient.deleteMany({
        where: { name: { contains: testRunId } },
      });
      await prisma.organizationMember.deleteMany({
        where: {
          organization: { contactEmail: orgOfficialEmail },
        },
      });
      await prisma.organization.deleteMany({
        where: { contactEmail: orgOfficialEmail },
      });
      await prisma.adminProfile.deleteMany({
        where: { user: { email: superAdminEmail } },
      });
      await prisma.user.deleteMany({
        where: {
          email: {
            in: [superAdminEmail, orgAdminEmail, doctorEmail],
          },
        },
      });
    } catch {
      // Ignore cleanup error
    }
    await app.close();
  });

  // ============================================================================
  // 1. Organization Registration Flow
  // ============================================================================

  describe('1. POST /v1/organizations/register', () => {
    it('should register a new hospital organization in pending status', async () => {
      const payload = {
        name: `Shifa Hospital ${testRunId}`,
        type_code: 'hospital',
        official_email: orgOfficialEmail,
        phone: '+92518463000',
        address: 'Pitras Bukhari Road, H-8/4, Islamabad',
        registration_number: `REG-${testRunId}`,
        admin_full_name: 'Dr. Zeeshan Haider',
        admin_email: orgAdminEmail,
        admin_phone: `+92300${testRunId}`,
        admin_password: password,
        nationality_code: 'PK',
      };

      const res = await request(app.getHttpServer())
        .post('/v1/organizations/register')
        .send(payload);

      expect(res.status).toBe(201);
      expect(res.body.challengeId).toBeDefined();
      expect(res.body.organization).toBeDefined();
      expect(res.body.organization.id).toBeUndefined();
      expect(res.body.organization.status).toBe('pending');
      expect(res.body.admin).toBeDefined();
      expect(res.body.admin.email).toBe(orgAdminEmail);

      // S2-06: NO Organization or User row exists before OTP verification
      expect(await prisma.user.findFirst({ where: { email: orgAdminEmail } })).toBeNull();
      expect(await prisma.organization.findFirst({ where: { contactEmail: orgOfficialEmail } })).toBeNull();

      // Verify OTP via /v1/auth/verify-otp to create pending Organization, User, and Membership
      const otp = '778899';
      await prisma.pendingRegistration.update({
        where: { id: res.body.challengeId },
        data: { codeHash: crypto.createHash('sha256').update(otp).digest('hex') },
      });
      await request(app.getHttpServer())
        .post('/v1/auth/verify-otp')
        .send({ userId: res.body.challengeId, code: otp, purpose: 'verify_account' })
        .expect(200);

      const createdOrg = await prisma.organization.findFirst({
        where: { contactEmail: orgOfficialEmail },
      });
      expect(createdOrg).toBeDefined();
      expect(createdOrg!.status).toBe('pending');
      createdOrgId = createdOrg!.id;
    });

    it('should reject registration if official email already exists', async () => {
      const payload = {
        name: `Duplicate Shifa Hospital`,
        type_code: 'hospital',
        official_email: orgOfficialEmail,
        phone: '+92518463000',
        admin_full_name: 'Dr. Another Admin',
        admin_email: `unique_admin_${testRunId}@shifa.pk`,
        admin_password: password,
        nationality_code: 'PK',
      };

      const res = await request(app.getHttpServer())
        .post('/v1/organizations/register')
        .send(payload);

      expect(res.status).toBe(409);
    });
  });

  // ============================================================================
  // 2. Organization Members & Login /me Response
  // ============================================================================

  describe('2. POST /v1/auth/login and GET /v1/auth/me (Pending Organization Gate)', () => {
    it('should block pending organization admin from logging in before admin verification', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: orgAdminEmail, password });

      expect(res.status).toBe(403);
      expect(res.body.message).toContain('pending administrator verification');
    });
  });

  // ============================================================================
  // 3. Platform Admin Review & Approval
  // ============================================================================

  describe('3. Platform Admin Review & Approval', () => {
    it('should list organizations via GET /v1/admin/organizations', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/admin/organizations?status=pending')
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.items).toBeDefined();
      expect(Array.isArray(res.body.items)).toBe(true);
    });

    it('should fetch organization details via GET /v1/admin/organizations/:id', async () => {
      const res = await request(app.getHttpServer())
        .get(`/v1/admin/organizations/${createdOrgId}`)
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.id).toBe(createdOrgId);
      expect(res.body.members).toBeDefined();
    });

    it('should approve organization via PATCH /v1/admin/organizations/:id/status', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/v1/admin/organizations/${createdOrgId}/status`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          status: 'verified',
          reason: 'IHRA license verified successfully',
        });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('verified');
      expect(res.body.previousStatus).toBe('pending');
    });

    it('should allow organization admin to login and inspect verified organizations in /auth/me after approval', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: orgAdminEmail, password });

      expect(res.status).toBe(200);
      expect(res.body.accessToken).toBeDefined();
      orgAdminToken = res.body.accessToken;

      expect(res.body.user.roles).toContain('org_owner');
      const org = res.body.user.organizations.find((o: any) => o.id === createdOrgId);
      expect(org).toBeDefined();
      expect(org.role).toBe('owner');
      expect(org.typeCode).toBe('hospital');
      expect(org.status).toBe('verified');

      const meRes = await request(app.getHttpServer())
        .get('/v1/auth/me')
        .set('Authorization', `Bearer ${orgAdminToken}`);

      expect(meRes.status).toBe(200);
      const meOrg = meRes.body.organizations.find((o: any) => o.id === createdOrgId);
      expect(meOrg).toBeDefined();
      expect(meOrg.status).toBe('verified');
    });
  });

  // ============================================================================
  // 4. Organization API Clients Management
  // ============================================================================

  describe('4. Organization API Clients (OAuth2)', () => {
    it('should create an API client and return secret once', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/organizations/me/api-clients')
        .set('Authorization', `Bearer ${orgAdminToken}`)
        .send({
          name: `Main EHR Integration ${testRunId}`,
          scopes: ['fhir:read', 'fhir:write', 'appointments:read'],
          organizationId: createdOrgId,
        });

      expect(res.status).toBe(201);
      expect(res.body.id).toBeDefined();
      expect(res.body.clientId).toMatch(/^hd_live_/);
      expect(res.body.clientSecret).toMatch(/^hd_sec_/);
      expect(res.body.warning).toBeDefined();

      createdClientId = res.body.clientId;
      createdClientSecret = res.body.clientSecret;
      createdApiClientDbId = res.body.id;
    });

    it('should list organization API clients (without secret hash)', async () => {
      const res = await request(app.getHttpServer())
        .get(`/v1/organizations/me/api-clients?organizationId=${createdOrgId}`)
        .set('Authorization', `Bearer ${orgAdminToken}`);

      expect(res.status).toBe(200);
      expect(Array.isArray(res.body)).toBe(true);
      const found = res.body.find((c: any) => c.clientId === createdClientId);
      expect(found).toBeDefined();
      expect(found.secretHash).toBeUndefined();
    });
  });

  // ============================================================================
  // 5. Client Credentials Grant
  // ============================================================================

  describe('5. POST /v1/auth/client-credentials', () => {
    it('should authenticate client credentials and return access token', async () => {
      const res = await request(app.getHttpServer()).post('/v1/auth/client-credentials').send({
        clientId: createdClientId,
        clientSecret: createdClientSecret,
      });

      expect(res.status).toBe(200);
      expect(res.body.access_token).toBeDefined();
      expect(res.body.token_type).toBe('Bearer');
      expect(res.body.scope).toBe('fhir:read fhir:write appointments:read');
    });

    it('should reject invalid client secret with 401', async () => {
      const res = await request(app.getHttpServer()).post('/v1/auth/client-credentials').send({
        clientId: createdClientId,
        clientSecret: 'wrong-secret',
      });

      expect(res.status).toBe(401);
    });

    it('should revoke API client via DELETE /v1/organizations/me/api-clients/:id', async () => {
      const res = await request(app.getHttpServer())
        .delete(`/v1/organizations/me/api-clients/${createdApiClientDbId}`)
        .set('Authorization', `Bearer ${orgAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('revoked');
    });
  });

  // ============================================================================
  // 6. Independent Doctors (Automatic One-Person Clinic Creation)
  // ============================================================================

  describe('6. Independent Doctor Registration', () => {
    it('should automatically create a 1-person clinic organization for independent doctor', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/auth/register/practitioner')
        .send({
          fullName: `Dr. Tariq ${testRunId}`,
          email: doctorEmail,
          phone: `+923330${testRunId}`,
          password,
          registrationNumber: `PMDC-${testRunId}`,
          registrationAuthority: 'PMDC',
          category: 'general_physician',
          nationality_code: 'PK',
        });

      expect(res.status).toBe(201);
      expect(res.body.userId).toBeDefined();

      // Complete OTP verification (P2 OTP-first registration) before checking created user/org
      const otp = '777888';
      await prisma.pendingRegistration.update({
        where: { id: res.body.userId },
        data: { codeHash: crypto.createHash('sha256').update(otp).digest('hex') },
      });
      await request(app.getHttpServer())
        .post('/v1/auth/verify-otp')
        .send({ userId: res.body.userId, code: otp, purpose: 'verify_account' })
        .expect(200);

      // Verify that an organization was automatically created for this doctor
      const doctorUser = await prisma.user.findUnique({
        where: { id: res.body.userId },
        include: {
          organizationMembers: {
            include: {
              organization: true,
            },
          },
          practitioner: true,
        },
      });

      expect(doctorUser).toBeDefined();
      expect(doctorUser!.organizationMembers.length).toBeGreaterThan(0);

      const clinicMembership = doctorUser!.organizationMembers[0];
      expect(clinicMembership.staffRole).toBe('owner');
      expect(clinicMembership.organization.isIndividual).toBe(true);
      expect(clinicMembership.organization.typeCode).toBe('clinic');
      expect(clinicMembership.organization.status).toBe('pending');

      // Verify practitioner role link
      const roles = await prisma.practitionerRole.findMany({
        where: { practitionerId: doctorUser!.practitioner!.id },
      });
      expect(roles.length).toBeGreaterThan(0);
      expect(roles[0].organizationId).toBe(clinicMembership.organization.id);
    });
  });
});
