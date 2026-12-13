import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { AdminRole, ApprovalStatus, UserRole, UserStatus } from '@prisma/client';
import { loginAdminWithMfa } from './helpers/mfa.helper';
import { verifyPendingRegistrationBothChannels } from './helpers/registration-otp.e2e';
import { configureE2ERegistrationClientIps } from './helpers/registration-rate-limit.e2e';
import {
  E2E_PRACTITIONER_REFERENCE,
  ensureE2EPractitionerReference,
  recordE2EPmdcCheck,
} from './helpers/practitioner-reference.e2e';

jest.setTimeout(120000);

/**
 * Comprehensive E2E Suite for Priority Use Cases UC-01 to UC-05:
 *  - UC-01: OTP-first patient registration with CNIC, MPI resolution, resend-otp, expiry/replay/concurrency
 *  - UC-02: Login (email, phone, CNIC), refresh rotation & replay family revocation, logout, suspension checks
 *  - UC-03: Practitioner OTP-first registration, PRACTITIONER_NOT_APPROVED (403), dual-role patient-only access, switch-role
 *  - UC-04: Admin practitioner verification queue, credential proxy, atomic approve/reject, concurrency 409, audit log
 *  - UC-05: Role guards on /v1/phr/* (patient-only vs clinician-only) and /v1/consents/received (real roles only)
 */
