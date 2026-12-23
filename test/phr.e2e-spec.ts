import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, NotFoundException, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import * as bcrypt from 'bcrypt';
import { Readable } from 'stream';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { PhrService } from '../src/modules/phr/phr.service';
import * as privateObjectStream from '../src/common/utils/private-object-stream';
import { TimelineItemDto } from '../src/modules/phr/dto/timeline.dto';
import { SYSTEM_ORGANIZATION_ID } from '../src/database/constants';
import {
  UserRole,
  UserStatus,
  Gender,
  OrganizationStatus,
  EncounterClass,
  EncounterStatus,
  ConditionClinicalStatus,
  MedicationRequestStatus,
  MedicationStatementStatus,
  AllergyClinicalStatus,
  AllergySeverity,
  DocumentType,
  DocumentStatus,
  IdentifierType,
} from '@prisma/client';

jest.setTimeout(120000);

describe('PHR (Personal Health Record) Module (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const testRunId = Date.now().toString().slice(-6);
  const password = 'SuperSecurePassword123!';

  // Patient A
  const patientEmailA = `patient_a_${testRunId}@test.com`;
  const patientPhoneA = `+92301${testRunId.padStart(7, '0')}`;
  let userAId: string;
  let patientAId: string;
  let tokenA: string;

  // Patient B (for cross-tenant / RLS isolation testing)
  const patientEmailB = `patient_b_${testRunId}@test.com`;
  const patientPhoneB = `+92302${testRunId.padStart(7, '0')}`;
  let userBId: string;
  let patientBId: string;
  let tokenB: string;

  // Record IDs created by Patient A
  let createdEncounterId: string;
  let createdObservationId: string;
  let createdConditionId: string;
  let createdMedRequestId: string;
  let createdMedStatementId: string;
  let createdAllergyId: string;
  let createdDocumentId: string;
  let timelineClinicId: string | undefined;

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

    // Ensure System Organization exists (required for default self-reported encounter references)
    await prisma.organization.upsert({
      where: { id: SYSTEM_ORGANIZATION_ID },
      update: {
        name: 'HealthDastaan Patient Self-Reported',
        typeCode: 'system',
        isSystem: true,
        status: OrganizationStatus.verified,
        country: 'PK',
      },
      create: {
        id: SYSTEM_ORGANIZATION_ID,
        name: 'HealthDastaan Patient Self-Reported',
        typeCode: 'system',
        isSystem: true,
        status: OrganizationStatus.verified,
        country: 'PK',
      },
    });

    const passwordHash = await bcrypt.hash(password, 10);

    // 1. Seed Patient A & Patient B under system/admin RLS context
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
                givenName: 'Ayesha',
                familyName: 'Khan',
                gender: Gender.female,
                dob: new Date('1996-04-12'),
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
                familyName: 'Ahmed',
                gender: Gender.male,
                dob: new Date('1992-09-20'),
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

    // 3. Login Patient A to acquire valid JWT
    const loginResA = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ identifier: patientEmailA, password })
      .expect(200);
    tokenA = loginResA.body.accessToken;

    // 4. Login Patient B to acquire valid JWT
    const loginResB = await request(app.getHttpServer())
      .post('/v1/auth/login')
      .send({ identifier: patientEmailB, password })
      .expect(200);
    tokenB = loginResB.body.accessToken;
  });

  afterAll(async () => {
    try {
      const patientIds = [patientAId, patientBId].filter(Boolean);
      const userIds = [userAId, userBId].filter(Boolean);

      if (patientAId && userAId) {
        await prisma.withContext({ patientId: patientAId, userId: userAId }, async (tx) => {
          await tx.documentReference.deleteMany({ where: { patientId: patientAId } });
          await tx.observation.deleteMany({ where: { patientId: patientAId } });
          await tx.condition.deleteMany({ where: { patientId: patientAId } });
          await tx.medicationRequest.deleteMany({ where: { patientId: patientAId } });
          await tx.medicationStatement.deleteMany({ where: { patientId: patientAId } });
          await tx.allergyIntolerance.deleteMany({ where: { patientId: patientAId } });
          await tx.encounter.deleteMany({ where: { patientId: patientAId } });
        });
      }
      if (patientBId && userBId) {
        await prisma.withContext({ patientId: patientBId, userId: userBId }, async (tx) => {
          await tx.documentReference.deleteMany({ where: { patientId: patientBId } });
          await tx.observation.deleteMany({ where: { patientId: patientBId } });
          await tx.condition.deleteMany({ where: { patientId: patientBId } });
          await tx.medicationRequest.deleteMany({ where: { patientId: patientBId } });
          await tx.medicationStatement.deleteMany({ where: { patientId: patientBId } });
          await tx.allergyIntolerance.deleteMany({ where: { patientId: patientBId } });
          await tx.encounter.deleteMany({ where: { patientId: patientBId } });
        });
      }
      if (patientIds.length > 0) {
        await prisma.withContext({ isAdmin: true, systemContext: true }, async (tx) => {
          await tx.patientIdentifier.deleteMany({ where: { patientId: { in: patientIds } } });
          await tx.patient.deleteMany({ where: { id: { in: patientIds } } });
        });
      }

      if (timelineClinicId) {
        await prisma.organization.delete({ where: { id: timelineClinicId } });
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
  // 1. PATIENT PROFILE & IDENTIFIERS
  // ============================================================================
  describe('Patient Profile & Identifiers', () => {
    it('GET /v1/phr/me -> should return own patient profile with identifiers', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/phr/me')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(patientAId);
      expect(res.body.data.givenName).toBe('Ayesha');
      expect(res.body.data.familyName).toBe('Khan');
      expect(res.body.requestId).toBeDefined();
    });

    it('PATCH /v1/phr/me -> should update demographics', async () => {
      const res = await request(app.getHttpServer())
        .patch('/v1/phr/me')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          bloodType: 'O+',
          familyName: 'Khan-Siddiqui',
        })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.bloodType).toBe('O+');
      expect(res.body.data.familyName).toBe('Khan-Siddiqui');
    });

    it('POST /v1/phr/me/identifiers -> should register a patient identifier with hashing', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/phr/me/identifiers')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          idType: IdentifierType.cnic_hash,
          system: 'https://nadra.gov.pk/cnic',
          value: '42201-1234567-1',
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.idType).toBe(IdentifierType.cnic);
      // The API returns only a masked CNIC and never exposes the lookup hash
      expect(res.body.data.value).toBe('*****-*******-1');
      expect(res.body.data.maskedValue).toBe('*****-*******-1');
      expect(res.body.data.lookupHash).toBeUndefined();
      expect(JSON.stringify(res.body)).not.toContain('4220112345671');

      // At rest the CNIC is AES-256-GCM encrypted and HMAC-indexed in lookupHash
      const stored = await prisma.withContext({ isAdmin: true, systemContext: true }, (tx) =>
        tx.patientIdentifier.findUnique({ where: { id: res.body.data.id } }),
      );
      expect(stored?.value).toMatch(/^v1:[a-f0-9]+:[a-f0-9]+:[a-f0-9]+$/);
      expect(stored?.lookupHash).toMatch(/^[a-f0-9]{64}$/);
    });

    it('GET /v1/phr/me/identifiers -> should list registered identifiers', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/phr/me/identifiers')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);
    });
  });

  // ============================================================================
  // 2. ENCOUNTERS
  // ============================================================================
  describe('Encounters', () => {
    it('POST /v1/phr/encounters -> should reject patient creating encounter with 403 Forbidden', async () => {
      await request(app.getHttpServer())
        .post('/v1/phr/encounters')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          encounterClass: EncounterClass.ambulatory,
          status: EncounterStatus.in_progress,
          periodStart: '2026-03-10T09:00:00Z',
        })
        .expect(403);
    });

    it('GET /v1/phr/encounters -> should list encounters with pagination metadata', async () => {
      const seededEncounter = await prisma.withContext(
        { patientId: patientAId, userId: userAId },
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
      createdEncounterId = seededEncounter.id;

      const res = await request(app.getHttpServer())
        .get('/v1/phr/encounters?page=1&limit=10')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.some((e: any) => e.id === createdEncounterId)).toBe(true);
      expect(res.body.meta).toEqual(
        expect.objectContaining({
          page: 1,
          limit: 10,
          total: expect.any(Number),
          totalPages: expect.any(Number),
        }),
      );
    });

    it('GET /v1/phr/encounters/:id -> should get single encounter', async () => {
      const res = await request(app.getHttpServer())
        .get(`/v1/phr/encounters/${createdEncounterId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(createdEncounterId);
    });

    it('PATCH /v1/phr/encounters/:id -> should reject patient updating encounter with 403 Forbidden', async () => {
      await request(app.getHttpServer())
        .patch(`/v1/phr/encounters/${createdEncounterId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          status: EncounterStatus.finished,
          periodEnd: '2026-03-10T10:00:00Z',
        })
        .expect(403);
    });
  });

  // ============================================================================
  // 3. OBSERVATIONS (Vitals & Labs)
  // ============================================================================
  describe('Observations', () => {
    it('POST /v1/phr/observations -> should reject observation missing value and components', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/phr/observations')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          code: '8867-4',
          codeDisplay: 'Heart rate',
          category: 'vital_signs',
        })
        .expect(400);

      expect(res.body.statusCode).toBe(400);
      expect(res.body.message).toContain('valueNumeric, valueString, or components');
    });

    it('POST /v1/phr/observations -> should create observation with numeric value', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/phr/observations')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          code: '8867-4',
          codeDisplay: 'Heart rate',
          category: 'vital_signs',
          valueNumeric: 74,
          unit: 'bpm',
          encounterId: createdEncounterId,
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.patientId).toBe(patientAId);
      expect(res.body.data.valueNumeric).toBe('74');
      expect(res.body.data.unit).toBe('/min');

      createdObservationId = res.body.data.id;
    });

    it('GET /v1/phr/observations -> should list observations filtered by category', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/phr/observations?category=vital_signs')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.some((o: any) => o.id === createdObservationId)).toBe(true);
    });

    it('GET /v1/phr/observations/:id -> should get single observation', async () => {
      const res = await request(app.getHttpServer())
        .get(`/v1/phr/observations/${createdObservationId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(createdObservationId);
      expect(res.body.data.isActive).toBe(true);
    });

    it('PATCH /v1/phr/observations/:id -> should soft delete observation (isActive=false)', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/v1/phr/observations/${createdObservationId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ isActive: false })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.isActive).toBe(false);
    });
  });

  // ============================================================================
  // 4. CONDITIONS
  // ============================================================================
  describe('Conditions', () => {
    it('POST /v1/phr/conditions -> should create condition', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/phr/conditions')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          code: '73211009',
          codeDisplay: 'Diabetes mellitus',
          clinicalStatus: ConditionClinicalStatus.active,
          onsetDate: '2023-01-15',
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.patientId).toBe(patientAId);
      expect(res.body.data.clinicalStatus).toBe(ConditionClinicalStatus.active);

      createdConditionId = res.body.data.id;
    });

    it('GET /v1/phr/conditions -> should list conditions', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/phr/conditions')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.some((c: any) => c.id === createdConditionId)).toBe(true);
    });

    it('PATCH /v1/phr/conditions/:id -> should update clinical status to remission', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/v1/phr/conditions/${createdConditionId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ clinicalStatus: ConditionClinicalStatus.remission })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.clinicalStatus).toBe(ConditionClinicalStatus.remission);
    });
  });

  // ============================================================================
  // 5. MEDICATION REQUESTS
  // ============================================================================
  describe('Medication Requests', () => {
    it('POST /v1/phr/medication-requests -> should reject patient creating prescription with 403 Forbidden', async () => {
      await request(app.getHttpServer())
        .post('/v1/phr/medication-requests')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          code: '316049',
          codeDisplay: 'Metformin 500mg Oral Tablet',
          dosageText: 'Take 1 tablet twice daily with meals',
          status: MedicationRequestStatus.active,
          authoredOn: '2026-03-01T00:00:00Z',
        })
        .expect(403);
    });

    it('GET /v1/phr/medication-requests -> should list medication requests for patient', async () => {
      const seededMedReq = await prisma.withContext(
        { patientId: patientAId, userId: userAId },
        (tx) =>
          tx.medicationRequest.create({
            data: {
              patientId: patientAId,
              organizationId: SYSTEM_ORGANIZATION_ID,
              code: '316049',
              codeDisplay: 'Metformin 500mg Oral Tablet',
              dosageText: 'Take 1 tablet twice daily with meals',
              status: MedicationRequestStatus.active,
              authoredOn: new Date('2026-03-01T00:00:00Z'),
            },
          }),
      );
      createdMedRequestId = seededMedReq.id;

      const res = await request(app.getHttpServer())
        .get('/v1/phr/medication-requests')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.some((m: any) => m.id === createdMedRequestId)).toBe(true);
    });

    it('PATCH /v1/phr/medication-requests/:id -> should reject patient updating prescription with 403 Forbidden', async () => {
      await request(app.getHttpServer())
        .patch(`/v1/phr/medication-requests/${createdMedRequestId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ status: MedicationRequestStatus.completed })
        .expect(403);
    });
  });

  // ============================================================================
  // 6. MEDICATION STATEMENTS
  // ============================================================================
  describe('Medication Statements (Patient-Reported)', () => {
    it('POST /v1/phr/medication-statements -> should record patient-reported medication', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/phr/medication-statements')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          code: 'panadol',
          codeDisplay: 'Paracetamol 500mg',
          dosageText: '1 tablet as needed for headache',
          status: MedicationStatementStatus.active,
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.patientId).toBe(patientAId);
      expect(res.body.data.codeDisplay).toBe('Paracetamol 500mg');

      createdMedStatementId = res.body.data.id;
    });

    it('GET /v1/phr/medication-statements -> should list patient-reported medications', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/phr/medication-statements')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.some((m: any) => m.id === createdMedStatementId)).toBe(true);
    });
  });

  // ============================================================================
  // 7. ALLERGY INTOLERANCES
  // ============================================================================
  describe('Allergy Intolerances', () => {
    it('POST /v1/phr/allergies -> should record allergy intolerance', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/phr/allergies')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          substanceCode: '91936005',
          substanceDisplay: 'Penicillin allergy',
          clinicalStatus: AllergyClinicalStatus.active,
          severity: AllergySeverity.severe,
          reaction: 'Skin rash and facial swelling',
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.patientId).toBe(patientAId);
      expect(res.body.data.severity).toBe(AllergySeverity.severe);

      createdAllergyId = res.body.data.id;
    });

    it('GET /v1/phr/allergies -> should list patient allergies', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/phr/allergies')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.some((a: any) => a.id === createdAllergyId)).toBe(true);
    });

    it('PATCH /v1/phr/allergies/:id -> should update allergy status', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/v1/phr/allergies/${createdAllergyId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ clinicalStatus: AllergyClinicalStatus.resolved })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.clinicalStatus).toBe(AllergyClinicalStatus.resolved);
    });
  });

  // ============================================================================
  // 8. DOCUMENT REFERENCES & UPLOAD SECURITY
  // ============================================================================
  describe('Document References & Upload Validation', () => {
    it('POST /v1/phr/documents -> should reject SVG files due to stored XSS risk', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/phr/documents')
        .set('Authorization', `Bearer ${tokenA}`)
        .field('docType', DocumentType.lab_report)
        .attach(
          'file',
          Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
          'attack.svg',
        )
        .expect(400);

      expect(res.body.statusCode).toBe(400);
      expect(res.body.message).toContain('SVG files are strictly prohibited');
    });

    it('POST /v1/phr/documents -> should successfully upload valid PDF with magic bytes', async () => {
      const pdfBuffer = Buffer.concat([
        Buffer.from('%PDF-1.5\n'),
        Buffer.from('Clinical Lab Report PDF Content - Hematology Panel'),
      ]);

      const res = await request(app.getHttpServer())
        .post('/v1/phr/documents')
        .set('Authorization', `Bearer ${tokenA}`)
        .field('docType', DocumentType.lab_report)
        .field('description', 'Complete Blood Count (CBC) Report')
        .attach('file', pdfBuffer, 'cbc_report.pdf')
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.patientId).toBe(patientAId);
      expect(res.body.data.docType).toBe(DocumentType.lab_report);
      expect(res.body.data.status).toBe(DocumentStatus.current);
      expect(res.body.data.checksumSha256).toBeDefined();
      expect(res.body.data.fileKey).toBeUndefined();
      expect(res.body.data.downloadUrl).toBe(`/v1/phr/documents/${res.body.data.id}/download`);

      createdDocumentId = res.body.data.id;
    });

    it('GET /v1/phr/documents -> should list document references', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/phr/documents')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      const listedDoc = res.body.data.find((d: any) => d.id === createdDocumentId);
      expect(listedDoc).toBeDefined();
      expect(listedDoc.fileKey).toBeUndefined();
      expect(listedDoc.downloadUrl).toBe(`/v1/phr/documents/${createdDocumentId}/download`);
    });

    it('GET /v1/phr/documents/:id/download & /me/documents/:id/download -> should stream authorized PDF and enforce isolation/storage errors', async () => {
      const phrService = app.get(PhrService);
      const originalS3Client = (phrService as any).s3Client;
      // Storage is stubbed at the signed-URL stream helper so the test never reaches a real bucket
      const streamSpy = jest.spyOn(privateObjectStream, 'streamPrivateObject');
      const pdfContent = Buffer.concat([
        Buffer.from('%PDF-1.5\n'),
        Buffer.from('Clinical Lab Report PDF Content - Hematology Panel'),
      ]);

      try {
        // When storage is unconfigured, download must return 503
        (phrService as any).s3Client = null;
        await request(app.getHttpServer())
          .get(`/v1/phr/documents/${createdDocumentId}/download`)
          .set('Authorization', `Bearer ${tokenA}`)
          .expect(503);

        // With a configured storage client, the authorized download streams the binary safely
        (phrService as any).s3Client = originalS3Client || {};
        streamSpy.mockImplementation(async () => Readable.from(pdfContent));

        const downloadRes = await request(app.getHttpServer())
          .get(`/v1/phr/documents/${createdDocumentId}/download`)
          .set('Authorization', `Bearer ${tokenA}`)
          .expect(200);
        expect(downloadRes.headers['content-type']).toContain('application/pdf');
        expect(downloadRes.headers['cache-control']).toBe('private, no-store');
        expect(downloadRes.headers['x-content-type-options']).toBe('nosniff');
        expect(downloadRes.body.toString('utf8')).toContain('Clinical Lab Report PDF Content');

        const meAliasRes = await request(app.getHttpServer())
          .get(`/v1/phr/me/documents/${createdDocumentId}/download?disposition=attachment`)
          .set('Authorization', `Bearer ${tokenA}`)
          .expect(200);
        expect(meAliasRes.headers['content-disposition']).toContain('attachment;');

        // Missing storage object -> 404
        streamSpy.mockRejectedValueOnce(new NotFoundException('Document binary is missing in storage'));
        await request(app.getHttpServer())
          .get(`/v1/phr/documents/${createdDocumentId}/download`)
          .set('Authorization', `Bearer ${tokenA}`)
          .expect(404);

        // Cross-patient download must be denied/hidden
        const crossRes = await request(app.getHttpServer())
          .get(`/v1/phr/documents/${createdDocumentId}/download`)
          .set('Authorization', `Bearer ${tokenB}`);
        expect([403, 404]).toContain(crossRes.status);
      } finally {
        streamSpy.mockRestore();
        (phrService as any).s3Client = originalS3Client;
      }
    });

    it('PATCH /v1/phr/documents/:id -> should update status to superseded', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/v1/phr/documents/${createdDocumentId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ status: DocumentStatus.superseded })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.status).toBe(DocumentStatus.superseded);
    });
  });

  // ============================================================================
  // 9. CROSS-TENANT / RLS ISOLATION & ZERO CLIENT TRUST
  // ============================================================================
  describe('Book of Life timeline', () => {
    it('lists enabled patient records in clinical order with stable pagination and source attribution', async () => {
      const timestamp = new Date('2026-12-01T12:00:00.000Z');
      const { observation, document } = await prisma.withContext(
        { userId: userAId, patientId: patientAId, isAdmin: true },
        async (tx) => {
          const clinic = await tx.organization.create({
            data: { name: 'Timeline verification clinic', status: OrganizationStatus.verified, typeCode: 'clinic' },
          });
          timelineClinicId = clinic.id;
          const observation = await tx.observation.create({
            data: { patientId: patientAId, organizationId: clinic.id, code: '8310-5', codeDisplay: 'Temperature',
              category: 'vital_signs', effectiveTime: timestamp, valueNumeric: 37.2, unit: 'Cel' },
          });
          const document = await tx.documentReference.create({
            data: { patientId: patientAId, organizationId: SYSTEM_ORGANIZATION_ID,
              docType: DocumentType.lab_report, uploadedAt: timestamp, uploadedByUserId: userAId,
              fileKey: 'timeline-fixture.pdf', fileName: 'Timeline fixture', contentType: 'application/pdf', sizeBytes: 12 },
          });
          return { observation, document };
        },
      );
      const timeline = await request(app.getHttpServer())
        .get('/v1/phr/me/timeline')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      const records = timeline.body.data as TimelineItemDto[];
      expect(records).toEqual(expect.arrayContaining([
        expect.objectContaining({ recordId: createdEncounterId, recordType: 'encounter' }),
        expect.objectContaining({ recordId: observation.id, recordType: 'observation', isSelfReported: false, sourceLabel: 'Timeline verification clinic' }),
        expect.objectContaining({ recordId: createdConditionId, recordType: 'condition' }),
        expect.objectContaining({ recordId: createdMedRequestId, recordType: 'medication_request' }),
        expect.objectContaining({ recordId: createdMedStatementId, recordType: 'medication_statement', isSelfReported: true }),
        expect.objectContaining({ recordId: createdAllergyId, recordType: 'allergy' }),
        expect.objectContaining({ recordId: document.id, recordType: 'document', isSelfReported: true }),
      ]));
      expect(records.find((item) => item.recordId === document.id)).not.toHaveProperty('fileKey');
      expect(records.map((item) => item.recordId)).not.toContain(createdDocumentId);
      expect(records.map((item) => item.recordId)).not.toContain(createdObservationId);
      const atSameTime = records.filter((record) => record.timestamp === timestamp.toISOString());
      expect(atSameTime.map((item) => item.recordId)).toEqual([observation.id, document.id].sort());
      const dateFiltered = await request(app.getHttpServer())
        .get('/v1/phr/me/timeline')
        .query({ from: timestamp.toISOString(), to: timestamp.toISOString() })
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);
      expect(dateFiltered.body.data).toEqual(atSameTime);
      const dates = records.map((record) => Date.parse(record.timestamp));
      expect(dates).toEqual([...dates].sort((a, b) => b - a));

      const page = await request(app.getHttpServer())
        .get('/v1/phr/me/timeline?limit=1&page=2')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);
      expect(page.body.data).toEqual(records.slice(1, 2));
      expect(page.body.meta).toMatchObject({ page: 2, limit: 1, total: records.length });
    });

    it('scopes timeline to the authenticated patient and validates filters', async () => {
      const filtered = await request(app.getHttpServer())
        .get('/v1/phr/me/timeline?types=medication_request,medication_statement')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);
      const medications = filtered.body.data as TimelineItemDto[];
      expect(medications.map((item) => item.recordId)).toEqual(
        expect.arrayContaining([createdMedStatementId, createdMedRequestId]),
      );
      expect(medications.every((item) => item.recordType.startsWith('medication_'))).toBe(true);

      const empty = await request(app.getHttpServer())
        .get('/v1/phr/me/timeline')
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(200);
      expect(empty.body.data).toEqual([]);

      await request(app.getHttpServer())
        .get(`/v1/phr/me/timeline?patientId=${patientAId}`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(400);
      await request(app.getHttpServer())
        .get('/v1/phr/me/timeline?from=2026-12-07T01:00:00Z&to=2026-12-07T00:00:00Z')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(400);
      await request(app.getHttpServer()).get('/v1/phr/me/timeline').expect(401);
    });
  });

  describe('Security & Multi-Tenant Data Isolation (RLS)', () => {
    it('Patient B should NOT be able to view Patient A encounter', async () => {
      const res = await request(app.getHttpServer())
        .get(`/v1/phr/encounters/${createdEncounterId}`)
        .set('Authorization', `Bearer ${tokenB}`);

      // Should return 403 Forbidden (zero-trust clinical access control) or 404 Not Found
      expect([403, 404]).toContain(res.status);
    });

    it('Patient B should NOT see Patient A encounter in list', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/phr/encounters')
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(200);

      expect(res.body.data.some((e: any) => e.id === createdEncounterId)).toBe(false);
    });

    it('Patient B should NOT be able to view Patient A condition', async () => {
      const res = await request(app.getHttpServer())
        .get(`/v1/phr/conditions/${createdConditionId}`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect([403, 404]).toContain(res.status);
    });

    it('Patient B should NOT be able to view Patient A document reference', async () => {
      const res = await request(app.getHttpServer())
        .get(`/v1/phr/documents/${createdDocumentId}`)
        .set('Authorization', `Bearer ${tokenB}`);

      expect([403, 404]).toContain(res.status);
    });

    it('Unauthenticated requests should be rejected with 401 Unauthorized', async () => {
      await request(app.getHttpServer()).get('/v1/phr/me').expect(401);

      await request(app.getHttpServer()).get('/v1/phr/observations').expect(401);
    });

    it('FR-022 Medication Dose Logs: patient logs doses and retrieves 7-day / 30-day adherence; blocks other patient', async () => {
      const stmtRes = await request(app.getHttpServer())
        .post('/v1/phr/medication-statements')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          code: '197517',
          codeDisplay: 'Metformin 500 MG Oral Tablet',
          dosageText: '500mg twice daily',
          status: 'active',
        })
        .expect(201);
      const stmtId = stmtRes.body.data.id;

      const twoDaysAgo = new Date(Date.now() - 2 * 86400_000).toISOString();
      const tenDaysAgo = new Date(Date.now() - 10 * 86400_000).toISOString();

      await request(app.getHttpServer())
        .post(`/v1/phr/me/medication-statements/${stmtId}/doses`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ status: 'taken', scheduledAt: twoDaysAgo })
        .expect(201);

      await request(app.getHttpServer())
        .post(`/v1/phr/me/medication-statements/${stmtId}/doses`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ status: 'missed', scheduledAt: tenDaysAgo })
        .expect(201);

      const listRes = await request(app.getHttpServer())
        .get(`/v1/phr/me/medication-statements/${stmtId}/doses`)
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(listRes.body.data.items).toHaveLength(2);
      expect(listRes.body.data.adherence.last7Days.taken).toBe(1);
      expect(listRes.body.data.adherence.last7Days.adherenceRate).toBe(100);
      expect(listRes.body.data.adherence.last30Days.total).toBe(2);
      expect(listRes.body.data.adherence.last30Days.adherenceRate).toBe(50);

      // Negative: Patient B cannot log or read Patient A doses
      await request(app.getHttpServer())
        .post(`/v1/phr/me/medication-statements/${stmtId}/doses`)
        .set('Authorization', `Bearer ${tokenB}`)
        .send({ status: 'taken', scheduledAt: twoDaysAgo })
        .expect(404);

      await request(app.getHttpServer())
        .get(`/v1/phr/me/medication-statements/${stmtId}/doses`)
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(404);
    });
  });

  describe('Vitals logging, validation, editing, and latest endpoint', () => {
    it('logs all seven vital types, returns latest per type, and enforces edit/time rules', async () => {
      const bpCreate = await request(app.getHttpServer())
        .post('/v1/phr/observations')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          category: 'vital_signs',
          code: '85354-9',
          codeSystem: 'http://loinc.org',
          unitCode: 'mm[Hg]',
          codeDisplay: 'Blood pressure',
          unit: 'mmHg',
          components: [
            { code: '8480-6', value: 122, unit: 'mmHg', unitCode: 'mm[Hg]' },
            { code: '8462-4', valueNumeric: 82, unit: 'mmHg', unitCode: 'mm[Hg]' },
          ],
        })
        .expect(201);

      const bpId = bpCreate.body.data.id as string;
      expect(bpCreate.body.data.components).toHaveLength(2);

      for (const sample of [
        { category: 'vital_signs', code: '8867-4', valueNumeric: 72, unit: 'bpm', unitCode: '/min' },
        { category: 'laboratory', code: '2339-0', valueNumeric: 95, unit: 'mg/dL', unitCode: 'mg/dL' },
        { category: 'vital_signs', code: '8310-5', valueNumeric: 37.0, unit: '°C', unitCode: 'Cel' },
        { category: 'vital_signs', code: '59408-5', valueNumeric: 98, unit: '%', unitCode: '%' },
        { category: 'vital_signs', code: '29463-7', valueNumeric: 70, unit: 'kg', unitCode: 'kg' },
        { category: 'vital_signs', code: '8302-2', valueNumeric: 170, unit: 'cm', unitCode: 'cm' },
      ]) {
        await request(app.getHttpServer())
          .post('/v1/phr/observations')
          .set('Authorization', `Bearer ${tokenA}`)
          .send({ ...sample, codeSystem: 'http://loinc.org' })
          .expect(201);
      }

      const latestRes = await request(app.getHttpServer())
        .get('/v1/phr/observations/latest')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);
      expect(Object.keys(latestRes.body.data.byCode)).toEqual(
        expect.arrayContaining(['85354-9', '8867-4', '2339-0', '8310-5', '59408-5', '29463-7', '8302-2']),
      );

      // Edit BP inside edit window succeeds
      await request(app.getHttpServer())
        .patch(`/v1/phr/observations/${bpId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          components: [
            { code: '8480-6', valueNumeric: 118, unit: 'mmHg', unitCode: 'mm[Hg]' },
            { code: '8462-4', valueNumeric: 76, unit: 'mmHg', unitCode: 'mm[Hg]' },
          ],
        })
        .expect(200);

      // Rejects systolic <= diastolic and future effectiveTime
      await request(app.getHttpServer())
        .patch(`/v1/phr/observations/${bpId}`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          components: [
            { code: '8480-6', valueNumeric: 70, unit: 'mmHg', unitCode: 'mm[Hg]' },
            { code: '8462-4', valueNumeric: 90, unit: 'mmHg', unitCode: 'mm[Hg]' },
          ],
        })
        .expect(400);

      await request(app.getHttpServer())
        .post('/v1/phr/observations')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          category: 'vital_signs',
          code: '8867-4',
          valueNumeric: 72,
          unit: 'bpm',
          unitCode: '/min',
          effectiveTime: new Date(Date.now() + 3600_000).toISOString(),
        })
        .expect(400);
    });
  });
});
