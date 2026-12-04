import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import * as bcrypt from 'bcrypt';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { SYSTEM_ORGANIZATION_ID } from '../src/database/constants';
import {
  UserRole,
  UserStatus,
  Gender,
  PractitionerCategory,
  ApprovalStatus,
  EncounterClass,
  EncounterStatus,
  ConditionClinicalStatus,
  ConditionVerificationStatus,
} from '@prisma/client';

jest.setTimeout(120000);

describe('M5 – FHIR Interoperability & Repository (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const testRunId = Date.now().toString().slice(-6);
  const password = 'SuperSecurePassword123!';

  // Patient A
  const patientEmailA = `fhir_p_a_${testRunId}@test.com`;
  const patientPhoneA = `+92321${testRunId.padStart(7, '0')}`;
  let userAId: string;
  let patientAId: string;
  let tokenA: string;

  // Patient B (Cross-tenant security)
  const patientEmailB = `fhir_p_b_${testRunId}@test.com`;
  const patientPhoneB = `+92322${testRunId.padStart(7, '0')}`;
  let userBId: string;
  let patientBId: string;
  let tokenB: string;

  // Doctor (Unconsented practitioner test)
  const doctorEmail = `fhir_dr_${testRunId}@test.com`;
  const doctorPhone = `+92323${testRunId.padStart(7, '0')}`;
  let doctorUserId: string;
  let practitionerId: string;
  let tokenDoctor: string;

  // Clinical Test Records for Patient A
  let encounterAId: string;
  let observationAId: string;
  let conditionAId: string;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );

    await app.init();
    prisma = app.get(PrismaService);

    const passwordHash = await bcrypt.hash(password, 10);

    // 1. Create Patient A & Patient B under system/admin RLS context
    const { userA, userB } = await prisma.withContext(
      { isAdmin: true, systemContext: true },
      async (tx) => {
        const createdA = await tx.user.create({
          data: {
            email: patientEmailA,
            phone: patientPhoneA,
            passwordHash,
            role: UserRole.patient,
            status: UserStatus.active,
            nationalityCode: 'PK',
            patient: {
              create: {
                givenName: 'Zubair',
                familyName: 'Ahmed',
                gender: Gender.male,
                dob: new Date('1992-06-20'),
              },
            },
          },
          include: { patient: true },
        });

        const createdB = await tx.user.create({
          data: {
            email: patientEmailB,
            phone: patientPhoneB,
            passwordHash,
            role: UserRole.patient,
            status: UserStatus.active,
            nationalityCode: 'PK',
            patient: {
              create: {
                givenName: 'Bilal',
                familyName: 'Saeed',
                gender: Gender.male,
              },
            },
          },
          include: { patient: true },
        });

        return { userA: createdA, userB: createdB };
      },
    );
    userAId = userA.id;
    patientAId = userA.patient!.id;
    userBId = userB.id;
    patientBId = userB.patient!.id;

    // 3. Create Doctor
    const doctorUser = await prisma.user.create({
      data: {
        email: doctorEmail,
        phone: doctorPhone,
        passwordHash,
        role: UserRole.practitioner,
        status: UserStatus.active,
        nationalityCode: 'PK',
        practitioner: {
          create: {
            givenName: 'Dr. Imran',
            familyName: 'Farooq',
            registrationNumber: `PMC-FHIR-${testRunId}`,
            category: PractitionerCategory.general_physician,
            verificationStatus: ApprovalStatus.approved,
          },
        },
      },
      include: { practitioner: true },
    });
    doctorUserId = doctorUser.id;
    practitionerId = doctorUser.practitioner!.id;

    // 4. Authenticate & Obtain Tokens
    const loginA = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ identifier: patientEmailA, password })
      .expect(200);
    tokenA = loginA.body.accessToken;

    const loginB = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ identifier: patientEmailB, password })
      .expect(200);
    tokenB = loginB.body.accessToken;

    const loginDoc = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ identifier: doctorEmail, password })
      .expect(200);
    tokenDoctor = loginDoc.body.accessToken;

    // 5. Seed clinical encounter & create observation/condition for Patient A
    const seededEncounter = await prisma.withContext(
      { patientId: patientAId, organizationId: SYSTEM_ORGANIZATION_ID, isAdmin: true },
      (tx) =>
        tx.encounter.create({
          data: {
            patientId: patientAId,
            organizationId: SYSTEM_ORGANIZATION_ID,
            encounterClass: EncounterClass.ambulatory,
            status: EncounterStatus.in_progress,
            periodStart: new Date('2026-03-10T09:00:00Z'),
          },
        }),
    );
    encounterAId = seededEncounter.id;

    const obsRes = await request(app.getHttpServer())
      .post('/v1/phr/observations')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        encounterId: encounterAId,
        category: 'vital_signs',
        code: '8867-4',
        codeDisplay: 'Heart rate',
        valueNumeric: 74,
        unit: 'beats/minute',
        effectiveTime: '2026-03-10T09:15:00Z',
      })
      .expect(201);
    observationAId = obsRes.body.data.id;

    const condRes = await request(app.getHttpServer())
      .post('/v1/phr/conditions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        encounterId: encounterAId,
        code: 'I10',
        codeDisplay: 'Essential (primary) hypertension',
        clinicalStatus: ConditionClinicalStatus.active,
        verificationStatus: ConditionVerificationStatus.confirmed,
        onsetDate: '2024-01-10',
      })
      .expect(201);
    conditionAId = condRes.body.data.id;
  });

  afterAll(async () => {
    try {
      const patientIds = [patientAId, patientBId].filter(Boolean);
      const userIds = [userAId, userBId, doctorUserId].filter(Boolean);

      if (patientIds.length > 0) {
        await prisma.withContext({ isAdmin: true, systemContext: true }, async (tx) => {
          await tx.fhirResource.deleteMany({ where: { patientId: { in: patientIds } } });
          await tx.condition.deleteMany({ where: { patientId: { in: patientIds } } });
          await tx.observation.deleteMany({ where: { patientId: { in: patientIds } } });
          await tx.encounter.deleteMany({ where: { patientId: { in: patientIds } } });
          await tx.patientIdentifier.deleteMany({ where: { patientId: { in: patientIds } } });
          await tx.patient.deleteMany({ where: { id: { in: patientIds } } });
        });
      }

      if (practitionerId) {
        await prisma.practitioner.deleteMany({ where: { id: practitionerId } });
      }

      if (userIds.length > 0) {
        await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
    } catch (err) {
      // Best-effort cleanup
    }

    if (app) {
      await app.close();
    }
  });

  // ============================================================================
  // 1. Live HAPI FHIR Server Probe
  // ============================================================================
  describe('1. GET /v1/fhir/health', () => {
    it('should reject non-admin patient request with 403', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/fhir/health')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(403);
    });

    it('should reject unauthenticated request with 401', async () => {
      await request(app.getHttpServer()).get('/v1/fhir/health').expect(401);
    });
  });

  // ============================================================================
  // 2. Patient Bundle Export ($everything)
  // ============================================================================
  describe('2. GET /v1/fhir/me/$everything & /patients/:id/$everything', () => {
    it('should block Patient A from /v1/fhir/patients/:id/$everything (403) and allow GET /v1/fhir/me/$everything', async () => {
      await request(app.getHttpServer())
        .get(`/v1/fhir/patients/${patientAId}/$everything`)
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(403);

      const res = await request(app.getHttpServer())
        .get('/v1/fhir/me/$everything')
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/application\/fhir\+json/);
      expect(res.body.resourceType).toBe('Bundle');
      expect(res.body.type).toBe('collection');
      expect(res.body.total).toBeGreaterThanOrEqual(4); // Patient + Encounter + Observation + Condition

      // Verify resource inclusions
      const types = res.body.entry.map((e: any) => e.resource.resourceType);
      expect(types).toContain('Patient');
      expect(types).toContain('Encounter');
      expect(types).toContain('Observation');
      expect(types).toContain('Condition');

      // Verify LOINC code on observation
      const obs = res.body.entry.find((e: any) => e.resource.resourceType === 'Observation');
      expect(obs.resource.code.coding[0].code).toBe('8867-4');
      expect(obs.resource.valueQuantity.value).toBe(74);

      // Verify ICD-10 code on condition
      const cond = res.body.entry.find((e: any) => e.resource.resourceType === 'Condition');
      expect(cond.resource.code.coding[0].code).toBe('I10');
    });

    it('Security: Patient B should NOT be able to export Patient A FHIR Bundle (403 Forbidden)', async () => {
      const res = await request(app.getHttpServer())
        .get(`/v1/fhir/patients/${patientAId}/$everything`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect([403, 404]).toContain(res.status);
    });

    it('Security: Doctor WITHOUT active consent should NOT be able to export Patient A Bundle (403 Forbidden)', async () => {
      const res = await request(app.getHttpServer())
        .get(`/v1/fhir/patients/${patientAId}/$everything`)
        .set('Authorization', `Bearer ${tokenDoctor}`);

      expect(res.status).toBe(403);
    });
  });

  // ============================================================================
  // 3. Single FHIR Resource Retrieval
  // ============================================================================
  describe('3. GET /v1/fhir/:resourceType/:id', () => {
    it('should allow Patient A to retrieve own Observation as FHIR R4', async () => {
      const res = await request(app.getHttpServer())
        .get(`/v1/fhir/Observation/${observationAId}`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/application\/fhir\+json/);
      expect(res.body.resourceType).toBe('Observation');
      expect(res.body.id).toBe(observationAId);
      expect(res.body.subject.reference).toBe(`Patient/${patientAId}`);
    });

    it('should allow Patient A to retrieve own Encounter as FHIR R4', async () => {
      const res = await request(app.getHttpServer())
        .get(`/v1/fhir/Encounter/${encounterAId}`)
        .set('Authorization', `Bearer ${tokenA}`);

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toMatch(/application\/fhir\+json/);
      expect(res.body.resourceType).toBe('Encounter');
      expect(res.body.id).toBe(encounterAId);
      expect(res.body.class.code).toBe('AMB');
    });

    it('Security: Patient B should NOT be able to retrieve Patient A Observation (403 Forbidden)', async () => {
      const res = await request(app.getHttpServer())
        .get(`/v1/fhir/Observation/${observationAId}`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect([403, 404]).toContain(res.status);
    });

    it('Security: Doctor WITHOUT consent should NOT be able to retrieve Patient A Observation (403/404 Denied)', async () => {
      const res = await request(app.getHttpServer())
        .get(`/v1/fhir/Observation/${observationAId}`)
        .set('Authorization', `Bearer ${tokenDoctor}`);

      expect([403, 404]).toContain(res.status);
    });
  });
});