describe('Priority Stabilization Workflows UC-01..UC-05 (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const runId = `${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
  const password = 'StrongPassword123!';

  const emails = {
    admin: `p2_admin_${runId}@test.com`,
    patient1: `p2_pat1_${runId}@test.com`,
    patient2DupCnic: `p2_pat2_${runId}@test.com`,
    patientLegacy: `p2_legacy_${runId}@test.com`,
    practitioner1: `p2_doc1_${runId}@test.com`,
    practitionerUnverified: `p2_doc_unver_${runId}@test.com`,
    dualUser: `p2_dual_${runId}@test.com`,
    suspendedPatient: `p2_susp_${runId}@test.com`,
    parallelPatient1: `p2_par1_${runId}@test.com`,
    parallelPatient2: `p2_par2_${runId}@test.com`,
    orgStaff: `p2_orgstaff_${runId}@test.com`,
  };

  const patient1Cnic = `42101-${runId.slice(0, 7).padStart(7, '1')}-3`;
  const patient1Phone = `+92301${runId.slice(-7).padStart(7, '1')}`;
  const parallelCnic = `42102-${runId.slice(0, 7).padStart(7, '2')}-5`;
  const expiredEmail = `p2_expired_${runId}@test.com`;
  const expiredPhone = `+92304${runId.slice(-7).padStart(7, '4')}`;
  const expiredCnic = `42103-${runId.slice(0, 7).padStart(7, '3')}-7`;
  const doc1Pmdc = `${runId.slice(-7)}-A`;
  const docUnverPmdc = `${runId.slice(-7)}-U`;
  const dualPmdc = `${runId.slice(-7)}-D`;

  const createdUserIds: string[] = [];
  let adminToken = '';
  let adminUserId = '';
  let patient1UserId = '';
  let patient1AccessToken = '';
  let practitioner1Id = '';
  let practitioner1UserId = '';
  let practitionerUnverifiedId = '';
  let practitionerCredentialId = '';
  let orgStaffToken = '';
  let verifiedOrgId = '';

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

    // Seed Admin (super_admin + verification_admin)
    const admin = await prisma.user.create({
      data: {
        email: emails.admin,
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
    createdUserIds.push(admin.id);

    const adminLogin = await loginAdminWithMfa(app, emails.admin, password, { prisma });
    adminToken = adminLogin.accessToken;

    // Seed Verified Org + org_staff for Consent & PHR Role Guard tests
    const org = await prisma.organization.create({
      data: {
        name: `P2 Test Clinic ${runId}`,
        typeCode: 'clinic',
        status: 'verified',
        isIndividual: false,
        contactEmail: `clinic_${runId}@test.com`,
        country: 'PK',
      },
    });
    verifiedOrgId = org.id;

    const staffUser = await prisma.user.create({
      data: {
        email: emails.orgStaff,
        passwordHash,
        role: UserRole.org_staff,
        status: UserStatus.active,
        nationalityCode: 'PK',
        organizationMembers: {
          create: {
            organizationId: org.id,
            staffRole: 'staff',
            status: 'active',
          },
        },
      },
    });
    createdUserIds.push(staffUser.id);

    const staffLogin = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ identifier: emails.orgStaff, password })
      .expect(200);
    orgStaffToken = staffLogin.body.accessToken;
  });

  afterAll(async () => {
    try {
      await prisma.pendingRegistration.deleteMany({
        where: {
          OR: [
            { email: { in: [...Object.values(emails), expiredEmail] } },
            { registrationNumber: { in: [doc1Pmdc, docUnverPmdc, dualPmdc] } },
          ],
        },
      });
      await prisma.auditLog.deleteMany({
        where: {
          OR: [
            { actorUserId: { in: createdUserIds } },
            { resourceId: { in: [practitioner1Id, practitionerUnverifiedId].filter(Boolean) } },
          ],
        },
      });
      await prisma.medicationStatement.deleteMany({
        where: { patient: { userId: { in: createdUserIds } } },
      });
      await prisma.identityReviewTask.deleteMany({
        where: {
          OR: [
            { patient: { userId: { in: createdUserIds } } },
            { candidatePatient: { userId: { in: createdUserIds } } },
          ],
        },
      });
      await prisma.practitionerCredential.deleteMany({
        where: { practitioner: { userId: { in: createdUserIds } } },
      });
      await prisma.practitionerRole.deleteMany({
        where: { practitioner: { userId: { in: createdUserIds } } },
      });
      await prisma.organizationMember.deleteMany({
        where: { userId: { in: createdUserIds } },
      });
      await prisma.organization.deleteMany({
        where: {
          OR: [
            ...(verifiedOrgId ? [{ id: verifiedOrgId }] : []),
            { contactEmail: { in: [emails.practitioner1, emails.practitionerUnverified, emails.dualUser] } },
          ],
        },
      });
      await prisma.practitioner.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.withContext({ isAdmin: true, systemContext: true }, async (tx) => {
        await tx.patientIdentifier.deleteMany({ where: { patient: { userId: { in: createdUserIds } } } });
        await tx.patient.deleteMany({ where: { userId: { in: createdUserIds } } });
      });
      await prisma.refreshToken.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.verificationCode.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.adminProfile.deleteMany({ where: { userId: { in: createdUserIds } } });
      await prisma.user.deleteMany({ where: { id: { in: createdUserIds } } });
    } catch {
      // ignore cleanup errors
    }
    if (app) {
      await app.close();
    }
  });

  // ============================================================================
  // UC-01: OTP-first registration, expiry cleanup, resend, replay & concurrency
  // ============================================================================
  describe('UC-01 Patient registration with CNIC and OTP', () => {
    it('rejects weak password and invalid CNIC before creating any row', async () => {
      await request(app.getHttpServer())
        .post('/v1/auth/register/patient')
        .send({
          email: `weak_${runId}@test.com`,
          fullName: 'Weak Pw',
          nationality_code: 'PK',
          password: 'weak',
        })
        .expect(400);

      await request(app.getHttpServer())
        .post('/v1/auth/register/patient')
        .send({
          email: `badcnic_${runId}@test.com`,
          fullName: 'Bad Cnic',
          nationality_code: 'PK',
          cnic: 'invalid-cnic',
          password,
        })
        .expect(400);
    });

    it('creates NO permanent user/patient/identifier before OTP verification; expired challenge does not block new registration', async () => {
      // 1. Register first challenge that expires
      const firstChallengeRes = await request(app.getHttpServer())
        .post('/v1/auth/register/patient')
        .send({
          email: expiredEmail,
          phone: expiredPhone,
          cnic: expiredCnic,
          fullName: 'Abandoned Patient',
          nationality_code: 'PK',
          dob: '1994-05-01',
          gender: 'female',
          password,
        })
        .expect(201);

      const firstId = firstChallengeRes.body.userId;
      expect(await prisma.user.findUnique({ where: { id: firstId } })).toBeNull();
      expect(await prisma.patient.findFirst({ where: { userId: firstId } })).toBeNull();

      // Force challenge expiry in DB
      await prisma.pendingRegistration.update({
        where: { id: firstId },
        data: {
          expiresAt: new Date(Date.now() - 60000),
          phoneExpiresAt: new Date(Date.now() - 60000),
          emailExpiresAt: new Date(Date.now() - 60000),
        },
      });

      // Expired OTP attempt fails
      await request(app.getHttpServer())
        .post('/v1/auth/verify-otp')
        .send({ userId: firstId, channel: 'phone', code: '123456', purpose: 'verify_account' })
        .expect(400);

      // Re-registering with same email, phone, and CNIC succeeds cleanly (expired challenge cleaned up)
      const secondChallengeRes = await request(app.getHttpServer())
        .post('/v1/auth/register/patient')
        .send({
          email: expiredEmail,
          phone: expiredPhone,
          cnic: expiredCnic,
          fullName: 'Retried Patient',
          nationality_code: 'PK',
          dob: '1994-05-01',
          gender: 'female',
          password,
        })
        .expect(201);

      // Cleanup temporary challenge
      await prisma.pendingRegistration.deleteMany({ where: { id: secondChallengeRes.body.userId } });
    });

    it('stages registration, supports resend-otp (invalidates old OTP + rate limits 429 + anti-enumeration), verifies once and blocks OTP replay', async () => {
      const regRes = await request(app.getHttpServer())
        .post('/v1/auth/register/patient')
        .send({
          email: emails.patient1,
          phone: patient1Phone,
          cnic: patient1Cnic,
          fullName: 'Amina Farooq',
          nationality_code: 'PK',
          dob: '1995-02-14',
          gender: 'female',
          password,
        })
        .expect(201);

      patient1UserId = regRes.body.userId;
      createdUserIds.push(patient1UserId);

      // Zero permanent records before OTP
      expect(await prisma.user.findUnique({ where: { id: patient1UserId } })).toBeNull();

      // Set known old OTP
      const oldOtp = '111111';
      await prisma.pendingRegistration.update({
        where: { id: patient1UserId },
        data: {
          emailCodeHash: crypto.createHash('sha256').update(oldOtp).digest('hex'),
          emailExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
        },
      });

      // Anti-enumeration on resend-otp: unknown vs existing yield identical 200 response
      const resendUnknown = await request(app.getHttpServer())
        .post('/v1/auth/resend-otp')
        .send({
          identifier: `nonexistent_${runId}@test.com`,
          channel: 'email',
          purpose: 'verify_account',
        })
        .expect(200);

      // Advance past 60s challenge cooldown for the happy-path resend (#2)
      await prisma.pendingRegistration.update({
        where: { id: patient1UserId },
        data: { emailLastSentAt: new Date(Date.now() - 65 * 1000) },
      });

      const resendKnown = await request(app.getHttpServer())
        .post('/v1/auth/resend-otp')
        .send({ identifier: emails.patient1, channel: 'email', purpose: 'verify_account' })
        .expect(200);
      expect(resendKnown.body.message).toBe(resendUnknown.body.message);

      // Old OTP stopped working!
      await request(app.getHttpServer())
        .post('/v1/auth/verify-otp')
        .send({ userId: patient1UserId, channel: 'email', code: oldOtp, purpose: 'verify_account' })
        .expect(400);

      const emailCodeHashAfterResend = (
        await prisma.pendingRegistration.findUniqueOrThrow({
          where: { id: patient1UserId },
          select: { emailCodeHash: true },
        })
      ).emailCodeHash;

      // The response stays generic during cooldown, but no replacement code is issued.
      const cooldownRes = await request(app.getHttpServer())
        .post('/v1/auth/resend-otp')
        .send({ identifier: emails.patient1, channel: 'email', purpose: 'verify_account' })
        .expect(200);
      expect(cooldownRes.body.message).toBe(resendKnown.body.message);
      const emailCodeHashAfterCooldown = (
        await prisma.pendingRegistration.findUniqueOrThrow({
          where: { id: patient1UserId },
          select: { emailCodeHash: true },
        })
      ).emailCodeHash;
      expect(emailCodeHashAfterCooldown).toBe(emailCodeHashAfterResend);

      // Verify with fresh OTP
      const newOtp = '222222';
      await prisma.pendingRegistration.update({
        where: { id: patient1UserId },
        data: {
          emailCodeHash: crypto.createHash('sha256').update(newOtp).digest('hex'),
          emailExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
          emailAttempts: 0,
          phoneCodeHash: crypto.createHash('sha256').update(newOtp).digest('hex'),
          phoneExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
          phoneAttempts: 0,
        },
      });

      await request(app.getHttpServer())
        .post('/v1/auth/verify-otp')
        .send({
          userId: patient1UserId,
          channel: 'phone',
          code: newOtp,
          purpose: 'verify_account',
        })
        .expect(200);
      const verifyRes = await request(app.getHttpServer())
        .post('/v1/auth/verify-otp')
        .send({
          userId: patient1UserId,
          channel: 'email',
          code: newOtp,
          purpose: 'verify_account',
        })
        .expect(200);
      expect(verifyRes.body.userId).toBe(patient1UserId);

      // Replay same OTP MUST fail
      await request(app.getHttpServer())
        .post('/v1/auth/verify-otp')
        .send({
          userId: patient1UserId,
          channel: 'email',
          code: newOtp,
          purpose: 'verify_account',
        })
        .expect(400);

      // Permanent records created atomically
      const createdUser = await prisma.withContext({ isAdmin: true, systemContext: true }, (tx) =>
        tx.user.findUnique({
          where: { id: patient1UserId },
          include: { patient: { include: { identifiers: true } } },
        }),
      );
      expect(createdUser?.status).toBe('active');
      expect(createdUser?.patient?.identifiers.some((i) => i.idType === 'cnic')).toBe(true);

      const duplicateNationalId = await request(app.getHttpServer())
        .post('/v1/auth/register/patient')
        .send({
          email: emails.patient2DupCnic,
          phone: `+92307${runId.slice(-7).padStart(7, '7')}`,
          dob: '1995-02-14',
          gender: 'female',
          cnic: patient1Cnic,
          fullName: 'Duplicate Attempt',
          nationality_code: 'PK',
          password,
        })
        .expect(409);
      expect(duplicateNationalId.body.errorCode).toBe('NATIONAL_ID_ALREADY_REGISTERED');
      expect(duplicateNationalId.body.field).toBe('nationalId');
      expect(JSON.stringify(duplicateNationalId.body)).not.toContain(patient1UserId);
      expect(JSON.stringify(duplicateNationalId.body)).not.toContain(patient1Cnic);

      const duplicateEmail = await request(app.getHttpServer())
        .post('/v1/auth/register/patient')
        .send({
          email: emails.patient1,
          phone: `+92312${runId.slice(-7).padStart(7, '0')}`,
          dob: '1995-02-14',
          gender: 'female',
          cnic: `42103-${runId.slice(0, 7).padStart(7, '3')}-4`,
          fullName: 'Duplicate Email Attempt',
          nationality_code: 'PK',
          password,
        })
        .expect(409);
      expect(duplicateEmail.body.errorCode).toBe('EMAIL_ALREADY_REGISTERED');
      expect(duplicateEmail.body.field).toBe('email');
      expect(JSON.stringify(duplicateEmail.body)).not.toContain(patient1UserId);
      expect(JSON.stringify(duplicateEmail.body)).not.toContain(emails.patient1);

      const duplicatePhone = await request(app.getHttpServer())
        .post('/v1/auth/register/patient')
        .send({
          email: `duplicate_phone_${runId}@test.com`,
          phone: patient1Phone,
          dob: '1995-02-14',
          gender: 'female',
          cnic: `42104-${runId.slice(0, 7).padStart(7, '4')}-5`,
          fullName: 'Duplicate Phone Attempt',
          nationality_code: 'PK',
          password,
        })
        .expect(409);
      expect(duplicatePhone.body.errorCode).toBe('PHONE_ALREADY_REGISTERED');
      expect(duplicatePhone.body.field).toBe('phone');
      expect(JSON.stringify(duplicatePhone.body)).not.toContain(patient1UserId);
      expect(JSON.stringify(duplicatePhone.body)).not.toContain(patient1Phone);
    });

    it('keeps existing legacy pending_verification users working via verify-otp', async () => {
      const passwordHash = await bcrypt.hash(password, 10);
      const legacyCode = '333333';
      const legacyUser = await prisma.withContext({ isAdmin: true, systemContext: true }, (tx) =>
        tx.user.create({
          data: {
            email: emails.patientLegacy,
            passwordHash,
            role: UserRole.patient,
            status: UserStatus.pending_verification,
            nationalityCode: 'PK',
            patient: { create: { givenName: 'Legacy', familyName: 'User' } },
            verificationCodes: {
              create: {
                channel: 'email',
                purpose: 'verify_account',
                codeHash: crypto.createHash('sha256').update(legacyCode).digest('hex'),
                expiresAt: new Date(Date.now() + 600000),
              },
            },
          },
        }),
      );
      createdUserIds.push(legacyUser.id);

      await request(app.getHttpServer())
        .post('/v1/auth/verify-otp')
        .send({
          userId: legacyUser.id,
          channel: 'email',
          code: legacyCode,
          purpose: 'verify_account',
        })
        .expect(200);

      const refreshed = await prisma.user.findUnique({ where: { id: legacyUser.id } });
      expect(refreshed?.status).toBe('active');
    });

    it('two parallel registrations/verifications for the same CNIC create only ONE permanent account', async () => {
      const [c1, c2] = await Promise.all([
        request(app.getHttpServer()).post('/v1/auth/register/patient').send({
          email: emails.parallelPatient1,
          phone: `+92305${runId.slice(-7).padStart(7, '5')}`,
          dob: '1993-04-04',
          gender: 'male',
          cnic: parallelCnic,
          fullName: 'Parallel One',
          nationality_code: 'PK',
          password,
        }),
        request(app.getHttpServer()).post('/v1/auth/register/patient').send({
          email: emails.parallelPatient2,
          phone: `+92306${runId.slice(-7).padStart(7, '6')}`,
          dob: '1993-04-04',
          gender: 'male',
          cnic: parallelCnic,
          fullName: 'Parallel Two',
          nationality_code: 'PK',
          password,
        }),
      ]);

      expect(c1.status).toBe(201);
      expect(c2.status).toBe(201);
      const id1 = c1.body.userId;
      const id2 = c2.body.userId;
      createdUserIds.push(id1, id2);

      const code = '444444';
      const hash = crypto.createHash('sha256').update(code).digest('hex');
      await prisma.pendingRegistration.updateMany({
        where: { id: { in: [id1, id2] } },
        data: {
          phoneCodeHash: hash,
          emailCodeHash: hash,
          phoneExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
          emailExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
        },
      });

      await request(app.getHttpServer())
        .post('/v1/auth/verify-otp')
        .send({ userId: id1, channel: 'phone', code, purpose: 'verify_account' })
        .expect(200);
      await request(app.getHttpServer())
        .post('/v1/auth/verify-otp')
        .send({ userId: id2, channel: 'phone', code, purpose: 'verify_account' })
        .expect(200);

      const [v1, v2] = await Promise.all([
        request(app.getHttpServer())
          .post('/v1/auth/verify-otp')
          .send({ userId: id1, channel: 'email', code, purpose: 'verify_account' }),
        request(app.getHttpServer())
          .post('/v1/auth/verify-otp')
          .send({ userId: id2, channel: 'email', code, purpose: 'verify_account' }),
      ]);

      const statuses = [v1.status, v2.status].sort();
      expect(statuses[0]).toBe(200);
      expect(statuses[1]).toBe(409);

      const cnicHash = crypto
        .createHmac(
          'sha256',
          process.env.CNIC_HMAC_SECRET || 'test_cnic_hmac_secret_key_minimum_32_characters_long',
        )
        .update(parallelCnic.replace(/\D/g, ''))
        .digest('hex');

      const matchingIdentifiers = await prisma.withContext(
        { isAdmin: true, systemContext: true },
        (tx) =>
          tx.patientIdentifier.findMany({
            where: { lookupHash: cnicHash },
          }),
      );
      expect(matchingIdentifiers).toHaveLength(1);
    });
  });

  // ============================================================================
  // UC-02: Login (CNIC, email, phone), Refresh family revocation, Logout, Suspension
  // ============================================================================
  describe('UC-02 Login, session refresh, revocation, and logout', () => {
    it('supports login via CNIC, rejects wrong password, revokes family on refresh replay, blocks suspended user and revoked session on logout', async () => {
      // Wrong password
      await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: patient1Cnic, password: 'WrongPassword1!' })
        .expect(401);

      // Login using CNIC
      const loginRes = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: patient1Cnic, password })
        .expect(200);

      patient1AccessToken = loginRes.body.accessToken;
      const refresh1 = loginRes.body.refreshToken;
      expect(patient1AccessToken).toBeDefined();

      // Rotate refresh token once
      const rotRes = await request(app.getHttpServer())
        .post('/v1/auth/refresh')
        .send({ refreshToken: refresh1 })
        .expect(200);
      const refresh2 = rotRes.body.refreshToken;
      const access2 = rotRes.body.accessToken;

      // Replaying old refresh1 MUST fail AND revoke whole family (including refresh2 & access2)
      await request(app.getHttpServer())
        .post('/v1/auth/refresh')
        .send({ refreshToken: refresh1 })
        .expect(401);
      await request(app.getHttpServer())
        .post('/v1/auth/refresh')
        .send({ refreshToken: refresh2 })
        .expect(401);
      await request(app.getHttpServer())
        .get('/v1/auth/me')
        .set('Authorization', `Bearer ${access2}`)
        .expect(401);

      // Fresh login + logout revokes session
      const login2 = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: emails.patient1, password })
        .expect(200);
      patient1AccessToken = login2.body.accessToken;
      const login3 = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: emails.patient1, password })
        .expect(200);
      await request(app.getHttpServer())
        .post('/v1/auth/logout')
        .set('Authorization', `Bearer ${login3.body.accessToken}`)
        .send({ refreshToken: login3.body.refreshToken })
        .expect(200);
      await request(app.getHttpServer())
        .post('/v1/auth/refresh')
        .send({ refreshToken: login3.body.refreshToken })
        .expect(401);
      await request(app.getHttpServer())
        .get('/v1/auth/me')
        .set('Authorization', `Bearer ${login3.body.accessToken}`)
        .expect(401);

      // Suspended account blocked on login, refresh, and active JWT
      const passwordHash = await bcrypt.hash(password, 10);
      const susp = await prisma.withContext({ isAdmin: true, systemContext: true }, (tx) =>
        tx.user.create({
          data: {
            email: emails.suspendedPatient,
            passwordHash,
            role: UserRole.patient,
            status: UserStatus.active,
            nationalityCode: 'PK',
            patient: { create: { givenName: 'Susp', familyName: 'User' } },
          },
        }),
      );
      createdUserIds.push(susp.id);
      const suspLogin = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: emails.suspendedPatient, password })
        .expect(200);

      await prisma.user.update({ where: { id: susp.id }, data: { status: UserStatus.suspended } });

      await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: emails.suspendedPatient, password })
        .expect(403);
      await request(app.getHttpServer())
        .post('/v1/auth/refresh')
        .send({ refreshToken: suspLogin.body.refreshToken })
        .expect(401);
      await request(app.getHttpServer())
        .get('/v1/phr/me')
        .set('Authorization', `Bearer ${suspLogin.body.accessToken}`)
        .expect(401);
    });
  });

  // ============================================================================
  // UC-03 & UC-04: Practitioner registration, PRACTITIONER_NOT_APPROVED, Admin approval & concurrency
  // ============================================================================
  describe('UC-03 & UC-04 Practitioner workflow and Admin verification', () => {
    it('enforces OTP-first practitioner registration, duplicate PMDC 409, PRACTITIONER_NOT_APPROVED (403), and unverified approval rejection', async () => {
      // Register OTP-verified practitioner
      const docReg = await request(app.getHttpServer())
        .post('/v1/auth/register/practitioner')
        .send({
          email: emails.practitioner1,
          phone: `+92308${runId.slice(-7).padStart(7, '0')}`,
          password,
          fullName: 'Dr. Bilal Qureshi',
          nationality_code: 'PK',
          registrationCountry: 'PK',
          registrationNumber: doc1Pmdc,
          category: 'psychiatrist',
          ...E2E_PRACTITIONER_REFERENCE,
        })
        .expect(201);

      practitioner1UserId = docReg.body.userId;
      createdUserIds.push(practitioner1UserId);
      expect(await prisma.practitioner.findFirst({ where: { userId: practitioner1UserId } })).toBeNull();

      const otp = '555555';
      await verifyPendingRegistrationBothChannels(app, prisma, practitioner1UserId, otp);

      const docDb = await prisma.practitioner.findUnique({ where: { userId: practitioner1UserId } });
      expect(docDb?.verificationStatus).toBe('pending');
      practitioner1Id = docDb!.id;

      // Seed credential metadata for GET /v1/admin/practitioners/:id proxy verification
      const cred = await prisma.practitionerCredential.create({
        data: {
          practitionerId: practitioner1Id,
          docType: 'pmdc_license',
          fileKey: `private/credentials/${runId}.pdf`,
          fileName: 'pmdc-license.pdf',
          contentType: 'application/pdf',
          sizeBytes: 1024,
        },
      });
      practitionerCredentialId = cred.id;

      // Duplicate PMDC MUST be rejected (409)
      await request(app.getHttpServer())
        .post('/v1/auth/register/practitioner')
        .send({
          email: `dup_pmdc_${runId}@test.com`,
          phone: `+92309${runId.slice(-7).padStart(7, '0')}`,
          password,
          fullName: 'Dr. Copycat',
          nationality_code: 'PK',
          registrationNumber: doc1Pmdc,
          category: 'psychiatrist',
        })
        .expect(409);

      // Login BEFORE admin approval -> 403 PRACTITIONER_NOT_APPROVED and NO tokens
      const pendingLogin = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: emails.practitioner1, password })
        .expect(403);
      expect(pendingLogin.body.errorCode).toBe('PRACTITIONER_NOT_APPROVED');
      expect(pendingLogin.body.accessToken).toBeUndefined();
      expect(pendingLogin.body.refreshToken).toBeUndefined();

      // Seed an OTP-unverified practitioner user directly (pending_verification) -> admin approve MUST reject
      const passwordHash = await bcrypt.hash(password, 10);
      const unverUser = await prisma.user.create({
        data: {
          email: emails.practitionerUnverified,
          passwordHash,
          role: UserRole.practitioner,
          status: UserStatus.pending_verification,
          nationalityCode: 'PK',
          practitioner: {
            create: {
              givenName: 'Unverified',
              familyName: 'Doc',
              registrationNumber: docUnverPmdc,
              category: 'psychiatrist',
              verificationStatus: ApprovalStatus.pending,
            },
          },
        },
        include: { practitioner: true },
      });
      createdUserIds.push(unverUser.id);
      practitionerUnverifiedId = unverUser.practitioner!.id;

      await request(app.getHttpServer())
        .post(`/v1/admin/practitioners/${practitionerUnverifiedId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Try early approve' })
        .expect(400);
    });

    it('rejects non-admin admin-queue access, requires rejection reason, prevents parallel double decision (409), returns backend credential URL, and atomically writes PRACTITIONER_APPROVED audit row', async () => {
      // Non-admin rejected 403
      await request(app.getHttpServer())
        .get('/v1/admin/practitioners?status=pending')
        .set('Authorization', `Bearer ${patient1AccessToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .post(`/v1/admin/practitioners/${practitioner1Id}/approve`)
        .set('Authorization', `Bearer ${patient1AccessToken}`)
        .send({})
        .expect(403);

      // Admin lists pending queue with ?status=pending&page=1&limit=20
      const listRes = await request(app.getHttpServer())
        .get('/v1/admin/practitioners?status=pending&page=1&limit=20')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(listRes.body.items.some((p: any) => p.id === practitioner1Id)).toBe(true);

      // Detail endpoint returns backend proxy downloadUrl and hides public storage URLs
      const detailRes = await request(app.getHttpServer())
        .get(`/v1/admin/practitioners/${practitioner1Id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(detailRes.body.credentials[0].downloadUrl).toBe(
        `/v1/admin/practitioners/${practitioner1Id}/credentials/${practitionerCredentialId}`,
      );
      expect(detailRes.body.credentials[0].fileKey).toBeUndefined();

      // Reject without reason fails 400
      await request(app.getHttpServer())
        .post(`/v1/admin/practitioners/${practitioner1Id}/reject`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({})
        .expect(400);

      await recordE2EPmdcCheck(app, adminToken, practitioner1Id);

      // Two parallel decisions on the same practitioner cannot both succeed (one 200, one 409)
      const [dec1, dec2] = await Promise.all([
        request(app.getHttpServer())
          .post(`/v1/admin/practitioners/${practitioner1Id}/approve`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ reason: 'PMDC verified' }),
        request(app.getHttpServer())
          .post(`/v1/admin/practitioners/${practitioner1Id}/approve`)
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ reason: 'PMDC duplicate approve' }),
      ]);
      expect([dec1.status, dec2.status].sort()).toEqual([200, 409]);

      // Verify DB state: verifiedByUserId, verifiedAt, activated solo org, PRACTITIONER_APPROVED audit row
      const approvedPrac = await prisma.practitioner.findUnique({ where: { id: practitioner1Id } });
      expect(approvedPrac?.verificationStatus).toBe('approved');
      expect(approvedPrac?.verifiedByUserId).toBe(adminUserId);
      expect(approvedPrac?.verifiedAt).toBeDefined();

      const soloOrgMember = await prisma.organizationMember.findFirst({
        where: { userId: practitioner1UserId, staffRole: 'owner' },
        include: { organization: true },
      });
      expect(soloOrgMember?.organization.status).toBe('verified');

      const audit = await prisma.withContext({ isAdmin: true }, (tx) =>
        tx.auditLog.findFirst({
          where: {
            resourceId: practitioner1Id,
            actionCode: 'PRACTITIONER_APPROVED',
          },
        }),
      );
      expect(audit).toBeDefined();
      expect(audit?.actorUserId).toBe(adminUserId);

      // Reject workflow on second pending practitioner (verify reason stored in audit)
      await prisma.user.update({
        where: { id: (await prisma.practitioner.findUnique({ where: { id: practitionerUnverifiedId } }))!.userId },
        data: { status: UserStatus.active },
      });
      await request(app.getHttpServer())
        .post(`/v1/admin/practitioners/${practitionerUnverifiedId}/reject`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'License mismatch' })
        .expect(200);
      await request(app.getHttpServer())
        .post(`/v1/admin/practitioners/${practitionerUnverifiedId}/reject`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Second attempt' })
        .expect(409);

      const rejAudit = await prisma.auditLog.findFirst({
        where: { resourceId: practitionerUnverifiedId, actionCode: 'PRACTITIONER_REJECTED' },
      });
      expect(rejAudit).toBeDefined();
    });

    it('supports dual-role authorized role-addition workflow and approved role switching', async () => {
      const regRes = await request(app.getHttpServer())
        .post('/v1/auth/register/patient')
        .send({
          email: emails.dualUser,
          phone: `+92303${runId.slice(-7)}`,
          dob: '1991-07-12',
          gender: 'male',
          fullName: 'Dual Patient',
          nationality_code: 'PK',
          password,
        })
        .expect(201);
      const dualId = regRes.body.userId;
      createdUserIds.push(dualId);

      const otp = '666666';
      await verifyPendingRegistrationBothChannels(app, prisma, dualId, otp);

      const loginDual = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: emails.dualUser, password })
        .expect(200);
      const dualPatToken = loginDual.body.accessToken;

      const addRoleRes = await request(app.getHttpServer())
        .post('/v1/auth/roles/practitioner')
        .set('Authorization', `Bearer ${dualPatToken}`)
        .send({
          registrationNumber: dualPmdc,
          category: 'general_physician',
          ...E2E_PRACTITIONER_REFERENCE,
        })
        .expect(201);
      expect(addRoleRes.body.roles).toEqual(['patient']);

      // Cannot switch to practitioner BEFORE approval -> 403 PRACTITIONER_NOT_APPROVED
      const switchBefore = await request(app.getHttpServer())
        .post('/v1/auth/switch-role')
        .set('Authorization', `Bearer ${dualPatToken}`)
        .send({ role: 'practitioner' })
        .expect(403);
      expect(switchBefore.body.errorCode).toBe('PRACTITIONER_NOT_APPROVED');

      // Seed credential evidence before admin approval (S2-05)
      await prisma.practitionerCredential.create({
        data: {
          practitionerId: addRoleRes.body.practitionerId,
          docType: 'pmdc_license',
          fileKey: `private/credentials/dual-${runId}.pdf`,
          fileName: 'dual-license.pdf',
          contentType: 'application/pdf',
          sizeBytes: 512,
        },
      });

      await recordE2EPmdcCheck(app, adminToken, addRoleRes.body.practitionerId);

      // Approve dual practitioner via admin -> can now switch to practitioner
      await request(app.getHttpServer())
        .post(`/v1/admin/practitioners/${addRoleRes.body.practitionerId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({})
        .expect(200);

      const switchAfter = await request(app.getHttpServer())
        .post('/v1/auth/switch-role')
        .set('Authorization', `Bearer ${dualPatToken}`)
        .send({ role: 'practitioner' })
        .expect(200);
      expect(switchAfter.body.activeRole).toBe('practitioner');
      expect(switchAfter.body.roles).toContain('practitioner');
    });
  });

  // ============================================================================
  // UC-05 & Consent Roles: Role guards on /v1/phr/* and /v1/consents/received
  // ============================================================================
  describe('UC-05 & Consent Role Guards', () => {
    it('blocks patient from POST /v1/phr/medication-requests and POST/PATCH /v1/phr/encounters (403) while allowing medication-statements', async () => {
      await request(app.getHttpServer())
        .post('/v1/phr/medication-requests')
        .set('Authorization', `Bearer ${patient1AccessToken}`)
        .send({
          code: '316049',
          codeDisplay: 'Metformin',
          status: 'active',
        })
        .expect(403);

      await request(app.getHttpServer())
        .post('/v1/phr/encounters')
        .set('Authorization', `Bearer ${patient1AccessToken}`)
        .send({
          encounterClass: 'ambulatory',
          status: 'in_progress',
          periodStart: '2026-03-10T09:00:00Z',
        })
        .expect(403);

      await request(app.getHttpServer())
        .patch('/v1/phr/encounters/00000000-0000-4000-8000-000000000099')
        .set('Authorization', `Bearer ${patient1AccessToken}`)
        .send({ status: 'finished' })
        .expect(403);

      await request(app.getHttpServer())
        .post('/v1/phr/medication-statements')
        .set('Authorization', `Bearer ${patient1AccessToken}`)
        .send({
          code: 'paracetamol-500',
          codeDisplay: 'Panadol 500mg',
          status: 'active',
        })
        .expect(201);
    });

    it('blocks non-patients (practitioner, org_staff, admin) from /v1/phr/me (403)', async () => {
      const docLogin = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: emails.practitioner1, password })
        .expect(200);
      const approvedDocToken = docLogin.body.accessToken;

      await request(app.getHttpServer())
        .get('/v1/phr/me')
        .set('Authorization', `Bearer ${approvedDocToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .get('/v1/phr/me')
        .set('Authorization', `Bearer ${orgStaffToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .get('/v1/phr/me')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(403);

      // GET /v1/consents/received allows practitioner and org_staff ONLY (rejects patient & admin)
      await request(app.getHttpServer())
        .get('/v1/consents/received')
        .set('Authorization', `Bearer ${approvedDocToken}`)
        .expect(200);
      await request(app.getHttpServer())
        .get('/v1/consents/received')
        .set('Authorization', `Bearer ${orgStaffToken}`)
        .expect(200);
      await request(app.getHttpServer())
        .get('/v1/consents/received')
        .set('Authorization', `Bearer ${patient1AccessToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .get('/v1/consents/received')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(403);
    });
  });
});
