import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import * as crypto from 'crypto';
import * as bcrypt from 'bcrypt';
import {
  AdminRole,
  Gender,
  OrganizationStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { SYSTEM_ORGANIZATION_ID } from '../src/database/constants';
import { GlobalExceptionFilter } from '../src/common/filters/global-exception.filter';
import { extractSecretFromOtpauthUri, generateTotpCode } from './helpers/mfa.helper';
import { verifyPendingRegistrationBothChannels } from './helpers/registration-otp.e2e';
import { configureE2ERegistrationClientIps } from './helpers/registration-rate-limit.e2e';
import {
  E2E_PRACTITIONER_REFERENCE,
  ensureE2EPractitionerReference,
  recordE2EPmdcCheck,
} from './helpers/practitioner-reference.e2e';

jest.setTimeout(180000);

describe('S2-01..S2-08 Security & Auth Flows Regression (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;

  const runId = `${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
  const password = 'StrongPassword123!';

  const adminEmail = `s22_admin_${runId}@test.local`;
  const patientEmail = `s22_patient_${runId}@test.local`;
  const doctorEmail = `s22_doctor_${runId}@test.local`;
  const orgEmail = `s22_org_${runId}@test.local`;
  const orgAdminEmail = `s22_orgadmin_${runId}@test.local`;
  const doctorPmdc = `${runId.slice(-7)}-S`;

  const createdUserIds: string[] = [];
  const createdOrgIds: string[] = [];
  let adminUserId = '';
  let adminAccessToken = '';
  let adminSecret = '';
  let recoveryCodes: string[] = [];
  let patientUserId = '';
  let patientId = '';
  let patientToken = '';
  let activeOrgId = '';
  let pendingOrgId = '';

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    configureE2ERegistrationClientIps(app);
    app.setGlobalPrefix('v1');
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: false },
      }),
    );
    await app.init();

    prisma = app.get<PrismaService>(PrismaService);
    await ensureE2EPractitionerReference(prisma);
    jwtService = app.get<JwtService>(JwtService);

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
    createdUserIds.push(adminUserId);

    const patientUser = await prisma.withContext(
      { isAdmin: true, systemContext: true },
      (tx) =>
        tx.user.create({
          data: {
            email: patientEmail,
            phone: `+92311${runId.slice(-7)}`,
            passwordHash,
            role: UserRole.patient,
            status: UserStatus.active,
            nationalityCode: 'PK',
            emailVerifiedAt: new Date(),
            phoneVerifiedAt: new Date(),
            patient: {
              create: {
                givenName: 'S22',
                familyName: 'Patient',
                gender: Gender.female,
                dob: new Date('1994-05-20'),
                createdByOrganizationId: SYSTEM_ORGANIZATION_ID,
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
    patientUserId = patientUser.id;
    patientId = patientUser.patient!.id;
    createdUserIds.push(patientUserId);

    const patLogin = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ identifier: patientEmail, password, portal: 'mobile' })
      .expect(200);
    patientToken = patLogin.body.accessToken;

    const activeOrg = await prisma.organization.create({
      data: {
        name: `S22 Verified Hospital ${runId}`,
        typeCode: 'hospital',
        status: OrganizationStatus.verified,
        contactEmail: `active_hosp_${runId}@test.local`,
        country: 'PK',
      },
    });
    activeOrgId = activeOrg.id;
    createdOrgIds.push(activeOrgId);

    const pendingOrg = await prisma.organization.create({
      data: {
        name: `S22 Pending Clinic ${runId}`,
        typeCode: 'clinic',
        status: OrganizationStatus.pending,
        contactEmail: `pend_clinic_${runId}@test.local`,
        country: 'PK',
      },
    });
    pendingOrgId = pendingOrg.id;
    createdOrgIds.push(pendingOrgId);
  });

  afterAll(async () => {
    try {
      await prisma.pendingRegistration.deleteMany({
        where: { email: { in: [doctorEmail, orgAdminEmail] } },
      });
      await prisma.withContext(
        { isAdmin: true, systemContext: true, identityCorrection: true },
        async (tx) => {
          if (patientId) {
            await tx.fhirSyncOutbox.deleteMany({ where: { patientId } });
            await tx.allergyIntolerance.deleteMany({ where: { patientId } });
            await tx.observation.deleteMany({ where: { patientId } });
            await tx.condition.deleteMany({ where: { patientId } });
            await tx.medicationStatement.deleteMany({ where: { patientId } });
            await tx.documentReference.deleteMany({ where: { patientId } });
            await tx.patientIdentifier.deleteMany({ where: { patientId } });
          }
          await tx.practitionerCredential.deleteMany({
            where: { practitioner: { user: { email: doctorEmail } } },
          });
          await tx.practitionerRole.deleteMany({
            where: { practitioner: { user: { email: doctorEmail } } },
          });
          await tx.organizationMember.deleteMany({
            where: {
              OR: [
                { userId: { in: createdUserIds } },
                { organization: { contactEmail: { in: [doctorEmail, orgEmail] } } },
              ],
            },
          });
          await tx.organization.deleteMany({
            where: {
              OR: [
                { id: { in: createdOrgIds } },
                { contactEmail: { in: [doctorEmail, orgEmail] } },
              ],
            },
          });
          await tx.practitioner.deleteMany({
            where: { user: { email: doctorEmail } },
          });
          await tx.refreshToken.deleteMany({
            where: { userId: { in: createdUserIds } },
          });
          await tx.applicationSession.deleteMany({
            where: { userId: { in: createdUserIds } },
          });
          await tx.mfaRecoveryCode.deleteMany({
            where: { userId: { in: createdUserIds } },
          });
          await tx.mfaChallenge.deleteMany({
            where: { userId: { in: createdUserIds } },
          });
          await tx.adminProfile.deleteMany({
            where: { userId: { in: createdUserIds } },
          });
          // Note: patients/users with immutable audit_log references may retain FK rows by design
        },
      );
    } catch (err) {
      console.warn('s2-2-security cleanup warning:', err);
    }
    if (app) {
      await app.close();
    }
  });

  describe('S2-01 & S2-16 Admin MFA and Portal Guard', () => {
    it('rejects wrong portal login attempts with 403 WRONG_PORTAL', async () => {
      const adminWrongPortal = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: adminEmail, password, portal: 'mobile' })
        .expect(403);
      expect(adminWrongPortal.body).toEqual({
        statusCode: 403,
        errorCode: 'WRONG_PORTAL',
        destination: 'admin',
        message: expect.any(String),
        requestId: expect.any(String),
      });

      for (const portal of ['doctor', 'org', 'admin']) {
        const patWrongPortal = await request(app.getHttpServer())
          .post('/v1/auth/login')
          .send({ identifier: patientEmail, password, portal })
          .expect(403);
        expect(patWrongPortal.body).toEqual({
          statusCode: 403,
          errorCode: 'WRONG_PORTAL',
          destination: 'mobile',
          message: expect.any(String),
          requestId: expect.any(String),
        });
      }
    });

    it('keeps destination and account information out of invalid credential responses', async () => {
      for (const identifier of [adminEmail, patientEmail, `unknown_${runId}@test.local`]) {
        const denied = await request(app.getHttpServer())
          .post('/v1/auth/login')
          .send({ identifier, password: 'IncorrectPassword123!', portal: 'doctor' })
          .expect(401);
        expect(denied.body).toEqual({
          statusCode: 401,
          errorCode: 'INVALID_CREDENTIALS',
          message: 'Invalid email or password',
          requestId: expect.any(String),
        });
      }
    });

    it('keeps the account-state denial ahead of destination routing', async () => {
      await prisma.user.update({ where: { id: patientUserId }, data: { status: 'suspended' } });
      try {
        const denied = await request(app.getHttpServer())
          .post('/v1/auth/login')
          .send({ identifier: patientEmail, password, portal: 'doctor' })
          .expect(403);
        expect(denied.body).toEqual({
          statusCode: 403,
          errorCode: 'ACCOUNT_SUSPENDED',
          message: expect.any(String),
          requestId: expect.any(String),
        });
      } finally {
        await prisma.user.update({ where: { id: patientUserId }, data: { status: 'active' } });
      }
    });

    it('denies /v1/admin/users and /v1/identity/review-tasks when admin JWT lacks mfaVerified=true', async () => {
      const familyId = crypto.randomUUID();
      await prisma.refreshToken.create({
        data: {
          userId: adminUserId,
          tokenHash: crypto.createHash('sha256').update(`unverified-${runId}`).digest('hex'),
          familyId,
          mfaVerified: false,
          expiresAt: new Date(Date.now() + 600000),
        },
      });

      const unverifiedAdminJwt = jwtService.sign({
        sub: adminUserId,
        email: adminEmail,
        role: 'admin',
        roles: ['super_admin', 'verification_admin'],
        fid: familyId,
        mfaVerified: false,
      });

      const resAdmin = await request(app.getHttpServer())
        .get('/v1/admin/users')
        .set('Authorization', `Bearer ${unverifiedAdminJwt}`)
        .expect(403);
      expect(resAdmin.body.errorCode).toBe('MFA_REQUIRED');

      const resIdentity = await request(app.getHttpServer())
        .get('/v1/identity/review-tasks')
        .set('Authorization', `Bearer ${unverifiedAdminJwt}`)
        .expect(403);
      expect(resIdentity.body.errorCode).toBe('MFA_REQUIRED');
    });

    it('enforces admin password -> mfaToken (no tokens) -> setup -> verify -> recovery code single use -> regenerate', async () => {
      const step1 = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: adminEmail, password, portal: 'admin' })
        .expect(200);

      expect(step1.body.mfaRequired).toBe(true);
      expect(step1.body.enrolled).toBe(false);
      expect(step1.body.mfaToken).toBeDefined();
      expect(step1.body.accessToken).toBeUndefined();
      expect(step1.body.refreshToken).toBeUndefined();

      const mfaEnrollToken = step1.body.mfaToken;

      const setupRes = await request(app.getHttpServer())
        .post('/v1/auth/mfa/setup')
        .send({ mfaToken: mfaEnrollToken })
        .expect(200);

      expect(setupRes.body.otpauthUri).toMatch(/^otpauth:\/\/totp\//);
      adminSecret =
        setupRes.body.manualEntryKey || extractSecretFromOtpauthUri(setupRes.body.otpauthUri);

      const totp1 = generateTotpCode(adminSecret);
      const verifySetupRes = await request(app.getHttpServer())
        .post('/v1/auth/mfa/setup/verify')
        .send({ mfaToken: mfaEnrollToken, code: totp1 })
        .expect(200);

      expect(verifySetupRes.body.accessToken).toBeDefined();
      expect(verifySetupRes.body.refreshToken).toBeDefined();
      expect(Array.isArray(verifySetupRes.body.recoveryCodes)).toBe(true);
      expect(verifySetupRes.body.recoveryCodes.length).toBeGreaterThanOrEqual(8);
      adminAccessToken = verifySetupRes.body.accessToken;
      recoveryCodes = verifySetupRes.body.recoveryCodes;

      // Verified admin token succeeds on /v1/admin/users
      await request(app.getHttpServer())
        .get('/v1/admin/users')
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .expect(200);

      // Re-login returns enrolled=true + challenge mfaToken
      const step2 = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: adminEmail, password })
        .expect(200);
      expect(step2.body.mfaRequired).toBe(true);
      expect(step2.body.enrolled).toBe(true);
      expect(step2.body.accessToken).toBeUndefined();

      // Recovery code works once
      const challengeOk = await request(app.getHttpServer())
        .post('/v1/auth/mfa/challenge')
        .send({ mfaToken: step2.body.mfaToken, recoveryCode: recoveryCodes[0] })
        .expect(200);
      expect(challengeOk.body.accessToken).toBeDefined();

      // Reusing same recovery code fails with 401 MFA_INVALID
      const step3 = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: adminEmail, password })
        .expect(200);
      const reuseRes = await request(app.getHttpServer())
        .post('/v1/auth/mfa/challenge')
        .send({ mfaToken: step3.body.mfaToken, recoveryCode: recoveryCodes[0] })
        .expect(401);
      expect(reuseRes.body.errorCode).toBe('MFA_INVALID');

      // Regenerate recovery codes requires fresh TOTP (next step to avoid same-step replay)
      const adminRow = await prisma.user.findUnique({
        where: { id: adminUserId },
        select: { mfaLastUsedStep: true },
      });
      const currentStep = Math.floor(Date.now() / 30000);
      const nextStep =
        adminRow?.mfaLastUsedStep !== null &&
        adminRow?.mfaLastUsedStep !== undefined &&
        currentStep <= adminRow.mfaLastUsedStep
          ? adminRow.mfaLastUsedStep + 1
          : currentStep + 1;
      const freshTotp = generateTotpCode(adminSecret, nextStep * 30 + 1);

      const regenerate = () =>
        request(app.getHttpServer())
          .post('/v1/auth/mfa/recovery-codes/regenerate')
          .set('Authorization', `Bearer ${adminAccessToken}`)
          .send({ code: freshTotp });

      const concurrent = await Promise.all([regenerate(), regenerate()]);
      expect(concurrent.map((response) => response.status).sort()).toEqual([200, 401]);
      const winner = concurrent.find((response) => response.status === 200)!;
      const rejected = concurrent.find((response) => response.status === 401)!;
      expect(rejected.body.errorCode).toBe('MFA_INVALID');
      expect(rejected.body).not.toHaveProperty('recoveryCodes');
      expect(winner.body.recoveryCodes).toHaveLength(10);
      expect(winner.body.recoveryCodes).not.toContain(recoveryCodes[1]);

      const replay = await regenerate().expect(401);
      expect(replay.body.errorCode).toBe('MFA_INVALID');
      const signInReplay = await request(app.getHttpServer())
        .post('/v1/auth/mfa/challenge')
        .send({ mfaToken: step3.body.mfaToken, code: freshTotp })
        .expect(401);
      expect(signInReplay.body.errorCode).toBe('MFA_INVALID');
      expect(signInReplay.body).not.toHaveProperty('accessToken');

      let throttleResponse = await regenerate();
      for (let attempt = 0; attempt < 5 && throttleResponse.status === 401; attempt++) {
        throttleResponse = await regenerate();
      }
      expect(throttleResponse.status).toBe(429);
      expect(throttleResponse.body.errorCode).toBe('RATE_LIMITED');
      expect(throttleResponse.body.retryAfterSeconds).toBeGreaterThan(0);
      expect(throttleResponse.headers['retry-after']).toBe(String(throttleResponse.body.retryAfterSeconds));

      const stored = await prisma.mfaRecoveryCode.findMany({
        where: { userId: adminUserId },
        select: { codeHash: true },
      });
      const winningHashes = (winner.body.recoveryCodes as string[]).map((code) =>
        crypto.createHash('sha256').update(code.replace(/-/g, '').toUpperCase()).digest('hex'),
      );
      expect(stored.map(({ codeHash }) => codeHash).sort()).toEqual(winningHashes.sort());
    });
  });

  describe('S2-02 & S2-07 Patient Attribution, MRN Exception, and Terminology', () => {
    it('rejects spoofed organizationId on every patient clinical create endpoint', async () => {
      await request(app.getHttpServer())
        .post('/v1/phr/observations')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          category: 'vital-signs',
          code: '8867-4',
          valueNumeric: 72,
          unit: 'bpm',
          unitCode: '/min',
          organizationId: activeOrgId,
        })
        .expect(400);

      await request(app.getHttpServer())
        .post('/v1/phr/conditions')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          code: 'I10',
          clinicalStatus: 'active',
          organizationId: activeOrgId,
        })
        .expect(400);

      await request(app.getHttpServer())
        .post('/v1/phr/medication-statements')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          code: '197361',
          codeDisplay: 'Metformin',
          status: 'active',
          organizationId: activeOrgId,
        })
        .expect(400);

      await request(app.getHttpServer())
        .post('/v1/phr/allergies')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          substanceCode: '70618',
          substanceDisplay: 'Penicillin',
          organizationId: activeOrgId,
        })
        .expect(400);

      await request(app.getHttpServer())
        .post('/v1/phr/documents')
        .set('Authorization', `Bearer ${patientToken}`)
        .field('docType', 'lab_report')
        .field('organizationId', activeOrgId)
        .attach('file', Buffer.from('%PDF-1.4\n%Valid\n'), {
          filename: 'lab.pdf',
          contentType: 'application/pdf',
        })
        .expect(400);
    });

    it('enforces SYSTEM_ORGANIZATION_ID on non-MRN identifier and validates active verified org for hospital_mrn (stored unverified)', async () => {
      // Non-MRN identifiers ignore the client organizationId and use SYSTEM_ORGANIZATION_ID
      const otherIdRes = await request(app.getHttpServer())
        .post('/v1/phr/me/identifiers')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          idType: 'other',
          system: 'other',
          value: `OTHER-${runId}`,
          organizationId: activeOrgId,
        })
        .expect(201);
      expect(otherIdRes.body.data.organizationId).toBe(SYSTEM_ORGANIZATION_ID);

      // This patient already has clinical records, so identity identifiers are locked
      const passportRes = await request(app.getHttpServer())
        .post('/v1/phr/me/identifiers')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          idType: 'passport',
          system: 'passport',
          issuingCountry: 'PK',
          value: `PP${runId.slice(-7)}`,
          organizationId: activeOrgId,
        })
        .expect(409);
      expect(passportRes.body.errorCode).toBe('FIELD_LOCKED');

      // Missing hospital org -> 404
      await request(app.getHttpServer())
        .post('/v1/phr/me/identifiers')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          idType: 'hospital_mrn',
          system: 'mrn',
          value: `MRN-${runId}`,
          organizationId: '11111111-1111-4111-8111-111111111111',
        })
        .expect(404);

      // Pending (inactive) hospital org -> 400
      await request(app.getHttpServer())
        .post('/v1/phr/me/identifiers')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          idType: 'hospital_mrn',
          system: 'mrn',
          value: `MRN-${runId}`,
          organizationId: pendingOrgId,
        })
        .expect(400);

      // Active verified hospital org -> 201 stored unverified
      const mrnRes = await request(app.getHttpServer())
        .post('/v1/phr/me/identifiers')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          idType: 'hospital_mrn',
          system: 'mrn',
          value: `MRN-${runId}`,
          organizationId: activeOrgId,
        })
        .expect(201);
      expect(mrnRes.body.data.organizationId).toBe(activeOrgId);
      expect(mrnRes.body.data.verifiedStatus).toBe('unverified');
    });

    it('validates S2-07 allergy enums and observation LOINC/UCUM allowlists', async () => {
      await request(app.getHttpServer())
        .post('/v1/phr/observations')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          category: 'vital-signs',
          code: '8867-4',
          codeSystem: 'http://snomed.info/sct',
          valueNumeric: 72,
        })
        .expect(400);

      await request(app.getHttpServer())
        .post('/v1/phr/observations')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          category: 'vital-signs',
          code: '8867-4',
          unitCode: 'invalid-ucum-code',
          valueNumeric: 72,
        })
        .expect(400);

      const okObs = await request(app.getHttpServer())
        .post('/v1/phr/observations')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          category: 'vital-signs',
          code: '8867-4',
          codeSystem: 'http://loinc.org',
          unit: 'bpm',
          unitCode: '/min',
          valueNumeric: 76,
        })
        .expect(201);
      expect(okObs.body.data.organizationId).toBe(SYSTEM_ORGANIZATION_ID);
      expect(okObs.body.data.codeSystem).toBe('http://loinc.org');
      expect(okObs.body.data.unitCode).toBe('/min');

      const okAllergy = await request(app.getHttpServer())
        .post('/v1/phr/allergies')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          substanceCode: '70618',
          substanceDisplay: 'Penicillin G',
          category: 'medication',
          type: 'allergy',
          criticality: 'high',
          verificationStatus: 'unconfirmed',
        })
        .expect(201);
      expect(okAllergy.body.data.category).toBe('medication');
      expect(okAllergy.body.data.criticality).toBe('high');
    });
  });

  describe('S2-04 & S2-05 Practitioner Application Session, Credential Lifecycle, and Revoke', () => {
    let doctorUserId = '';
    let practitionerId = '';
    let applicationToken = '';

    it('issues limited applicationToken usable ONLY on application endpoints and supports credential upload/delete/reject/resubmit/approve/revoke', async () => {
      const regDoc = await request(app.getHttpServer())
        .post('/v1/auth/register/practitioner')
        .send({
          fullName: 'Dr. Applicant',
          email: doctorEmail,
          phone: `+92334${runId.slice(-7).padStart(7, '0')}`,
          password,
          nationality_code: 'PK',
          registrationCountry: 'PK',
          registrationNumber: doctorPmdc,
          category: 'general_physician',
          ...E2E_PRACTITIONER_REFERENCE,
        })
        .expect(201);
      doctorUserId = regDoc.body.userId;
      createdUserIds.push(doctorUserId);

      const otp = '456789';
      const verifyOtpRes = await verifyPendingRegistrationBothChannels(
        app,
        prisma,
        doctorUserId,
        otp,
      );
      expect(verifyOtpRes.body).toEqual({
        message: expect.any(String),
        userId: doctorUserId,
        roles: expect.any(Array),
        applicationToken: expect.any(String),
        practitionerStatus: 'pending',
      });

      const practRow = await prisma.practitioner.findUnique({ where: { userId: doctorUserId } });
      practitionerId = practRow!.id;

      // Login while pending -> 403 PRACTITIONER_NOT_APPROVED + applicationToken (no access/refresh tokens)
      const pendingLogin = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: doctorEmail, password, portal: 'doctor' })
        .expect(403);
      expect(pendingLogin.body).toEqual({
        statusCode: 403,
        errorCode: 'PRACTITIONER_NOT_APPROVED',
        message: expect.any(String),
        requestId: expect.any(String),
        applicationToken: expect.any(String),
        practitionerStatus: 'pending',
      });
      applicationToken = pendingLogin.body.applicationToken;

      // Limited application token MUST be rejected everywhere else
      await request(app.getHttpServer())
        .get('/v1/phr/me')
        .set('Authorization', `Bearer ${applicationToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .get('/v1/shared/patients')
        .set('Authorization', `Bearer ${applicationToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .get('/v1/auth/me')
        .set('Authorization', `Bearer ${applicationToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .get('/v1/practitioners/me')
        .set('Authorization', `Bearer ${applicationToken}`)
        .expect(403);
      await request(app.getHttpServer())
        .get('/v1/admin/users')
        .set('Authorization', `Bearer ${applicationToken}`)
        .expect(403);

      // GET /v1/practitioners/me/application works
      const appGet = await request(app.getHttpServer())
        .get('/v1/practitioners/me/application')
        .set('Authorization', `Bearer ${applicationToken}`)
        .expect(200);
      expect(appGet.body.data.verificationStatus).toBe('pending');

      // Upload and delete pending credential
      const up1 = await request(app.getHttpServer())
        .post('/v1/practitioners/me/credentials')
        .set('Authorization', `Bearer ${applicationToken}`)
        .field('docType', 'pmdc_license')
        .attach('file', Buffer.from('%PDF-1.4\n%Cred1\n'), {
          filename: 'cred1.pdf',
          contentType: 'application/pdf',
        })
        .expect(201);
      const cred1Id = up1.body.data.id;

      await request(app.getHttpServer())
        .delete(`/v1/practitioners/me/credentials/${cred1Id}`)
        .set('Authorization', `Bearer ${applicationToken}`)
        .expect(200);

      // Upload valid credential for admin review
      const up2 = await request(app.getHttpServer())
        .post('/v1/practitioners/me/credentials')
        .set('Authorization', `Bearer ${applicationToken}`)
        .field('docType', 'pmdc_license')
        .attach('file', Buffer.from('%PDF-1.4\n%Cred2\n'), {
          filename: 'cred2.pdf',
          contentType: 'application/pdf',
        })
        .expect(201);
      const cred2Id = up2.body.data.id;

      // Appears in admin practitioner detail
      const adminDetail = await request(app.getHttpServer())
        .get(`/v1/admin/practitioners/${practitionerId}`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .expect(200);
      expect(adminDetail.body.credentials.some((c: any) => c.id === cred2Id)).toBe(true);

      // Admin rejects application
      await request(app.getHttpServer())
        .post(`/v1/admin/practitioners/${practitionerId}/reject`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({ reason: 'Blurry scan' })
        .expect(200);

      // Rejected credential cannot be deleted
      const rejDel = await request(app.getHttpServer())
        .delete(`/v1/practitioners/me/credentials/${cred2Id}`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .expect(403);
      expect(rejDel.body.errorCode).toBe('FORBIDDEN');

      // Re-login gets PRACTITIONER_REJECTED + rejectionReason + new applicationToken
      const rejectedLogin = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: doctorEmail, password })
        .expect(403);
      expect(rejectedLogin.body).toEqual({
        statusCode: 403,
        errorCode: 'PRACTITIONER_REJECTED',
        message: expect.any(String),
        requestId: expect.any(String),
        applicationToken: expect.any(String),
        practitionerStatus: 'rejected',
        rejectionReason: 'Blurry scan',
      });
      const resubmitAppToken = rejectedLogin.body.applicationToken;

      await request(app.getHttpServer())
        .delete(`/v1/practitioners/me/credentials/${cred2Id}`)
        .set('Authorization', `Bearer ${resubmitAppToken}`)
        .expect(400);

      // Resubmit requires new pending credential
      await request(app.getHttpServer())
        .post('/v1/practitioners/me/application/resubmit')
        .set('Authorization', `Bearer ${resubmitAppToken}`)
        .send({})
        .expect(400);

      await request(app.getHttpServer())
        .post('/v1/practitioners/me/credentials')
        .set('Authorization', `Bearer ${resubmitAppToken}`)
        .field('docType', 'pmdc_license')
        .attach('file', Buffer.from('%PDF-1.4\n%Cred3\n'), {
          filename: 'cred3.pdf',
          contentType: 'application/pdf',
        })
        .expect(201);

      const resub = await request(app.getHttpServer())
        .post('/v1/practitioners/me/application/resubmit')
        .set('Authorization', `Bearer ${resubmitAppToken}`)
        .send({ bio: 'Resubmitted clear license' })
        .expect(200);
      expect(resub.body.data.verificationStatus).toBe('pending');

      await recordE2EPmdcCheck(app, adminAccessToken, practitionerId);

      // Approve -> login succeeds -> old PATCH /verification is 404 -> POST /revoke revokes access
      await request(app.getHttpServer())
        .post(`/v1/admin/practitioners/${practitionerId}/approve`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({ reason: 'Verified clear license' })
        .expect(200);

      const approvedLogin = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: doctorEmail, password })
        .expect(200);
      expect(approvedLogin.body.accessToken).toBeDefined();

      await request(app.getHttpServer())
        .patch(`/v1/admin/practitioners/${practitionerId}/verification`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({ status: 'rejected', reason: 'Legacy endpoint removed' })
        .expect(404);

      const revokeRes = await request(app.getHttpServer())
        .post(`/v1/admin/practitioners/${practitionerId}/revoke`)
        .set('Authorization', `Bearer ${adminAccessToken}`)
        .send({ reason: 'License suspended by PMDC' })
        .expect(200);
      expect(revokeRes.body.verificationStatus).toBe('rejected');
    });
  });

  describe('S2-06 & S2-08 Organization OTP-First Staging and Health Readiness RLS', () => {
    it('ensures no User/Organization rows exist before OTP on POST /v1/organizations/register', async () => {
      const regRes = await request(app.getHttpServer())
        .post('/v1/organizations/register')
        .send({
          name: `S22 OTP Org ${runId}`,
          type_code: 'clinic',
          official_email: orgEmail,
          phone: `+92335${runId.slice(-7).padStart(7, '0')}`,
          admin_full_name: 'Clinic Owner',
          admin_email: orgAdminEmail,
          admin_phone: `+92333${runId.slice(-7).padStart(7, '0')}`,
          admin_password: password,
          nationality_code: 'PK',
        })
        .expect(201);

      expect(regRes.body).toMatchObject({
        challengeId: expect.any(String),
        userId: regRes.body.challengeId,
        unverifiedChannels: expect.arrayContaining(['phone', 'email']),
        expiresIn: 600,
        retryAfterSeconds: 60,
      });
      expect(regRes.body).not.toHaveProperty('code');
      expect(regRes.body).not.toHaveProperty('otp');
      expect(await prisma.user.findFirst({ where: { email: orgAdminEmail } })).toBeNull();
      expect(await prisma.organization.findFirst({ where: { contactEmail: orgEmail } })).toBeNull();

      const otp = '987654';
      await prisma.pendingRegistration.update({
        where: { id: regRes.body.challengeId },
        data: {
          emailCodeHash: crypto.createHash('sha256').update(otp).digest('hex'),
          emailExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
          emailAttempts: 0,
        },
      });
      const denied = await request(app.getHttpServer())
        .post('/v1/auth/verify-otp')
        .send({
          challengeId: regRes.body.challengeId,
          channel: 'email',
          code: '111111',
          purpose: 'verify_account',
        })
        .expect(400);
      expect(denied.body.errorCode).toBe('OTP_INVALID');
      expect(await prisma.user.findFirst({ where: { email: orgAdminEmail } })).toBeNull();
      expect(await prisma.organization.findFirst({ where: { contactEmail: orgEmail } })).toBeNull();
      await verifyPendingRegistrationBothChannels(app, prisma, regRes.body.challengeId, otp);

      const createdOrg = await prisma.organization.findFirst({ where: { contactEmail: orgEmail } });
      expect(createdOrg).toBeDefined();
      expect(createdOrg!.status).toBe('pending');
      createdOrgIds.push(createdOrg!.id);
    });

    it('reports RLS status on GET /v1/health/ready', async () => {
      const readyRes = await request(app.getHttpServer()).get('/v1/health/ready');
      expect([200, 503]).toContain(readyRes.status);
      expect(readyRes.body.rls).toBeDefined();
      expect(readyRes.body.rls).toHaveProperty('enforced');
      expect(readyRes.body.rls).toHaveProperty('isSuperuser');
      expect(readyRes.body.rls).toHaveProperty('bypassRls');
    });
  });
});
