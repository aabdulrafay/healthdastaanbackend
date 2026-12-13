import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import * as crypto from 'crypto';
import * as bcrypt from 'bcrypt';
import {
  AdminRole,
  ConsentAccessType,
  ConsentDataType,
  ConsentPurpose,
  Gender,
  MemberStatus,
  OrgStaffRole,
  OrganizationStatus,
  PractitionerCategory,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { SYSTEM_ORGANIZATION_ID } from '../src/database/constants';
import { GlobalExceptionFilter } from '../src/common/filters/global-exception.filter';
import { loginAdminWithMfa } from './helpers/mfa.helper';
import { verifyPendingRegistrationBothChannels } from './helpers/registration-otp.e2e';
import { configureE2ERegistrationClientIps } from './helpers/registration-rate-limit.e2e';
import {
  E2E_PRACTITIONER_REFERENCE,
  ensureE2EPractitionerReference,
  recordE2EPmdcCheck,
} from './helpers/practitioner-reference.e2e';

jest.setTimeout(240000);

describe('End-to-End Demo Flow (UC-01..UC-12) & P1 Backend Workflows (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const runId = Date.now().toString().slice(-6);
  const password = 'StrongPass@2026!';
  const patientEmail = `demo.pat.${runId}@test.local`;
  const patientPhone = `+923110${runId}`;
  const patientCnic = `35202-${runId}1-1`;
  const doctorEmail = `demo.doc.${runId}@test.local`;
  const doctorPhone = `+923120${runId}`;
  const doctorPmdc = `${runId}-D`;

  let adminUserId: string;
  let adminToken: string;

  let clinicOrgId: string;
  let clinicStaffUserId: string;
  let clinicStaffToken: string;

  let patientChallengeId: string;
  let patientId: string;
  let patientToken: string;
  let patientRefreshToken: string;

  let doctorChallengeId: string;
  let doctorId: string;
  let doctorToken: string;

  let doctorReadConsentId: string;
  let clinicWriteConsentId: string;
  let clinicObsId: string;

  const extraUserIds: string[] = [];
  const extraPatientIds: string[] = [];
  const extraOrgIds: string[] = [];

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
    app.useGlobalFilters(new GlobalExceptionFilter());
    await app.init();

    prisma = app.get(PrismaService);
    await ensureE2EPractitionerReference(prisma);

    await prisma.organization.upsert({
      where: { id: SYSTEM_ORGANIZATION_ID },
      update: { status: OrganizationStatus.verified, isSystem: true },
      create: {
        id: SYSTEM_ORGANIZATION_ID,
        name: 'HealthDastaan Patient Self-Reported',
        typeCode: 'system',
        isSystem: true,
        status: OrganizationStatus.verified,
        country: 'PK',
      },
    });

    const pwHash = await bcrypt.hash(password, 10);

    // Seed Admin for UC-04 approval & M3 MPI operations
    const adm = await prisma.user.create({
      data: {
        email: `demo.admin.${runId}@test.local`,
        passwordHash: pwHash,
        role: UserRole.admin,
        status: UserStatus.active,
        nationalityCode: 'PK',
        adminProfile: {
          create: {
            isSuperAdmin: true,
            roles: [AdminRole.super_admin, AdminRole.verification_admin, AdminRole.api_control_admin],
          },
        },
      },
    });
    adminUserId = adm.id;
    extraUserIds.push(adminUserId);

    const admLogin = await loginAdminWithMfa(app, `demo.admin.${runId}@test.local`, password, { prisma });
    adminToken = admLogin.accessToken;

    // Seed Verified Clinic & Staff for Step 5 & Step 7
    const clinic = await prisma.organization.create({
      data: {
        name: `Demo Verified Clinic ${runId}`,
        typeCode: 'clinic',
        status: OrganizationStatus.verified,
        contactEmail: `demo.clinic.${runId}@test.local`,
        contactPhone: `+923130${runId}`,
        country: 'PK',
      },
    });
    clinicOrgId = clinic.id;
    extraOrgIds.push(clinicOrgId);

    const staff = await prisma.user.create({
      data: {
        email: `demo.staff.${runId}@test.local`,
        passwordHash: pwHash,
        role: UserRole.org_staff,
        status: UserStatus.active,
        nationalityCode: 'PK',
        organizationMembers: {
          create: {
            organizationId: clinicOrgId,
            staffRole: OrgStaffRole.staff,
            status: MemberStatus.active,
          },
        },
      },
    });
    clinicStaffUserId = staff.id;
    extraUserIds.push(clinicStaffUserId);

    const staffLogin = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ identifier: `demo.staff.${runId}@test.local`, password })
      .expect(200);
    clinicStaffToken = staffLogin.body.accessToken ?? staffLogin.body.data?.accessToken;
  }, 90000);

  afterAll(async () => {
    try {
      const patIds = [patientId, ...extraPatientIds].filter(Boolean);
      const userIds = [patientChallengeId, doctorChallengeId, ...extraUserIds].filter(Boolean);
      await prisma.pendingRegistration.deleteMany({
        where: { email: { in: [patientEmail, doctorEmail] } },
      });
      await prisma.withContext({ isAdmin: true, systemContext: true, identityCorrection: true }, async (tx) => {
        if (patIds.length > 0) {
          await tx.fhirSyncOutbox.deleteMany({ where: { patientId: { in: patIds } } });
          await tx.patientContact.deleteMany({ where: { patientId: { in: patIds } } });
          await tx.medicationStatement.deleteMany({ where: { patientId: { in: patIds } } });
          await tx.allergyIntolerance.deleteMany({ where: { patientId: { in: patIds } } });
          await tx.condition.deleteMany({ where: { patientId: { in: patIds } } });
          await tx.observation.deleteMany({ where: { patientId: { in: patIds } } });
          await tx.consent.deleteMany({ where: { patientId: { in: patIds } } });
          await tx.patientIdentifier.deleteMany({ where: { patientId: { in: patIds } } });
          await tx.patient.deleteMany({ where: { id: { in: patIds } } });
        }
        if (extraOrgIds.length > 0) {
          await tx.apiClient.deleteMany({ where: { organizationId: { in: extraOrgIds } } });
          await tx.organizationMember.deleteMany({ where: { organizationId: { in: extraOrgIds } } });
          await tx.organization.deleteMany({ where: { id: { in: extraOrgIds } } });
        }
        if (userIds.length > 0) {
          await tx.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
          await tx.verificationCode.deleteMany({ where: { userId: { in: userIds } } });
          await tx.adminProfile.deleteMany({ where: { userId: { in: userIds } } });
          await tx.practitionerCredential.deleteMany({
            where: { practitioner: { userId: { in: userIds } } },
          });
          await tx.practitioner.deleteMany({ where: { userId: { in: userIds } } });
        }
      });
    } catch (err) {
      console.warn('use-cases cleanup warning:', err);
    }
    await app.close();
  }, 45000);

  describe('Part A: USE_CASES.md 10-Step Demo Flow (UC-01 to UC-12)', () => {
    it('Step 1 (UC-01): Patient registers (OTP-first), verifies OTP, and logs in', async () => {
      const regRes = await request(app.getHttpServer())
        .post('/v1/auth/register/patient')
        .send({
          fullName: 'Sara Khan',
          email: patientEmail,
          phone: patientPhone,
          password,
          nationality_code: 'PK',
          nationalId: patientCnic,
          gender: 'female',
          dob: '1996-05-14',
        })
        .expect(201);
      patientChallengeId = regRes.body.userId;

      // No permanent user before OTP verification
      expect(await prisma.user.findUnique({ where: { id: patientChallengeId } })).toBeNull();

      const otp = '654321';
      await verifyPendingRegistrationBothChannels(app, prisma, patientChallengeId, otp);

      const loginRes = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: patientEmail, password })
        .expect(200);
      patientToken = loginRes.body.accessToken;
      patientRefreshToken = loginRes.body.refreshToken;
      expect(patientToken).toBeDefined();

      const meRes = await request(app.getHttpServer())
        .get('/v1/phr/me')
        .set('Authorization', `Bearer ${patientToken}`)
        .expect(200);
      patientId = meRes.body.data.id;
      expect(patientId).toBeDefined();
    });

    it('Step 2 (UC-05, UC-12): Patient adds vitals, allergy, condition, medicine, and emergency contact', async () => {
      await request(app.getHttpServer())
        .post('/v1/phr/observations')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          category: 'vital-signs',
          code: '8867-4',
          codeDisplay: 'Heart rate',
          valueNumeric: 78,
          unit: 'bpm',
        })
        .expect(201);

      await request(app.getHttpServer())
        .post('/v1/phr/allergies')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          substanceCode: '91936005',
          substanceDisplay: 'Penicillin',
          reaction: 'Rash',
          severity: 'moderate',
        })
        .expect(201);

      await request(app.getHttpServer())
        .post('/v1/phr/conditions')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          code: 'E11.9',
          codeDisplay: 'Type 2 diabetes mellitus',
          clinicalStatus: 'active',
        })
        .expect(201);

      await request(app.getHttpServer())
        .post('/v1/phr/medication-statements')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          code: '860975',
          codeDisplay: 'Metformin 500mg',
          dosageText: '1 tablet twice daily',
          status: 'active',
        })
        .expect(201);

      await request(app.getHttpServer())
        .post('/v1/phr/me/contacts')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          name: 'Zainab Khan',
          relationship: 'sister',
          phone: '+923001234567',
        })
        .expect(201);
    });

    it('Step 3 (UC-03): Doctor registers, verifies OTP, and practitioner login is blocked while pending', async () => {
      const regRes = await request(app.getHttpServer())
        .post('/v1/auth/register/practitioner')
        .send({
          fullName: 'Dr. Omar Siddiqui',
          email: doctorEmail,
          phone: doctorPhone,
          password,
          registrationNumber: doctorPmdc,
          registrationAuthority: 'PMDC',
          category: PractitionerCategory.general_physician,
          ...E2E_PRACTITIONER_REFERENCE,
          nationality_code: 'PK',
        })
        .expect(201);
      doctorChallengeId = regRes.body.userId;

      const otp = '222333';
      await verifyPendingRegistrationBothChannels(app, prisma, doctorChallengeId, otp);

      const docRow = await prisma.practitioner.findUnique({ where: { userId: doctorChallengeId } });
      expect(docRow).toBeDefined();
      doctorId = docRow!.id;

      const loginAttempt = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: doctorEmail, password })
        .expect(403);
      expect(loginAttempt.body.errorCode).toBe('PRACTITIONER_NOT_APPROVED');
      expect(loginAttempt.body.accessToken).toBeUndefined();
    });

    it('Step 4 (UC-04): Admin approves doctor; doctor logs in, edits profile, and appears in directory', async () => {
      await prisma.practitionerCredential.create({
        data: {
          practitionerId: doctorId,
          docType: 'pmdc_license',
          fileKey: `private/credentials/demo-${runId}.pdf`,
          fileName: 'demo-pmdc.pdf',
          contentType: 'application/pdf',
          sizeBytes: 512,
        },
      });

      await recordE2EPmdcCheck(app, adminToken, doctorId);

      await request(app.getHttpServer())
        .post(`/v1/admin/practitioners/${doctorId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'PMDC license verified in demo flow' })
        .expect(200);

      const docLogin = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: doctorEmail, password })
        .expect(200);
      doctorToken = docLogin.body.accessToken;
      expect(doctorToken).toBeDefined();

      await request(app.getHttpServer())
        .patch('/v1/practitioners/me')
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({
          bio: 'General Physician with 10 years experience',
          practiceAddress: '12 Demo Road, F-7/3, Islamabad',
          feeAmount: 2000,
        })
        .expect(200);

      // Qualifications lock after approval and need a profile change request
      const lockedRes = await request(app.getHttpServer())
        .patch('/v1/practitioners/me')
        .set('Authorization', `Bearer ${doctorToken}`)
        .send({ qualification: 'MBBS' })
        .expect(409);
      expect(lockedRes.body.errorCode).toBe('FIELD_LOCKED');

      const dirRes = await request(app.getHttpServer())
        .get(`/v1/directory/practitioners/${doctorId}`)
        .expect(200);
      expect(dirRes.body.data.id).toBe(doctorId);
    });

    it('Step 5 (UC-06): Patient grants doctor read consent (vitals, allergies, conditions) and clinic write consent (labs)', async () => {
      const periodEnd = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();

      for (const dt of [ConsentDataType.vitals, ConsentDataType.allergies, ConsentDataType.conditions]) {
        const res = await request(app.getHttpServer())
          .post('/v1/consents')
          .set('Authorization', `Bearer ${patientToken}`)
          .send({
            granteeType: 'practitioner',
            granteeId: doctorId,
            dataType: dt,
            accessType: ConsentAccessType.read,
            purpose: ConsentPurpose.treatment,
            periodEnd,
          })
          .expect(201);
        if (dt === ConsentDataType.vitals) {
          doctorReadConsentId = res.body.data.id;
        }
      }

      const orgConRes = await request(app.getHttpServer())
        .post('/v1/consents')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({
          granteeType: 'organization',
          granteeId: clinicOrgId,
          dataType: ConsentDataType.labs,
          accessType: ConsentAccessType.write,
          purpose: ConsentPurpose.treatment,
          periodEnd,
        })
        .expect(201);
      clinicWriteConsentId = orgConRes.body.data.id;
    });

    it('Step 6 (UC-08): Doctor opens shared patient and sees only consented data (medications blocked 403)', async () => {
      const listRes = await request(app.getHttpServer())
        .get('/v1/shared/patients')
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(200);
      const entry = listRes.body.data.find((p: any) => p.patientId === patientId);
      expect(entry).toBeDefined();

      const summaryRes = await request(app.getHttpServer())
        .get(`/v1/shared/patients/${patientId}/summary`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(200);
      expect(summaryRes.body.data.latestVitals.length).toBeGreaterThanOrEqual(1);
      expect(summaryRes.body.data.allergies.length).toBeGreaterThanOrEqual(1);
      expect(summaryRes.body.data.activeConditions.length).toBeGreaterThanOrEqual(1);
      expect(summaryRes.body.data.currentMedications).toEqual({
        statements: [],
        prescriptions: [],
      });

      await request(app.getHttpServer())
        .get(`/v1/shared/patients/${patientId}/medications`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(403);
    });

    it('Step 7 (UC-09): Clinic adds a lab result under write consent', async () => {
      const writeRes = await request(app.getHttpServer())
        .post(`/v1/shared/patients/${patientId}/observations`)
        .set('Authorization', `Bearer ${clinicStaffToken}`)
        .send({
          category: 'laboratory',
          code: '718-7',
          codeDisplay: 'Hemoglobin',
          valueNumeric: 13.8,
          unit: 'g/dL',
        })
        .expect(201);

      clinicObsId = writeRes.body.data.id;
      expect(clinicObsId).toBeDefined();
      expect(writeRes.body.data.status).toBe('final');
    });

    it('Step 8 (UC-05, UC-10): Patient sees clinic record and access log', async () => {
      const obsRes = await request(app.getHttpServer())
        .get('/v1/phr/observations')
        .set('Authorization', `Bearer ${patientToken}`)
        .expect(200);
      const clinicRecord = obsRes.body.data.find((o: any) => o.id === clinicObsId);
      expect(clinicRecord).toBeDefined();
      expect(clinicRecord.organizationId).toBe(clinicOrgId);

      const logRes = await request(app.getHttpServer())
        .get('/v1/access-log/me')
        .set('Authorization', `Bearer ${patientToken}`)
        .expect(200);
      expect(logRes.body.data.some((l: any) => l.actionCode === 'RECORD_CREATED_BY_ORG')).toBe(true);
    });

    it('Step 9 (UC-07): Patient withdraws doctor consent; next request is denied and logged', async () => {
      await request(app.getHttpServer())
        .post(`/v1/consents/${doctorReadConsentId}/withdraw`)
        .set('Authorization', `Bearer ${patientToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .get(`/v1/shared/patients/${patientId}/observations`)
        .set('Authorization', `Bearer ${doctorToken}`)
        .expect(403);

      const logRes = await request(app.getHttpServer())
        .get('/v1/access-log/me?outcome=denied')
        .set('Authorization', `Bearer ${patientToken}`)
        .expect(200);
      expect(logRes.body.data.some((l: any) => l.outcome === 'denied')).toBe(true);
    });

    it('Step 10 (UC-11): Patient exports full record as FHIR R4 Bundle including Patient.contact', async () => {
      const bundleRes = await request(app.getHttpServer())
        .get('/v1/fhir/me/$everything')
        .set('Authorization', `Bearer ${patientToken}`)
        .expect(200);

      expect(bundleRes.body.resourceType).toBe('Bundle');
      const types = bundleRes.body.entry.map((e: any) => e.resource.resourceType);
      expect(types).toContain('Patient');
      expect(types).toContain('Observation');
      expect(types).toContain('AllergyIntolerance');
      expect(types).toContain('Condition');
      expect(types).toContain('MedicationStatement');

      const patResource = bundleRes.body.entry.find((e: any) => e.resource.resourceType === 'Patient').resource;
      expect(patResource.contact?.length).toBeGreaterThanOrEqual(1);
    });
  });

  describe('Part B: Additional P1 Backend Workflows (M1, M3, M8, P5)', () => {
    it('M1: Logout revokes refresh token family and blocks token refresh', async () => {
      await request(app.getHttpServer())
        .post('/v1/auth/logout')
        .set('Authorization', `Bearer ${patientToken}`)
        .send({ refreshToken: patientRefreshToken })
        .expect(200);

      await request(app.getHttpServer())
        .post('/v1/auth/refresh')
        .send({ refreshToken: patientRefreshToken })
        .expect(401);
    });

    it('M3: MPI detects duplicates, merges records, and supports undo merge', async () => {
      const { p1, p2 } = await prisma.withContext({ isAdmin: true, systemContext: true }, async (tx) => {
        const pat1 = await tx.patient.create({
          data: {
            givenName: 'Tariq',
            familyName: 'Mehmood',
            gender: Gender.male,
            dob: new Date('1988-08-15'),
          },
        });
        const pat2 = await tx.patient.create({
          data: {
            givenName: 'Tariq',
            familyName: 'Mehmood',
            gender: Gender.male,
            dob: new Date('1988-08-15'),
          },
        });
        return { p1: pat1, p2: pat2 };
      });
      extraPatientIds.push(p1.id, p2.id);

      const detectRes = await request(app.getHttpServer())
        .post('/v1/identity/detect-duplicates')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ patientId: p1.id })
        .expect(200);
      expect(typeof (detectRes.body.tasksCreated ?? detectRes.body.data?.tasksCreated)).toBe('number');

      const mergeRes = await request(app.getHttpServer())
        .post('/v1/identity/merge')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          sourcePatientId: p2.id,
          targetPatientId: p1.id,
          reason: 'P5 E2E duplicate verification',
        })
        .expect(200);
      const historyId = mergeRes.body.mergeHistoryId ?? mergeRes.body.data?.mergeHistoryId;
      expect(historyId).toBeDefined();

      await request(app.getHttpServer())
        .post(`/v1/identity/merge/${historyId}/undo`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'P5 E2E undo verification' })
        .expect(200);
    });

    it('M8: Organization registration, admin verification, API client creation, and client_credentials token', async () => {
      const regOrg = await request(app.getHttpServer())
        .post('/v1/organizations/register')
        .send({
          name: `Demo Hospital ${runId}`,
          type_code: 'hospital',
          official_email: `hosp.${runId}@test.local`,
          phone: `+923340${runId}`,
          admin_full_name: 'Hosp Admin',
          admin_email: `hosp.admin.${runId}@test.local`,
          admin_phone: `+92333${runId.slice(-7).padStart(7, '0')}`,
          admin_password: password,
          nationality_code: 'PK',
        })
        .expect(201);

      const orgChallengeId = regOrg.body.challengeId;
      expect(orgChallengeId).toBeDefined();
      extraUserIds.push(orgChallengeId);

      // Verify OTP on staged organization registration (S2-06)
      const orgOtp = '889900';
      await verifyPendingRegistrationBothChannels(app, prisma, orgChallengeId, orgOtp);

      const createdHosp = await prisma.organization.findFirst({
        where: { contactEmail: `hosp.${runId}@test.local` },
      });
      expect(createdHosp).toBeDefined();
      const newOrgId = createdHosp!.id;
      extraOrgIds.push(newOrgId);

      await request(app.getHttpServer())
        .patch(`/v1/admin/organizations/${newOrgId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: 'verified', reason: 'Verified in P5' })
        .expect(200);

      const staffLogin = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: `hosp.admin.${runId}@test.local`, password })
        .expect(200);
      const hospToken = staffLogin.body.accessToken;

      const cliRes = await request(app.getHttpServer())
        .post('/v1/organizations/me/api-clients')
        .set('Authorization', `Bearer ${hospToken}`)
        .send({ name: 'Hosp EHR Client', scopes: ['fhir:write'] })
        .expect(201);

      const cId = cliRes.body.clientId ?? cliRes.body.data?.clientId;
      const cSecret = cliRes.body.clientSecret ?? cliRes.body.data?.clientSecret;
      expect(cId).toBeDefined();
      expect(cSecret).toBeDefined();

      const tokRes = await request(app.getHttpServer())
        .post('/v1/auth/client-credentials')
        .send({ clientId: cId, clientSecret: cSecret })
        .expect(200);
      expect(tokRes.body.access_token ?? tokRes.body.data?.access_token).toBeDefined();
    });

    it('P5: Readiness GET /v1/health/ready and Liveness GET /v1/health probes respond cleanly', async () => {
      const live = await request(app.getHttpServer()).get('/v1/health').expect(200);
      expect(live.body.db ?? live.body.data?.db).toBe('ok');

      const ready = await request(app.getHttpServer()).get('/v1/health/ready');
      expect([200, 503]).toContain(ready.status);
    });
  });
});
