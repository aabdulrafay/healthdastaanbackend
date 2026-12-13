import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import {
  AdminRole,
  ConsentDataType,
  ConsentGranteeType,
  ConsentPurpose,
  Gender,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { loginAdminWithMfa } from './helpers/mfa.helper';
import { verifyPendingRegistrationBothChannels } from './helpers/registration-otp.e2e';
import { configureE2ERegistrationClientIps } from './helpers/registration-rate-limit.e2e';
import {
  E2E_PRACTITIONER_REFERENCE,
  ensureE2EPractitionerReference,
  recordE2EPmdcCheck,
} from './helpers/practitioner-reference.e2e';

jest.setTimeout(90000);

describe('Critical Approval Lifecycle & Bypass Prevention (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const runId = Date.now().toString().slice(-6);
  const password = 'StrongSecurePassword123!';
  const adminEmail = `audit_admin_${runId}@test.com`;
  const doctorEmail = `pending_doc_${runId}@test.com`;
  const orgEmail = `pending_org_${runId}@test.com`;
  const orgAdminEmail = `pending_org_admin_${runId}@test.com`;
  const dualEmail = `dual_patient_${runId}@test.com`;
  const targetPatientEmail = `target_patient_${runId}@test.com`;

  let adminToken: string;
  let adminUserId: string;
  let doctorUserId: string;
  let doctorPractitionerId: string;
  let orgId: string;
  let orgAdminUserId: string;
  let dualUserId: string;
  let dualToken: string;
  let targetPatientUserId: string;
  let targetPatientId: string;
  let targetPatientToken: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureE2ERegistrationClientIps(app);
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
    await ensureE2EPractitionerReference(prisma);
    const passwordHash = await bcrypt.hash(password, 10);

    const admin = await prisma.user.create({
      data: {
        email: adminEmail,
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
    adminUserId = admin.id;

    const targetPatientUser = await prisma.withContext(
      { isAdmin: true, systemContext: true },
      (tx) =>
        tx.user.create({
          data: {
            email: targetPatientEmail,
            phone: `+92301${runId.padStart(7, '0')}`,
            passwordHash,
            role: UserRole.patient,
            status: UserStatus.active,
            nationalityCode: 'PK',
            emailVerifiedAt: new Date(),
            phoneVerifiedAt: new Date(),
            patient: {
              create: {
                givenName: 'Target',
                familyName: 'Patient',
                gender: Gender.female,
                dob: new Date('1992-05-10'),
                identifiers: {
                  create: [
                    {
                      idType: 'cnic',
                      system: 'PK-CNIC',
                      value: `42101-${runId.padStart(7, '1')}-3`,
                      verifiedStatus: 'verified',
                      verifiedAt: new Date(),
                    },
                  ],
                },
              },
            },
          },
          include: { patient: true },
        }),
    );
    targetPatientUserId = targetPatientUser.id;
    targetPatientId = targetPatientUser.patient!.id;

    const adminLogin = await loginAdminWithMfa(app, adminEmail, password, { prisma });
    adminToken = adminLogin.accessToken;

    const targetLogin = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ identifier: targetPatientEmail, password })
      .expect(200);
    targetPatientToken = targetLogin.body.accessToken;
  });

  afterAll(async () => {
    try {
      await prisma.pendingRegistration.deleteMany({
        where: { email: { in: [doctorEmail, dualEmail] } },
      });
      const userIds = [
        adminUserId,
        doctorUserId,
        orgAdminUserId,
        dualUserId,
        targetPatientUserId,
      ].filter(Boolean);

      await prisma.withContext({ isAdmin: true, systemContext: true }, (tx) =>
        tx.consent.deleteMany({
          where: { patientId: targetPatientId },
        }),
      );
      await prisma.practitionerRole.deleteMany({
        where: { practitioner: { userId: { in: userIds } } },
      });
      await prisma.apiClient.deleteMany({
        where: { organization: { contactEmail: { in: [doctorEmail, orgEmail, dualEmail] } } },
      });
      await prisma.organizationMember.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.organization.deleteMany({
        where: { contactEmail: { in: [doctorEmail, orgEmail, dualEmail] } },
      });
      await prisma.practitionerCredential.deleteMany({
        where: { practitioner: { userId: { in: userIds } } },
      });
      await prisma.practitioner.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.withContext({ isAdmin: true, systemContext: true }, async (tx) => {
        await tx.patientIdentifier.deleteMany({
          where: { patient: { userId: { in: userIds } } },
        });
        await tx.patient.deleteMany({
          where: { userId: { in: userIds } },
        });
      });
      await prisma.refreshToken.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.verificationCode.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.adminProfile.deleteMany({
        where: { userId: { in: userIds } },
      });
      await prisma.auditLog.deleteMany({
        where: { actorUserId: { in: userIds } },
      });
      await prisma.user.deleteMany({
        where: { id: { in: userIds } },
      });
    } catch {
      // ignore cleanup failures
    }
    if (app) {
      await app.close();
    }
  });

  it('1. Blocks newly registered practitioner even after OTP verification until admin approves', async () => {
    const regRes = await request(app.getHttpServer())
      .post('/v1/auth/register/practitioner')
      .send({
        fullName: 'Dr. Pending Clinician',
        email: doctorEmail,
        phone: `+92331${runId.padStart(7, '0')}`,
        password,
        nationality_code: 'PK',
        registrationCountry: 'PK',
        registrationNumber: `${runId}-A`,
        category: 'psychiatrist',
        ...E2E_PRACTITIONER_REFERENCE,
      })
      .expect(201);

    expect(regRes.body.roles).toEqual([]);
    doctorUserId = regRes.body.userId;

    // OTP-first: NO User or Practitioner row exists before OTP verification
    const beforeOtp = await prisma.user.findUnique({ where: { id: doctorUserId } });
    expect(beforeOtp).toBeNull();

    // Complete OTP verification on pending registration challenge
    const otp = '112233';
    await verifyPendingRegistrationBothChannels(app, prisma, doctorUserId, otp);

    const dbDoc = await prisma.user.findUnique({
      where: { id: doctorUserId },
      include: {
        practitioner: true,
        organizationMembers: { include: { organization: true } },
      },
    });
    expect(dbDoc?.practitioner?.verificationStatus).toBe('pending');
    expect(dbDoc?.organizationMembers[0]?.organization.isIndividual).toBe(true);
    expect(dbDoc?.organizationMembers[0]?.organization.status).toBe('pending');
    doctorPractitionerId = dbDoc!.practitioner!.id;

    // CRITICAL: OTP alone MUST NOT allow doctor login!
    const loginPending = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ identifier: doctorEmail, password })
      .expect(403);
    expect(loginPending.body.errorCode).toBe('PRACTITIONER_NOT_APPROVED');
    expect(loginPending.body.message).toContain('pending administrator verification');

    // Patient CANNOT grant consent to unverified practitioner
    await request(app.getHttpServer())
      .post('/v1/consents')
      .set('Authorization', `Bearer ${targetPatientToken}`)
      .send({
        granteeType: ConsentGranteeType.practitioner,
        granteeId: doctorPractitionerId,
        dataType: ConsentDataType.all,
        purpose: ConsentPurpose.treatment,
        periodEnd: new Date(Date.now() + 86400000).toISOString(),
      })
      .expect(400);
  });

  it('2. Approves practitioner via Admin API -> unlocks login, refresh, consent, and PHR access -> then revokes via POST /revoke', async () => {
    const listRes = await request(app.getHttpServer())
      .get('/v1/admin/practitioners?verificationStatus=pending')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(listRes.body.items.some((p: any) => p.id === doctorPractitionerId)).toBe(true);

    // Approving without credential evidence fails (S2-05)
    await request(app.getHttpServer())
      .post(`/v1/admin/practitioners/${doctorPractitionerId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'PMDC registry verified' })
      .expect(400);

    // Upload credential via limited applicationToken
    const loginForApp = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ identifier: doctorEmail, password })
      .expect(403);
    const applicationToken = loginForApp.body.applicationToken;
    expect(applicationToken).toBeDefined();

    await request(app.getHttpServer())
      .post('/v1/practitioners/me/credentials')
      .set('Authorization', `Bearer ${applicationToken}`)
      .field('docType', 'pmdc_license')
      .attach('file', Buffer.from('%PDF-1.4\n%MockPMDC\n'), {
        filename: 'pmdc.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);

    await recordE2EPmdcCheck(app, adminToken, doctorPractitionerId);

    // Admin approves practitioner via POST /v1/admin/practitioners/:id/approve
    const approveRes = await request(app.getHttpServer())
      .post(`/v1/admin/practitioners/${doctorPractitionerId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'PMDC registry verified' })
      .expect(200);
    expect(approveRes.body.verified).toBeUndefined();
    expect(approveRes.body.verificationStatus).toBe('approved');

    // Login succeeds after approval
    const loginRes = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ identifier: doctorEmail, password })
      .expect(200);
    const docAccessToken = loginRes.body.accessToken;
    const docRefreshToken = loginRes.body.refreshToken;
    expect(loginRes.body.user.roles).toContain('practitioner');
    expect(loginRes.body.user.roles).toContain('org_owner');
    expect(loginRes.body.user.practitioner.verificationStatus).toBe('approved');

    // Refresh succeeds
    const refreshRes = await request(app.getHttpServer())
      .post('/v1/auth/refresh')
      .send({ refreshToken: docRefreshToken })
      .expect(200);
    const rotatedRefresh = refreshRes.body.refreshToken;

    // Target patient can now grant consent to verified doctor
    await request(app.getHttpServer())
      .post('/v1/consents')
      .set('Authorization', `Bearer ${targetPatientToken}`)
      .send({
        granteeType: ConsentGranteeType.practitioner,
        granteeId: doctorPractitionerId,
        dataType: ConsentDataType.all,
        purpose: ConsentPurpose.treatment,
        periodEnd: new Date(Date.now() + 86400000).toISOString(),
      })
      .expect(201);

    await request(app.getHttpServer())
      .get('/v1/consents/received')
      .set('Authorization', `Bearer ${docAccessToken}`)
      .expect(200);

    // S2-04: Old PATCH /verification route is removed (404)
    await request(app.getHttpServer())
      .patch(`/v1/admin/practitioners/${doctorPractitionerId}/verification`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'rejected', reason: 'License suspended' })
      .expect(404);

    // S2-04: Admin revokes practitioner via explicit audited POST /revoke -> immediate revocation
    await request(app.getHttpServer())
      .post(`/v1/admin/practitioners/${doctorPractitionerId}/revoke`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'License suspended' })
      .expect(200);

    await request(app.getHttpServer())
      .get('/v1/auth/me')
      .set('Authorization', `Bearer ${docAccessToken}`)
      .expect(401);

    await request(app.getHttpServer())
      .get('/v1/consents/received')
      .set('Authorization', `Bearer ${docAccessToken}`)
      .expect(401);

    await request(app.getHttpServer())
      .post('/v1/auth/refresh')
      .send({ refreshToken: rotatedRefresh })
      .expect(401);

    await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ identifier: doctorEmail, password })
      .expect(403);
  });

  it('3. Dual-role Patient+Pending Practitioner retains patient access only and cannot call practitioner APIs', async () => {
    const regPat = await request(app.getHttpServer())
      .post('/v1/auth/register/patient')
      .send({
        email: dualEmail,
        phone: `+92304${runId.slice(-6)}1`,
        dob: '1993-08-20',
        gender: 'female',
        password,
        fullName: 'Dual Role Patient',
        nationality_code: 'PK',
      })
      .expect(201);
    dualUserId = regPat.body.userId;

    const otp = '223344';
    await verifyPendingRegistrationBothChannels(app, prisma, dualUserId, otp);

    // Login as verified patient first to use authorized role-addition workflow
    const initialPatLogin = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ identifier: dualEmail, password })
      .expect(200);
    const initialPatientToken = initialPatLogin.body.accessToken;

    // Unauthenticated public register/practitioner must NOT silently link onto existing patient
    await request(app.getHttpServer())
      .post('/v1/auth/register/practitioner')
      .send({
        email: dualEmail,
        phone: `+92335${runId.slice(-7).padStart(7, '0')}`,
        password,
        fullName: 'Dr. Dual Role',
        nationality_code: 'PK',
        registrationNumber: `${runId}-D`,
        category: 'general_physician',
      })
      .expect(409);

    // Authorized role-addition workflow
    const linkRes = await request(app.getHttpServer())
      .post('/v1/auth/roles/practitioner')
      .set('Authorization', `Bearer ${initialPatientToken}`)
      .send({
        fullName: 'Dr. Dual Role',
        registrationNumber: `${runId}-D`,
        category: 'general_physician',
      })
      .expect(201);

    expect(linkRes.body.roles).toEqual(['patient']);
    expect(linkRes.body.roles).not.toContain('practitioner');

    // Dual-role login remains functional as patient ONLY
    const dualLogin = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ identifier: dualEmail, password })
      .expect(200);
    dualToken = dualLogin.body.accessToken;
    expect(dualLogin.body.user.roles).toEqual(['patient']);
    expect(dualLogin.body.user.practitioner.verificationStatus).toBe('pending');

    // Can access own patient profile
    await request(app.getHttpServer())
      .get('/v1/phr/me')
      .set('Authorization', `Bearer ${dualToken}`)
      .expect(200);

    // Cannot access received consents or target patient records
    await request(app.getHttpServer())
      .get('/v1/consents/received')
      .set('Authorization', `Bearer ${dualToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/v1/phr/encounters?patientId=${targetPatientId}`)
      .set('Authorization', `Bearer ${dualToken}`)
      .expect(403);
  });

  it('4. Organization lifecycle: blocks pending org, allows verified org, revokes all sessions on suspend, and omits userId in forgotPassword', async () => {
    const forgotRes = await request(app.getHttpServer())
      .post('/v1/auth/forgot-password')
      .send({ identifier: targetPatientEmail })
      .expect(200);
    expect(forgotRes.body.userId).toBeUndefined();

    const regOrg = await request(app.getHttpServer())
      .post('/v1/organizations/register')
      .send({
        name: `Audit Org ${runId}`,
        type_code: 'clinic',
        official_email: orgEmail,
        phone: '+923308463001',
        admin_full_name: 'Org Owner',
        admin_email: orgAdminEmail,
        admin_phone: `+92332${runId.padStart(7, '0')}`,
        admin_password: password,
        nationality_code: 'PK',
      })
      .expect(201);
    orgAdminUserId = regOrg.body.challengeId;

    // S2-06: Organization and user do not exist before OTP verification
    expect(await prisma.user.findUnique({ where: { id: orgAdminUserId } })).toBeNull();
    expect(await prisma.organization.findFirst({ where: { contactEmail: orgEmail } })).toBeNull();

    // Verify OTP for org admin via pending_registrations
    const otp = '334455';
    await verifyPendingRegistrationBothChannels(app, prisma, orgAdminUserId, otp);

    const createdOrg = await prisma.organization.findFirst({ where: { contactEmail: orgEmail } });
    expect(createdOrg).toBeDefined();
    orgId = createdOrg!.id;

    // Pending org login blocked even after OTP
    await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ identifier: orgAdminEmail, password })
      .expect(403);

    // Admin verifies org
    await request(app.getHttpServer())
      .patch(`/v1/admin/organizations/${orgId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'verified', reason: 'Verified facility' })
      .expect(200);

    const orgLogin = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ identifier: orgAdminEmail, password })
      .expect(200);
    const orgToken = orgLogin.body.accessToken;
    const orgRefresh = orgLogin.body.refreshToken;
    expect(orgLogin.body.user.roles).toContain('org_owner');

    await request(app.getHttpServer())
      .get('/v1/organizations/me/api-clients')
      .set('Authorization', `Bearer ${orgToken}`)
      .expect(200);

    // Suspend org -> immediate session & token revocation
    await request(app.getHttpServer())
      .patch(`/v1/admin/organizations/${orgId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'suspended', reason: 'Compliance audit hold' })
      .expect(200);

    await request(app.getHttpServer())
      .get('/v1/organizations/me/api-clients')
      .set('Authorization', `Bearer ${orgToken}`)
      .expect(401);

    await request(app.getHttpServer())
      .post('/v1/auth/refresh')
      .send({ refreshToken: orgRefresh })
      .expect(401);

    await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ identifier: orgAdminEmail, password })
      .expect(403);
  });
});
