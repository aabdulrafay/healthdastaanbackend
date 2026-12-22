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
  AdminRole,
  IdentityReviewStatus,
  Gender,
  OrganizationStatus,
} from '@prisma/client';
import { loginAdminWithMfa } from './helpers/mfa.helper';

jest.setTimeout(120000);

describe('Identity Module — M3 (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const testRunId = Date.now().toString().slice(-6);
  const superAdminEmail = `identity_sa_${testRunId}@test.com`;
  const verificationAdminEmail = `identity_va_${testRunId}@test.com`;
  const regularUserEmail = `identity_user_${testRunId}@test.com`;
  const password = 'SecurePass123!';

  let superAdminUserId: string;
  let superAdminToken: string;
  let verificationAdminToken: string;
  let regularUserToken: string;

  // Test patient IDs created during setup
  let patientAlpha: string;
  let patientBeta: string;
  let openTaskId: string;

  // =========================================================================
  // Setup / Teardown
  // =========================================================================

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

    // Ensure System Organization exists
    await prisma.organization.upsert({
      where: { id: SYSTEM_ORGANIZATION_ID },
      update: {
        name: 'HealthDastaan Platform System Organization',
        typeCode: 'system',
        isSystem: true,
        status: OrganizationStatus.verified,
        country: 'PK',
      },
      create: {
        id: SYSTEM_ORGANIZATION_ID,
        name: 'HealthDastaan Platform System Organization',
        typeCode: 'system',
        isSystem: true,
        status: OrganizationStatus.verified,
        country: 'PK',
      },
    });

    const passwordHash = await bcrypt.hash(password, 10);

    // ---- Create Super Admin ----
    const superAdminUser = await prisma.user.create({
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
              AdminRole.verification_admin,
              AdminRole.support_admin,
              AdminRole.compliance_admin,
              AdminRole.api_control_admin,
            ],
            department: 'Identity QA',
          },
        },
      },
    });
    superAdminUserId = superAdminUser.id;

    // ---- Create Verification Admin ----
    await prisma.user.create({
      data: {
        email: verificationAdminEmail,
        passwordHash,
        role: UserRole.admin,
        status: UserStatus.active,
        nationalityCode: 'PK',
        adminProfile: {
          create: {
            isSuperAdmin: false,
            roles: [AdminRole.verification_admin],
            department: 'Identity QA',
          },
        },
      },
    });

    // ---- Create regular patient user ----
    await prisma.user.create({
      data: {
        email: regularUserEmail,
        passwordHash,
        role: UserRole.patient,
        status: UserStatus.active,
        nationalityCode: 'PK',
      },
    });

    // ---- Create two test Patient records with a matching CNIC hash ----
    const sharedCnicHash = `cnic_hash_e2e_${testRunId}`;

    const { pA, pB } = await prisma.withContext(
      { isAdmin: true, systemContext: true, identityCorrection: true },
      async (tx) => {
        const createdA = await tx.patient.create({
          data: {
            givenName: 'TestAlpha',
            familyName: 'PatientE2E',
            gender: Gender.male,
            dob: new Date('1990-03-20'),
            identifiers: {
              create: [{ idType: 'cnic_hash', system: 'PK-CNIC', value: sharedCnicHash }],
            },
          },
        });

        const createdB = await tx.patient.create({
          data: {
            givenName: 'TestBeta',
            familyName: 'PatientE2E',
            gender: Gender.male,
            dob: new Date('1990-03-20'),
            identifiers: {
              create: [{ idType: 'cnic_hash', system: 'PK-CNIC', value: sharedCnicHash }],
            },
          },
        });
        return { pA: createdA, pB: createdB };
      },
    );
    patientAlpha = pA.id;
    patientBeta = pB.id;

    // ---- Login all users ----
    const saLogin = await loginAdminWithMfa(app, superAdminEmail, password, { prisma });
    superAdminToken = saLogin.accessToken;

    const vaLogin = await loginAdminWithMfa(app, verificationAdminEmail, password, { prisma });
    verificationAdminToken = vaLogin.accessToken;

    const ruLogin = await request(app.getHttpServer()).post('/v1/auth/login').send({
      identifier: regularUserEmail,
      password,
    });
    regularUserToken = ruLogin.body.accessToken;
  });

  afterAll(async () => {
    try {
      await prisma.identityReviewTask.deleteMany({
        where: {
          OR: [
            { patientId: patientAlpha },
            { patientId: patientBeta },
            { candidatePatientId: patientAlpha },
            { candidatePatientId: patientBeta },
          ],
        },
      });
      await prisma.withContext(
        { isAdmin: true, systemContext: true, identityCorrection: true },
        async (tx) => {
          await tx.patientIdentifier.deleteMany({
            where: { patientId: { in: [patientAlpha, patientBeta] } },
          });
          await tx.patient.deleteMany({
            where: { id: { in: [patientAlpha, patientBeta] } },
          });
        },
      );
      await prisma.refreshToken.deleteMany({ where: { userId: superAdminUserId } });
      await prisma.adminProfile.deleteMany({ where: { userId: superAdminUserId } });
      try {
        await prisma.user.delete({ where: { id: superAdminUserId } });
      } catch {
        // User is referenced in immutable append-only patient_merge_history
      }

      const va = await prisma.user.findFirst({ where: { email: verificationAdminEmail } });
      const ru = await prisma.user.findFirst({ where: { email: regularUserEmail } });
      if (va) {
        await prisma.refreshToken.deleteMany({ where: { userId: va.id } });
        await prisma.adminProfile.deleteMany({ where: { userId: va.id } });
        await prisma.user.delete({ where: { id: va.id } });
      }
      if (ru) {
        await prisma.refreshToken.deleteMany({ where: { userId: ru.id } });
        await prisma.user.delete({ where: { id: ru.id } });
      }
    } catch (err) {
      console.warn('afterAll cleanup error:', err);
    }
    await app.close();
  });

  // =========================================================================
  // 1. Access Control
  // =========================================================================

  describe('Authorization Guards', () => {
    it('should reject unauthenticated requests to list review tasks (401)', async () => {
      const res = await request(app.getHttpServer()).get('/v1/identity/review-tasks');
      expect(res.status).toBe(401);
    });

    it('should reject regular patient user from listing review tasks (403)', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/identity/review-tasks')
        .set('Authorization', `Bearer ${regularUserToken}`);
      expect(res.status).toBe(403);
    });

    it('should reject regular patient user from triggering detect-duplicates (403)', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/identity/detect-duplicates')
        .set('Authorization', `Bearer ${regularUserToken}`)
        .send({});
      expect(res.status).toBe(403);
    });

    it('should reject regular patient user from manual merge (403)', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/identity/merge')
        .set('Authorization', `Bearer ${regularUserToken}`)
        .send({
          targetPatientId: patientAlpha,
          sourcePatientId: patientBeta,
          reason: 'Unauthorized attempt',
        });
      expect(res.status).toBe(403);
    });

    it('should reject verification_admin from triggering detect-duplicates (403 — super_admin only)', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/identity/detect-duplicates')
        .set('Authorization', `Bearer ${verificationAdminToken}`)
        .send({});
      expect(res.status).toBe(403);
    });

    it('should reject regular patient user from moving clinical records (403)', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/identity/move-record')
        .set('Authorization', `Bearer ${regularUserToken}`)
        .send({
          sourcePatientId: patientAlpha,
          targetPatientId: patientBeta,
          resourceType: 'encounter',
          recordId: '00000000-0000-4000-8000-000000000001',
          reason: 'Unauthorized move',
        });
      expect(res.status).toBe(403);
    });
  });

  // =========================================================================
  // 2. Detect Duplicates
  // =========================================================================

  describe('POST /v1/identity/detect-duplicates', () => {
    it('should run detection and create review tasks for matching pair', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/identity/detect-duplicates')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({});

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(typeof res.body.data.tasksCreated).toBe('number');
      expect(res.body.data.tasksCreated).toBeGreaterThanOrEqual(1);
    });

    it('should skip existing open tasks when re-run', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/identity/detect-duplicates')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({});

      expect(res.status).toBe(200);
      expect(res.body.data.tasksSkipped).toBeGreaterThanOrEqual(1);
    });

    it('should reject invalid patientId UUID in body (400)', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/identity/detect-duplicates')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ patientId: 'not-a-uuid' });

      expect(res.status).toBe(400);
    });
  });

  // =========================================================================
  // 3. List Review Tasks
  // =========================================================================

  describe('GET /v1/identity/review-tasks', () => {
    it('should return paginated list of review tasks (super_admin)', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/identity/review-tasks')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .query({ status: 'open', limit: 10 });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(typeof res.body.meta?.total).toBe('number');

      if (res.body.data.length > 0) {
        openTaskId = res.body.data[0].id;
      }
    });

    it('should return tasks filtered by status=open (verification_admin)', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/identity/review-tasks')
        .set('Authorization', `Bearer ${verificationAdminToken}`)
        .query({ status: 'open' });

      expect(res.status).toBe(200);
      if (res.body.data.length > 0) {
        expect(res.body.data[0].status).toBe('open');
      }
    });
  });

  // =========================================================================
  // 4. Get Single Review Task
  // =========================================================================

  describe('GET /v1/identity/review-tasks/:id', () => {
    it('should return task detail with patient profiles', async () => {
      if (!openTaskId) return;
      const res = await request(app.getHttpServer())
        .get(`/v1/identity/review-tasks/${openTaskId}`)
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(openTaskId);
      expect(res.body.data.patient).toBeDefined();
      expect(res.body.data.candidatePatient).toBeDefined();
    });

    it('should return 404 for non-existent task', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/identity/review-tasks/00000000-0000-4000-8000-000000000099')
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(404);
    });

    it('should return 400 for invalid UUID param', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/identity/review-tasks/not-a-uuid')
        .set('Authorization', `Bearer ${superAdminToken}`);

      expect(res.status).toBe(400);
    });
  });

  // =========================================================================
  // 5. Resolve Review Task — confirmed_different
  // =========================================================================

  describe('POST /v1/identity/review-tasks/:id/resolve — confirmed_different', () => {
    let differentTaskId: string;

    beforeAll(async () => {
      const task = await prisma.identityReviewTask.create({
        data: {
          patientId: patientAlpha,
          candidatePatientId: patientBeta,
          matchScore: 25,
          matchReason: 'Test: demographic match only',
          status: IdentityReviewStatus.open,
        },
      });
      differentTaskId = task.id;
    });

    it('should resolve task as confirmed_different without merge', async () => {
      const res = await request(app.getHttpServer())
        .post(`/v1/identity/review-tasks/${differentTaskId}/resolve`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ resolution: 'confirmed_different', reason: 'Staff confirmed different patients' });

      expect(res.status).toBe(200);
      expect(res.body.data.message).toContain('confirmed_different');
    });

    it('should return 400 when attempting to resolve an already-resolved task', async () => {
      const res = await request(app.getHttpServer())
        .post(`/v1/identity/review-tasks/${differentTaskId}/resolve`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ resolution: 'dismissed' });

      expect(res.status).toBe(400);
    });

    it('should reject invalid resolution value (400)', async () => {
      const res = await request(app.getHttpServer())
        .post(`/v1/identity/review-tasks/${differentTaskId}/resolve`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ resolution: 'invalid_value' });

      expect(res.status).toBe(400);
    });
  });

  // =========================================================================
  // 6. Manual Merge & Undo
  // =========================================================================

  describe('POST /v1/identity/merge & Undo', () => {
    let mergePatientA: string;
    let mergePatientB: string;
    let mergeHistoryId: string;

    let mergeContactId: string;

    beforeAll(async () => {
      const { pA, pB, contact } = await prisma.withContext(
        { isAdmin: true, systemContext: true, identityCorrection: true },
        async (tx) => {
          const createdA = await tx.patient.create({
            data: {
              givenName: 'MergeAlpha',
              familyName: 'TestE2E',
              gender: Gender.female,
              dob: new Date('1985-07-14'),
              identifiers: {
                create: [{ idType: 'phone', system: 'PK-TEL', value: '+923001112233' }],
              },
            },
          });
          const createdB = await tx.patient.create({
            data: {
              givenName: 'MergeBeta',
              familyName: 'TestE2E',
              gender: Gender.female,
              dob: new Date('1985-07-14'),
              identifiers: {
                create: [
                  { idType: 'phone', system: 'PK-TEL', value: '+923001112233' }, // redundant duplicate
                  { idType: 'passport', system: 'PK-PASS', issuingCountry: 'PK', value: `PASS_${testRunId}` }, // unique moved
                ],
              },
            },
          });
          const createdContact = await tx.patientContact.create({
            data: {
              patientId: createdB.id,
              name: 'Merge Emergency Contact',
              relationship: 'spouse',
              phone: '+923005551122',
              isEmergency: true,
            },
          });
          return { pA: createdA, pB: createdB, contact: createdContact };
        },
      );
      mergePatientA = pA.id;
      mergePatientB = pB.id;
      mergeContactId = contact.id;
    });

    afterAll(async () => {
      try {
        await prisma.identityReviewTask.deleteMany({
          where: { OR: [{ patientId: mergePatientA }, { candidatePatientId: mergePatientA }] },
        });
        await prisma.withContext(
          { isAdmin: true, systemContext: true, identityCorrection: true },
          async (tx) => {
            await tx.patientContact.deleteMany({
              where: { patientId: { in: [mergePatientA, mergePatientB] } },
            });
            await tx.patientIdentifier.deleteMany({
              where: { patientId: { in: [mergePatientA, mergePatientB] } },
            });
            await tx.patient.deleteMany({
              where: { id: { in: [mergePatientA, mergePatientB] } },
            });
          },
        );
      } catch (err) {
        console.warn('Merge cleanup error:', err);
      }
    });

    it('should return 400 when merging a patient into themselves', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/identity/merge')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          targetPatientId: mergePatientA,
          sourcePatientId: mergePatientA,
          reason: 'Self merge attempt',
        });

      expect(res.status).toBe(400);
    });

    it('should return 404 when target patient does not exist', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/identity/merge')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          targetPatientId: '00000000-0000-4000-8000-000000000001',
          sourcePatientId: mergePatientB,
          reason: 'Target not found',
        });

      expect(res.status).toBe(404);
    });

    it('should successfully merge two patients without P2002 constraint error', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/identity/merge')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          targetPatientId: mergePatientA,
          sourcePatientId: mergePatientB,
          reason: 'E2E test: confirmed duplicate by records',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.mergeHistoryId).toBeDefined();
      expect(res.body.data.targetPatientId).toBe(mergePatientA);
      expect(res.body.data.sourcePatientId).toBe(mergePatientB);
      expect(res.body.data.identifiersMoved).toBe(1); // 1 moved, 1 duplicate safely handled

      mergeHistoryId = res.body.data.mergeHistoryId;

      const movedContact = await prisma.withContext(
        { isAdmin: true, identityCorrection: true },
        (tx) => tx.patientContact.findUnique({ where: { id: mergeContactId } }),
      );
      expect(movedContact?.patientId).toBe(mergePatientA);
    });

    it('should have written merge history to patient_merge_history table', async () => {
      if (!mergeHistoryId) return;
      const record = await prisma.patientMergeHistory.findUnique({ where: { id: mergeHistoryId } });
      expect(record).toBeDefined();
      expect(record!.action).toBe('merge');
      expect(record!.patientId).toBe(mergePatientA);
      expect(record!.otherPatientId).toBe(mergePatientB);
      expect(record!.snapshot).not.toBeNull();
    });

    it('should have soft-deprecated the source patient (givenName marked as MERGED)', async () => {
      if (!mergePatientB) return;
      const sourcePatient = await prisma.withContext(
        { isAdmin: true, identityCorrection: true },
        (tx) => tx.patient.findUnique({ where: { id: mergePatientB } }),
      );
      expect(sourcePatient).toBeDefined();
      expect(sourcePatient!.givenName).toContain('[MERGED_INTO_');
    });

    it('should reject merging an already-merged patient (400)', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/identity/merge')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          targetPatientId: mergePatientA,
          sourcePatientId: mergePatientB,
          reason: 'Attempting to merge already merged source',
        });

      expect(res.status).toBe(400);
      expect(res.body.message).toContain('already merged');
    });

    it('should successfully undo the merge (POST /v1/identity/merge/:historyId/undo)', async () => {
      if (!mergeHistoryId) return;
      const res = await request(app.getHttpServer())
        .post(`/v1/identity/merge/${mergeHistoryId}/undo`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({});

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.message).toContain('completed successfully');

      // Verify source patient givenName and emergency contact are restored
      const { sourcePatient, restoredContact } = await prisma.withContext(
        { isAdmin: true, identityCorrection: true },
        async (tx) => ({
          sourcePatient: await tx.patient.findUnique({ where: { id: mergePatientB } }),
          restoredContact: await tx.patientContact.findUnique({ where: { id: mergeContactId } }),
        }),
      );
      expect(sourcePatient?.givenName).toBe('MergeBeta');
      expect(restoredContact?.patientId).toBe(mergePatientB);

      // Verify undo record exists
      const undoRecord = await prisma.patientMergeHistory.findFirst({
        where: { recordRef: mergeHistoryId, action: 'undo' },
      });
      expect(undoRecord).toBeDefined();
    });

    it('should reject duplicate undo of the same merge record (409)', async () => {
      if (!mergeHistoryId) return;
      const res = await request(app.getHttpServer())
        .post(`/v1/identity/merge/${mergeHistoryId}/undo`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({});

      expect(res.status).toBe(409);
    });
  });

  // =========================================================================
  // 7. Move Mislinked Clinical Record (M3-AUD-004)
  // =========================================================================

  describe('POST /v1/identity/move-record', () => {
    let pOrigin: string;
    let pDestination: string;
    let testObservationId: string;

    beforeAll(async () => {
      const { p1, p2 } = await prisma.withContext(
        { isAdmin: true, systemContext: true, identityCorrection: true },
        async (tx) => ({
          p1: await tx.patient.create({
            data: { givenName: 'OriginPat', familyName: 'MoveTest', gender: Gender.male },
          }),
          p2: await tx.patient.create({
            data: { givenName: 'DestPat', familyName: 'MoveTest', gender: Gender.female },
          }),
        }),
      );
      pOrigin = p1.id;
      pDestination = p2.id;

      // Create an observation under origin patient (with RLS context)
      const obs = await prisma.withContext(
        {
          userId: superAdminUserId,
          organizationId: SYSTEM_ORGANIZATION_ID,
        },
        (tx) =>
          tx.observation.create({
            data: {
              patientId: pOrigin,
              organizationId: SYSTEM_ORGANIZATION_ID,
              category: 'laboratory',
              code: '883-9',
              codeDisplay: 'ABO and Rh group',
              valueString: 'O positive',
              status: 'final',
              effectiveTime: new Date(),
            },
          }),
      );
      testObservationId = obs.id;
    });

    afterAll(async () => {
      try {
        await prisma.withContext(
          {
            userId: superAdminUserId,
            organizationId: SYSTEM_ORGANIZATION_ID,
          },
          (tx) => tx.observation.deleteMany({ where: { id: testObservationId } }),
        );
        await prisma.patientMergeHistory.deleteMany({
          where: { OR: [{ patientId: pDestination }, { otherPatientId: pOrigin }] },
        });
        await prisma.withContext(
          { isAdmin: true, systemContext: true, identityCorrection: true },
          (tx) => tx.patient.deleteMany({ where: { id: { in: [pOrigin, pDestination] } } }),
        );
      } catch (err) {
        console.warn('move-record cleanup error:', err);
      }
    });

    it('should move the observation to destination patient and record history', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/identity/move-record')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          sourcePatientId: pOrigin,
          targetPatientId: pDestination,
          resourceType: 'observation',
          recordId: testObservationId,
          reason: 'Blood test wrongly assigned to sibling during intake',
        });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.resourceType).toBe('observation');

      // Verify observation ownership transferred (using RLS context)
      const updatedObs = await prisma.withContext(
        { userId: superAdminUserId, organizationId: SYSTEM_ORGANIZATION_ID },
        (tx) => tx.observation.findUnique({ where: { id: testObservationId } }),
      );
      expect(updatedObs?.patientId).toBe(pDestination);

      // Verify move history recorded
      const moveHistory = await prisma.patientMergeHistory.findFirst({
        where: { recordRef: `observation:${testObservationId}`, action: 'move' },
      });
      expect(moveHistory).toBeDefined();
      expect(moveHistory?.reason).toContain('Blood test wrongly assigned');
    });

    it('should return 404 when clinical record does not belong to source patient', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/identity/move-record')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          sourcePatientId: pOrigin, // observation now belongs to pDestination, not pOrigin!
          targetPatientId: pDestination,
          resourceType: 'observation',
          recordId: testObservationId,
          reason: 'Attempting invalid move',
        });

      expect(res.status).toBe(404);
    });
  });

  // =========================================================================
  // 8. Dual Active User Accounts Conflict (M3-AUD-005)
  // =========================================================================

  describe('Dual Active User Accounts Conflict', () => {
    let pUser1: string;
    let pUser2: string;
    let user1Id: string;
    let user2Id: string;

    beforeAll(async () => {
      const hash = await bcrypt.hash(password, 10);
      const u1 = await prisma.user.create({
        data: {
          email: `puser1_${testRunId}@test.com`,
          passwordHash: hash,
          role: UserRole.patient,
          status: UserStatus.active,
          nationalityCode: 'PK',
        },
      });
      const u2 = await prisma.user.create({
        data: {
          email: `puser2_${testRunId}@test.com`,
          passwordHash: hash,
          role: UserRole.patient,
          status: UserStatus.active,
          nationalityCode: 'PK',
        },
      });
      user1Id = u1.id;
      user2Id = u2.id;

      const { pat1, pat2 } = await prisma.withContext(
        { isAdmin: true, systemContext: true, identityCorrection: true },
        async (tx) => ({
          pat1: await tx.patient.create({
            data: {
              givenName: 'PatUser1',
              familyName: 'DualTest',
              gender: Gender.male,
              userId: user1Id,
            },
          }),
          pat2: await tx.patient.create({
            data: {
              givenName: 'PatUser2',
              familyName: 'DualTest',
              gender: Gender.male,
              userId: user2Id,
            },
          }),
        }),
      );
      pUser1 = pat1.id;
      pUser2 = pat2.id;
    });

    afterAll(async () => {
      try {
        await prisma.withContext(
          { isAdmin: true, systemContext: true, identityCorrection: true },
          (tx) => tx.patient.deleteMany({ where: { id: { in: [pUser1, pUser2] } } }),
        );
        await prisma.refreshToken.deleteMany({ where: { userId: { in: [user1Id, user2Id] } } });
        await prisma.user.deleteMany({ where: { id: { in: [user1Id, user2Id] } } });
      } catch (err) {
        console.warn('dual user cleanup error:', err);
      }
    });

    it('should return 409 Conflict when merging two patients who both have active user accounts', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/identity/merge')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          targetPatientId: pUser1,
          sourcePatientId: pUser2,
          reason: 'Merging two registered portal users',
        });

      expect(res.status).toBe(409);
      expect(res.body.message).toContain('active user accounts');
    });
  });

  // =========================================================================
  // 9. DTO Validation
  // =========================================================================

  describe('DTO Validation', () => {
    it('should reject non-whitelisted properties in merge body (400)', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/identity/merge')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          targetPatientId: patientAlpha,
          sourcePatientId: patientBeta,
          reason: 'Valid reason',
          hacked: 'injection attempt',
        });

      expect(res.status).toBe(400);
    });

    it('should reject empty reason in merge body (400)', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/identity/merge')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          targetPatientId: patientAlpha,
          sourcePatientId: patientBeta,
        });

      expect(res.status).toBe(400);
    });
  });

  // =========================================================================
  // 10. Concurrency & Transaction Integrity
  // =========================================================================

  describe('Concurrency & Transaction Integrity', () => {
    let pConcA: string;
    let pConcB: string;
    let pConcC: string;
    let concTaskId: string;

    beforeAll(async () => {
      const { p1, p2, p3 } = await prisma.withContext(
        { isAdmin: true, systemContext: true, identityCorrection: true },
        async (tx) => ({
          p1: await tx.patient.create({
            data: { givenName: 'ConcA', familyName: 'ConcTest', gender: Gender.male },
          }),
          p2: await tx.patient.create({
            data: { givenName: 'ConcB', familyName: 'ConcTest', gender: Gender.female },
          }),
          p3: await tx.patient.create({
            data: { givenName: 'ConcC', familyName: 'ConcTest', gender: Gender.male },
          }),
        }),
      );
      pConcA = p1.id;
      pConcB = p2.id;
      pConcC = p3.id;

      const task = await prisma.identityReviewTask.create({
        data: {
          patientId: pConcA,
          candidatePatientId: pConcB,
          matchScore: 80,
          matchReason: 'Concurrency test task',
          status: IdentityReviewStatus.open,
        },
      });
      concTaskId = task.id;
    });

    afterAll(async () => {
      try {
        await prisma.identityReviewTask.deleteMany({
          where: { OR: [{ patientId: pConcA }, { candidatePatientId: pConcA }] },
        });
        await prisma.patientMergeHistory.deleteMany({
          where: { OR: [{ patientId: pConcA }, { patientId: pConcC }, { otherPatientId: pConcB }] },
        });
        await prisma.withContext(
          { isAdmin: true, systemContext: true, identityCorrection: true },
          (tx) => tx.patient.deleteMany({ where: { id: { in: [pConcA, pConcB, pConcC] } } }),
        );
      } catch (err) {
        console.warn('concurrency cleanup error:', err);
      }
    });

    it('should handle concurrent review task resolution gracefully (one succeeds, one fails)', async () => {
      const [res1, res2] = await Promise.all([
        request(app.getHttpServer())
          .post(`/v1/identity/review-tasks/${concTaskId}/resolve`)
          .set('Authorization', `Bearer ${superAdminToken}`)
          .send({ resolution: 'confirmed_different', reason: 'Admin 1 resolution' }),
        request(app.getHttpServer())
          .post(`/v1/identity/review-tasks/${concTaskId}/resolve`)
          .set('Authorization', `Bearer ${verificationAdminToken}`)
          .send({ resolution: 'dismissed', reason: 'Admin 2 concurrent resolution' }),
      ]);

      const statuses = [res1.status, res2.status];
      expect(statuses).toContain(200);
      expect(statuses.some((s) => s === 400 || s === 409)).toBe(true);
    });

    it('should prevent conflicting concurrent merges of the same source patient', async () => {
      // Attempt to merge pConcB into pConcA AND pConcB into pConcC simultaneously
      const [res1, res2] = await Promise.all([
        request(app.getHttpServer())
          .post('/v1/identity/merge')
          .set('Authorization', `Bearer ${superAdminToken}`)
          .send({ targetPatientId: pConcA, sourcePatientId: pConcB, reason: 'Merge B into A' }),
        request(app.getHttpServer())
          .post('/v1/identity/merge')
          .set('Authorization', `Bearer ${superAdminToken}`)
          .send({
            targetPatientId: pConcC,
            sourcePatientId: pConcB,
            reason: 'Merge B into C concurrently',
          }),
      ]);

      const statuses = [res1.status, res2.status];
      expect(statuses).toContain(200);
      expect(statuses.some((s) => s === 400 || s === 409)).toBe(true);
    });
  });

  // =========================================================================
  // 11. Database-Level Audit Immutability (PostgreSQL Triggers)
  // =========================================================================

  describe('Database-Level Audit Immutability', () => {
    let dummyHistoryId: string;
    let pDummyA: string;
    let pDummyB: string;

    beforeAll(async () => {
      const { p1, p2 } = await prisma.withContext(
        { isAdmin: true, systemContext: true, identityCorrection: true },
        async (tx) => ({
          p1: await tx.patient.create({
            data: { givenName: 'TrigA', familyName: 'TrigTest', gender: Gender.female },
          }),
          p2: await tx.patient.create({
            data: { givenName: 'TrigB', familyName: 'TrigTest', gender: Gender.male },
          }),
        }),
      );
      pDummyA = p1.id;
      pDummyB = p2.id;

      // Use raw query to insert a history record for testing triggers
      const hist = await prisma.patientMergeHistory.create({
        data: {
          patientId: pDummyA,
          otherPatientId: pDummyB,
          action: 'merge',
          doneByUserId: superAdminUserId,
          reason: 'Testing database trigger immutability',
          snapshot: {},
        },
      });
      dummyHistoryId = hist.id;
    });

    afterAll(async () => {
      try {
        await prisma.withContext(
          { isAdmin: true, systemContext: true, identityCorrection: true },
          (tx) => tx.patient.deleteMany({ where: { id: { in: [pDummyA, pDummyB] } } }),
        );
      } catch (err) {
        console.warn('trigger test cleanup error:', err);
      }
    });

    it('should reject UPDATE on patient_merge_history via database trigger', async () => {
      await expect(
        prisma.$executeRaw`UPDATE patient_merge_history SET reason = 'Tampered' WHERE id = ${dummyHistoryId}::uuid`,
      ).rejects.toThrow();
    });

    it('should reject DELETE on patient_merge_history via database trigger', async () => {
      await expect(
        prisma.$executeRaw`DELETE FROM patient_merge_history WHERE id = ${dummyHistoryId}::uuid`,
      ).rejects.toThrow();
    });
  });

  // =========================================================================
  // 12. Consent & Privacy Lifecycle Across Merge and Undo
  // =========================================================================

  describe('Consent & Privacy Lifecycle Across Merge and Undo', () => {
    let pConsentA: string;
    let pConsentB: string;
    let consentObsId: string;
    let createdConsentId: string;
    let mergeHistId: string;
    const testDoctorId = '00000000-0000-4000-8000-000000000088';

    beforeAll(async () => {
      const { p1, p2, cons } = await prisma.withContext(
        { isAdmin: true, systemContext: true, identityCorrection: true },
        async (tx) => {
          const created1 = await tx.patient.create({
            data: { givenName: 'ConsentPatA', familyName: 'PrivacyTest', gender: Gender.female },
          });
          const created2 = await tx.patient.create({
            data: { givenName: 'ConsentPatB', familyName: 'PrivacyTest', gender: Gender.female },
          });
          const createdCons = await tx.consent.create({
            data: {
              patientId: created1.id,
              granteeType: 'practitioner',
              granteeId: testDoctorId,
              dataType: 'all',
              purpose: 'treatment',
              status: 'active',
              periodEnd: new Date(Date.now() + 86400000 * 30),
            },
          });
          return { p1: created1, p2: created2, cons: createdCons };
        },
      );
      pConsentA = p1.id;
      pConsentB = p2.id;
      createdConsentId = cons.id;

      // Create observation on Patient A (with RLS context)
      const obs = await prisma.withContext(
        {
          userId: superAdminUserId,
          organizationId: SYSTEM_ORGANIZATION_ID,
        },
        (tx) =>
          tx.observation.create({
            data: {
              patientId: pConsentA,
              organizationId: SYSTEM_ORGANIZATION_ID,
              category: 'laboratory',
              code: '883-9',
              codeDisplay: 'Blood Type',
              valueString: 'B positive',
              status: 'final',
              effectiveTime: new Date(),
            },
          }),
      );
      consentObsId = obs.id;
    });

    afterAll(async () => {
      try {
        await prisma.withContext(
          {
            userId: superAdminUserId,
            organizationId: SYSTEM_ORGANIZATION_ID,
          },
          (tx) => tx.observation.deleteMany({ where: { id: consentObsId } }),
        );
        await prisma.patientMergeHistory.deleteMany({
          where: { OR: [{ patientId: pConsentB }, { otherPatientId: pConsentA }] },
        });
        await prisma.withContext(
          { isAdmin: true, systemContext: true, identityCorrection: true },
          async (tx) => {
            await tx.consent.deleteMany({ where: { id: createdConsentId } });
            await tx.patient.deleteMany({ where: { id: { in: [pConsentA, pConsentB] } } });
          },
        );
      } catch (err) {
        console.warn('consent test cleanup error:', err);
      }
    });

    it('should transfer consent and clinical observation to target patient upon merge', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/identity/merge')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          targetPatientId: pConsentB,
          sourcePatientId: pConsentA,
          reason: 'Privacy lifecycle test merge',
        });

      expect(res.status).toBe(200);
      mergeHistId = res.body.data.mergeHistoryId;

      // Verify observation transferred to patient B (using RLS context)
      const obs = await prisma.withContext(
        { userId: superAdminUserId, organizationId: SYSTEM_ORGANIZATION_ID },
        (tx) => tx.observation.findUnique({ where: { id: consentObsId } }),
      );
      expect(obs?.patientId).toBe(pConsentB);

      // Verify consent transferred to patient B
      const cons = await prisma.withContext({ isAdmin: true, identityCorrection: true }, (tx) =>
        tx.consent.findUnique({ where: { id: createdConsentId } }),
      );
      expect(cons?.patientId).toBe(pConsentB);
    });

    it('should restore consent and clinical observation to source patient upon undo', async () => {
      if (!mergeHistId) return;

      const res = await request(app.getHttpServer())
        .post(`/v1/identity/merge/${mergeHistId}/undo`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({});

      expect(res.status).toBe(200);

      // Verify observation returned to patient A (using RLS context)
      const obs = await prisma.withContext(
        { userId: superAdminUserId, organizationId: SYSTEM_ORGANIZATION_ID },
        (tx) => tx.observation.findUnique({ where: { id: consentObsId } }),
      );
      expect(obs?.patientId).toBe(pConsentA);

      // Verify consent returned to patient A
      const cons = await prisma.withContext({ isAdmin: true, identityCorrection: true }, (tx) =>
        tx.consent.findUnique({ where: { id: createdConsentId } }),
      );
      expect(cons?.patientId).toBe(pConsentA);
    });
  });

  // =========================================================================
  // 13. Re-evaluation with Material Identity Changes
  // =========================================================================

  describe('Re-evaluation with Material Identity Changes', () => {
    let pMatA: string;
    let pMatB: string;
    let matTaskId: string;
    const uniqueCnic = `cnic_mat_${testRunId}`;

    beforeAll(async () => {
      const { p1, p2 } = await prisma.withContext(
        { isAdmin: true, systemContext: true, identityCorrection: true },
        async (tx) => ({
          p1: await tx.patient.create({
            data: {
              givenName: 'Tariq',
              familyName: 'Aziz',
              gender: Gender.male,
              dob: new Date('1980-05-10'),
              identifiers: {
                create: [{ idType: 'cnic_hash', system: 'PK-CNIC', value: uniqueCnic }],
              },
            },
          }),
          p2: await tx.patient.create({
            data: {
              givenName: 'Tariq',
              familyName: 'Aziz',
              gender: Gender.male,
              dob: new Date('1980-05-10'),
              // Initially no matching CNIC
              identifiers: {
                create: [
                  { idType: 'passport', system: 'PK-PASS', issuingCountry: 'PK', value: `PASS_DIFF_${testRunId}` },
                ],
              },
            },
          }),
        }),
      );
      pMatA = p1.id;
      pMatB = p2.id;

      // Create a task and resolve it as confirmed_different
      const task = await prisma.identityReviewTask.create({
        data: {
          patientId: pMatA,
          candidatePatientId: pMatB,
          matchScore: 25,
          matchReason: 'Initial demographic match only',
          status: IdentityReviewStatus.open,
        },
      });
      matTaskId = task.id;

      await request(app.getHttpServer())
        .post(`/v1/identity/review-tasks/${matTaskId}/resolve`)
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ resolution: 'confirmed_different', reason: 'Initially considered different' });
    });

    afterAll(async () => {
      try {
        await prisma.identityReviewTask.deleteMany({
          where: { OR: [{ patientId: pMatA }, { candidatePatientId: pMatA }] },
        });
        await prisma.withContext(
          { isAdmin: true, systemContext: true, identityCorrection: true },
          async (tx) => {
            await tx.patientIdentifier.deleteMany({ where: { patientId: { in: [pMatA, pMatB] } } });
            await tx.patient.deleteMany({ where: { id: { in: [pMatA, pMatB] } } });
          },
        );
      } catch (err) {
        console.warn('material change cleanup error:', err);
      }
    });

    it('should skip duplicate detection before material identity changes', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/identity/detect-duplicates')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ patientId: pMatA });

      expect(res.status).toBe(200);
      // Because it was already resolved as confirmed_different and not modified, it must be skipped
      expect(res.body.data.tasksCreated).toBe(0);
    });

    it('should create new review task when material identity evidence is added (new matching CNIC)', async () => {
      // Add matching CNIC to patient B and touch updatedAt
      await prisma.withContext(
        { isAdmin: true, systemContext: true, identityCorrection: true },
        async (tx) => {
          await tx.patientIdentifier.create({
            data: {
              patientId: pMatB,
              idType: 'cnic_hash',
              system: 'PK-CNIC',
              value: uniqueCnic,
            },
          });
          await tx.patient.update({
            where: { id: pMatB },
            data: { updatedAt: new Date() },
          });
        },
      );

      // Now run detection again
      const res = await request(app.getHttpServer())
        .post('/v1/identity/detect-duplicates')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({ patientId: pMatA });

      expect(res.status).toBe(200);
      expect(res.body.data.tasksCreated).toBeGreaterThanOrEqual(1);
    });
  });

  // =========================================================================
  // 14. DEF-HIGH-25: Complete Table Reassignment, Outbox, Cascade & Concurrency
  // =========================================================================

  describe('DEF-HIGH-25 — Complete Merge, Undo, Cascade & FHIR Outbox Consistency', () => {
    let pSrc: string;
    let pTgt: string;
    let docId: string;
    let encId: string;
    let immId: string;
    let procId: string;
    let eqId: string;
    let recId: string;
    let rfId: string;
    let embId: string;
    let apptId: string;
    let ratingId: string;
    let clinicalFhirId: string;
    let patientFhirId: string;
    let completeMergeHistId: string;
    let srcUserId: string;
    let srcUserToken: string;

    beforeAll(async () => {
      const slot = await prisma.withContext(
        { isAdmin: true, systemContext: true, identityCorrection: true },
        async (tx) => {
          const pracUser = await tx.user.create({
            data: {
              email: `def25_prac_${testRunId}@healthdastaan.local`,
              passwordHash: 'hash_placeholder',
              role: 'practitioner',
              status: 'active',
            },
          });
          const practitioner = await tx.practitioner.create({
            data: {
              userId: pracUser.id,
              givenName: 'Doc',
              familyName: 'MergeTest',
              category: 'psychiatrist',
              registrationNumber: `${testRunId}-M`,
              registrationAuthority: 'PMDC',
            },
          });
          const pRole = await tx.practitionerRole.create({
            data: {
              practitionerId: practitioner.id,
              organizationId: SYSTEM_ORGANIZATION_ID,
              specialtyCode: 'general_medicine',
              languages: ['en'],
            },
          });
          const avail = await tx.availabilitySlot.create({
            data: {
              organizationId: SYSTEM_ORGANIZATION_ID,
              practitionerRoleId: pRole.id,
              startTime: new Date('2026-12-08T10:00:00Z'),
              endTime: new Date('2026-12-08T10:30:00Z'),
            },
          });

          const srcUser = await tx.user.create({
            data: {
              email: `def25_src_${testRunId}@healthdastaan.local`,
              passwordHash: 'hash_placeholder',
              role: 'patient',
              status: 'active',
            },
          });

          const createdSrc = await tx.patient.create({
            data: {
              givenName: 'SourceComplete',
              familyName: 'Def25',
              gender: Gender.male,
              dob: new Date('1991-02-02'),
              userId: srcUser.id,
            },
          });
          const createdTgt = await tx.patient.create({
            data: {
              givenName: 'TargetComplete',
              familyName: 'Def25',
              gender: Gender.male,
              dob: new Date('1991-02-02'),
            },
          });

          const enc = await tx.encounter.create({
            data: {
              patientId: createdSrc.id,
              organizationId: SYSTEM_ORGANIZATION_ID,
              status: 'finished',
              encounterClass: 'ambulatory',
              periodStart: new Date('2026-12-01T09:00:00Z'),
            },
          });
          const doc = await tx.documentReference.create({
            data: {
              patientId: createdSrc.id,
              organizationId: SYSTEM_ORGANIZATION_ID,
              encounterId: enc.id,
              docType: 'lab_report',
              status: 'current',
              fileKey: `clinical-documents/${createdSrc.id}/def25-${testRunId}.pdf`,
              fileName: 'lab.pdf',
              contentType: 'application/pdf',
              sizeBytes: 100,
              checksumSha256: 'a'.repeat(64),
              uploadedByUserId: superAdminUserId,
            },
          });
          const imm = await tx.immunization.create({
            data: {
              patientId: createdSrc.id,
              organizationId: SYSTEM_ORGANIZATION_ID,
              encounterId: enc.id,
              vaccineCode: 'COVID-19',
              vaccineDisplay: 'COVID-19 Vaccine',
              status: 'completed',
              occurrenceDate: new Date('2026-12-01T09:10:00Z'),
            },
          });
          const proc = await tx.procedure.create({
            data: {
              patientId: createdSrc.id,
              organizationId: SYSTEM_ORGANIZATION_ID,
              encounterId: enc.id,
              code: '80146002',
              codeDisplay: 'Appendectomy',
              status: 'completed',
              performedStart: new Date('2026-12-01T09:20:00Z'),
            },
          });
          const eq = await tx.extractionQueue.create({
            data: {
              organizationId: SYSTEM_ORGANIZATION_ID,
              patientId: createdSrc.id,
              documentReferenceId: doc.id,
              rawResult: { summary: 'Normal' },
            },
          });
          const rec = await tx.recommendation.create({
            data: {
              organizationId: SYSTEM_ORGANIZATION_ID,
              patientId: createdSrc.id,
              type: 'self_help',
              reason: 'Routine follow-up hydration guidance',
            },
          });
          const rf = await tx.recommendationFeedback.create({
            data: {
              organizationId: SYSTEM_ORGANIZATION_ID,
              patientId: createdSrc.id,
              recommendationId: rec.id,
              fitScore: 5,
            },
          });
          const appt = await tx.appointment.create({
            data: {
              organizationId: SYSTEM_ORGANIZATION_ID,
              patientId: createdSrc.id,
              practitionerRoleId: pRole.id,
              slotId: avail.id,
              status: 'fulfilled',
              appointmentType: 'in_person',
              startTime: new Date('2026-12-08T10:00:00Z'),
              endTime: new Date('2026-12-08T10:30:00Z'),
            },
          });
          const rat = await tx.rating.create({
            data: {
              organizationId: SYSTEM_ORGANIZATION_ID,
              patientId: createdSrc.id,
              appointmentId: appt.id,
              practitionerRoleId: pRole.id,
              score: 5,
            },
          });
          const clinicalFhir = await tx.fhirResource.create({
            data: {
              organizationId: SYSTEM_ORGANIZATION_ID,
              patientId: createdSrc.id,
              resourceType: 'Encounter',
              resourceId: enc.id,
              versionId: 1,
              json: { resourceType: 'Encounter', id: enc.id },
            },
          });
          const patFhir = await tx.fhirResource.create({
            data: {
              organizationId: SYSTEM_ORGANIZATION_ID,
              patientId: createdSrc.id,
              resourceType: 'Patient',
              resourceId: createdSrc.id,
              versionId: 1,
              json: { resourceType: 'Patient', id: createdSrc.id },
            },
          });
          await tx.fhirSyncOutbox.create({
            data: {
              patientId: createdSrc.id,
              organizationId: SYSTEM_ORGANIZATION_ID,
              resourceType: 'DocumentReference',
              resourceId: doc.id,
              action: 'upsert',
              status: 'pending',
            },
          });

          return {
            pSrc: createdSrc.id,
            pTgt: createdTgt.id,
            docId: doc.id,
            encId: enc.id,
            immId: imm.id,
            procId: proc.id,
            eqId: eq.id,
            recId: rec.id,
            rfId: rf.id,
            embId: '',
            apptId: appt.id,
            ratingId: rat.id,
            clinicalFhirId: clinicalFhir.id,
            patientFhirId: patFhir.id,
            srcUserId: srcUser.id,
          };
        },
      );

      pSrc = slot.pSrc;
      pTgt = slot.pTgt;
      docId = slot.docId;
      encId = slot.encId;
      immId = slot.immId;
      procId = slot.procId;
      eqId = slot.eqId;
      recId = slot.recId;
      rfId = slot.rfId;
      embId = slot.embId;
      try {
        const embRows = await prisma.withContext(
          { isAdmin: true, systemContext: true, identityCorrection: true },
          (tx) => tx.$queryRaw<Array<{ id: string }>>`
            INSERT INTO "patient_embeddings" (
              "id", "organization_id", "patient_id", "source_type", "source_id", "embedding", "created_at", "updated_at"
            )
            VALUES (
              gen_random_uuid(),
              ${SYSTEM_ORGANIZATION_ID}::uuid,
              ${slot.pSrc}::uuid,
              'encounter',
              ${slot.encId},
              array_fill(0.0::float4, ARRAY[384])::vector,
              CURRENT_TIMESTAMP,
              CURRENT_TIMESTAMP
            )
            RETURNING "id"::text AS "id"
          `,
        );
        embId = embRows[0]?.id ?? '';
      } catch {
        // Local Windows binary may lack pgvector.dll; unit spec + Linux CI pgvector assert embeddings directly.
      }
      apptId = slot.apptId;
      ratingId = slot.ratingId;
      clinicalFhirId = slot.clinicalFhirId;
      patientFhirId = slot.patientFhirId;
      srcUserId = slot.srcUserId;

      const jwt = require('jsonwebtoken');
      srcUserToken = jwt.sign(
        { sub: srcUserId, email: `def25_src_${testRunId}@healthdastaan.local`, role: 'patient' },
        process.env.JWT_ACCESS_SECRET || 'dev_jwt_access_secret_change_in_production_min_32_chars',
        { expiresIn: '1h' },
      );
      void srcUserToken;
    });

    afterAll(async () => {
      try {
        await prisma.withContext(
          { isAdmin: true, systemContext: true, identityCorrection: true },
          async (tx) => {
            await tx.fhirSyncOutbox.deleteMany({
              where: { resourceId: { in: [pSrc, pTgt, encId, docId] } },
            });
            await tx.fhirResource.deleteMany({
              where: { id: { in: [clinicalFhirId, patientFhirId] } },
            });
            await tx.rating.deleteMany({ where: { id: ratingId } });
            await tx.appointment.deleteMany({ where: { id: apptId } });
            if (embId) {
              await tx.patientEmbedding.deleteMany({ where: { id: embId } });
            }
            await tx.recommendationFeedback.deleteMany({ where: { id: rfId } });
            await tx.recommendation.deleteMany({ where: { id: recId } });
            await tx.extractionQueue.deleteMany({ where: { id: eqId } });
            await tx.procedure.deleteMany({ where: { id: procId } });
            await tx.immunization.deleteMany({ where: { id: immId } });
            await tx.documentReference.deleteMany({ where: { id: docId } });
            await tx.encounter.deleteMany({ where: { id: encId } });
            await tx.patient.deleteMany({ where: { id: { in: [pSrc, pTgt] } } });
          },
        );
      } catch (err) {
        console.warn('DEF-HIGH-25 cleanup error:', err);
      }
    });

    it('should transfer all omitted tables, keep Patient FHIR snapshot on source, update outbox patient_id, and restore cleanly on undo', async () => {
      const [resA, resB] = await Promise.all([
        request(app.getHttpServer())
          .post('/v1/identity/merge')
          .set('Authorization', `Bearer ${superAdminToken}`)
          .send({ targetPatientId: pTgt, sourcePatientId: pSrc, reason: 'Concurrent merge test A' }),
        request(app.getHttpServer())
          .post('/v1/identity/merge')
          .set('Authorization', `Bearer ${superAdminToken}`)
          .send({ targetPatientId: pTgt, sourcePatientId: pSrc, reason: 'Concurrent merge test B' }),
      ]);

      const statuses = [resA.status, resB.status].sort();
      expect(statuses).toEqual([200, 409]);
      const winner = resA.status === 200 ? resA : resB;
      completeMergeHistId = winner.body.data.mergeHistoryId;

      await prisma.withContext(
        { isAdmin: true, systemContext: true, identityCorrection: true },
        async (tx) => {
          expect((await tx.recommendationFeedback.findUnique({ where: { id: rfId } }))?.patientId).toBe(pTgt);
          expect((await tx.rating.findUnique({ where: { id: ratingId } }))?.patientId).toBe(pTgt);
          expect((await tx.extractionQueue.findUnique({ where: { id: eqId } }))?.patientId).toBe(pTgt);
          if (embId) {
            expect((await tx.patientEmbedding.findUnique({ where: { id: embId } }))?.patientId).toBe(pTgt);
          }
          expect((await tx.fhirResource.findUnique({ where: { id: clinicalFhirId } }))?.patientId).toBe(pTgt);

          const srcPatFhir = await tx.fhirResource.findUnique({ where: { id: patientFhirId } });
          expect(srcPatFhir?.patientId).toBe(pSrc);
          expect(srcPatFhir?.isDeleted).toBe(true);

          const docOutbox = await tx.fhirSyncOutbox.findFirst({
            where: { resourceType: 'DocumentReference', resourceId: docId },
            orderBy: { updatedAt: 'desc' },
          });
          expect(docOutbox?.patientId).toBe(pTgt);
        },
      );

      // Concurrent undo -> one 200, one 409
      const [undoA, undoB] = await Promise.all([
        request(app.getHttpServer())
          .post(`/v1/identity/merge/${completeMergeHistId}/undo`)
          .set('Authorization', `Bearer ${superAdminToken}`)
          .send({}),
        request(app.getHttpServer())
          .post(`/v1/identity/merge/${completeMergeHistId}/undo`)
          .set('Authorization', `Bearer ${superAdminToken}`)
          .send({}),
      ]);
      expect([undoA.status, undoB.status].sort()).toEqual([200, 409]);

      await prisma.withContext(
        { isAdmin: true, systemContext: true, identityCorrection: true },
        async (tx) => {
          expect((await tx.recommendationFeedback.findUnique({ where: { id: rfId } }))?.patientId).toBe(pSrc);
          expect((await tx.rating.findUnique({ where: { id: ratingId } }))?.patientId).toBe(pSrc);
          expect((await tx.extractionQueue.findUnique({ where: { id: eqId } }))?.patientId).toBe(pSrc);
          if (embId) {
            expect((await tx.patientEmbedding.findUnique({ where: { id: embId } }))?.patientId).toBe(pSrc);
          }
          expect((await tx.fhirResource.findUnique({ where: { id: clinicalFhirId } }))?.patientId).toBe(pSrc);

          const srcPatFhir = await tx.fhirResource.findUnique({ where: { id: patientFhirId } });
          expect(srcPatFhir?.patientId).toBe(pSrc);
          expect(srcPatFhir?.isDeleted).toBe(false);

          const docOutbox = await tx.fhirSyncOutbox.findFirst({
            where: { resourceType: 'DocumentReference', resourceId: docId },
            orderBy: { updatedAt: 'desc' },
          });
          expect(docOutbox?.patientId).toBe(pSrc);
        },
      );
    });

    it('should cascade encounter move to immunizations, procedures, extractionQueue, and enforce RLS isolation against source patient', async () => {
      const moveRes = await request(app.getHttpServer())
        .post('/v1/identity/move-record')
        .set('Authorization', `Bearer ${superAdminToken}`)
        .send({
          sourcePatientId: pSrc,
          targetPatientId: pTgt,
          resourceType: 'encounter',
          recordId: encId,
          reason: 'Mislinked encounter cascade verification',
        });

      expect(moveRes.status).toBe(200);

      await prisma.withContext(
        { isAdmin: true, systemContext: true, identityCorrection: true },
        async (tx) => {
          expect((await tx.encounter.findUnique({ where: { id: encId } }))?.patientId).toBe(pTgt);
          expect((await tx.immunization.findUnique({ where: { id: immId } }))?.patientId).toBe(pTgt);
          expect((await tx.procedure.findUnique({ where: { id: procId } }))?.patientId).toBe(pTgt);
          expect((await tx.documentReference.findUnique({ where: { id: docId } }))?.patientId).toBe(pTgt);
          expect((await tx.extractionQueue.findUnique({ where: { id: eqId } }))?.patientId).toBe(pTgt);
          expect((await tx.fhirResource.findUnique({ where: { id: clinicalFhirId } }))?.patientId).toBe(pTgt);

          const encOutbox = await tx.fhirSyncOutbox.findFirst({
            where: { resourceType: 'Encounter', resourceId: encId },
            orderBy: { updatedAt: 'desc' },
          });
          expect(encOutbox?.patientId).toBe(pTgt);
        },
      );

      // Verify RLS isolation: source patient context cannot read moved document or encounter
      const [srcDoc, tgtDoc] = await Promise.all([
        prisma.withContext({ userId: srcUserId, patientId: pSrc }, (tx) =>
          tx.documentReference.findUnique({ where: { id: docId } }),
        ),
        prisma.withContext({ patientId: pTgt }, (tx) =>
          tx.documentReference.findUnique({ where: { id: docId } }),
        ),
      ]);
      expect(srcDoc).toBeNull();
      expect(tgtDoc?.patientId).toBe(pTgt);
    });
  });
});
