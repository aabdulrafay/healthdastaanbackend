import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import * as bcrypt from 'bcrypt';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { ConsentService } from '../src/modules/consent/consent.service';
import { SYSTEM_ORGANIZATION_ID } from '../src/database/constants';
import {
  UserRole,
  UserStatus,
  Gender,
  OrganizationStatus,
  PractitionerCategory,
  ApprovalStatus,
  ConsentStatus,
  ConsentGranteeType,
  ConsentDataType,
  ConsentPurpose,
} from '@prisma/client';

jest.setTimeout(120000);

describe('M2 – Consent and Audit Module (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let consentService: ConsentService;

  const testRunId = Date.now().toString().slice(-6);
  const password = 'SuperSecurePassword123!';

  // Patient A
  const patientEmailA = `consent_p_a_${testRunId}@test.com`;
  const patientPhoneA = `+92311${testRunId.padStart(7, '0')}`;
  let userAId: string;
  let patientAId: string;
  let tokenA: string;

  // Patient B (for cross-tenant security testing)
  const patientEmailB = `consent_p_b_${testRunId}@test.com`;
  const patientPhoneB = `+92312${testRunId.padStart(7, '0')}`;
  let userBId: string;
  let patientBId: string;
  let tokenB: string;

  // Practitioner
  const doctorEmail = `consent_dr_${testRunId}@test.com`;
  const doctorPhone = `+92313${testRunId.padStart(7, '0')}`;
  let doctorUserId: string;
  let practitionerId: string;
  let tokenDoctor: string;

  // Test entities
  let activePractitionerConsentId: string;
  let activeOrgConsentId: string;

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
    consentService = app.get<ConsentService>(ConsentService);

    // 1. Ensure System Organization exists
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

    // 2. Seed Patient A & Patient B under system/admin RLS context
    const { userA, userB } = await prisma.withContext(
      { isAdmin: true, systemContext: true, identityCorrection: true },
      async (tx) => {
        const createdA = await tx.user.create({
          data: {
            email: patientEmailA,
            phone: patientPhoneA,
            passwordHash,
            role: UserRole.patient,
            status: UserStatus.active,
            nationalityCode: 'PK',
            emailVerifiedAt: new Date(),
            phoneVerifiedAt: new Date(),
            patient: {
              create: {
                givenName: 'Faiza',
                familyName: 'Rehman',
                gender: Gender.female,
                dob: new Date('1994-08-15'),
                identifiers: {
                  create: [
                    {
                      idType: 'cnic',
                      system: 'PK-CNIC',
                      value: `42101-${testRunId.padStart(7, '1')}-3`,
                      verifiedStatus: 'verified',
                      verifiedAt: new Date(),
                    },
                  ],
                },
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
            emailVerifiedAt: new Date(),
            phoneVerifiedAt: new Date(),
            patient: {
              create: {
                givenName: 'Kamran',
                familyName: 'Ali',
                gender: Gender.male,
                dob: new Date('1990-02-28'),
                identifiers: {
                  create: [
                    {
                      idType: 'cnic',
                      system: 'PK-CNIC',
                      value: `42102-${testRunId.padStart(7, '2')}-5`,
                      verifiedStatus: 'verified',
                      verifiedAt: new Date(),
                    },
                  ],
                },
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

    // 4. Seed Practitioner
    const userDoc = await prisma.user.create({
      data: {
        email: doctorEmail,
        phone: doctorPhone,
        passwordHash,
        role: UserRole.practitioner,
        status: UserStatus.active,
        nationalityCode: 'PK',
        practitioner: {
          create: {
            givenName: 'Zahid',
            familyName: 'Hussain',
            gender: Gender.male,
            registrationNumber: `PMC-${testRunId}`,
            registrationAuthority: 'PMDC',
            category: PractitionerCategory.general_physician,
            verificationStatus: ApprovalStatus.approved,
          },
        },
      },
      include: { practitioner: true },
    });
    doctorUserId = userDoc.id;
    practitionerId = userDoc.practitioner!.id;

    // 5. Log in all 3 actors to acquire tokens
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
  });

  afterAll(async () => {
    try {
      const patientIds = [patientAId, patientBId].filter(Boolean);
      const userIds = [userAId, userBId, doctorUserId].filter(Boolean);

      if (patientIds.length > 0) {
        await prisma.withContext(
          { isAdmin: true, systemContext: true, identityCorrection: true },
          async (tx) => {
            await tx.patientEmbedding.deleteMany({ where: { patientId: { in: patientIds } } });
            await tx.consent.deleteMany({ where: { patientId: { in: patientIds } } });
            await tx.patientIdentifier.deleteMany({ where: { patientId: { in: patientIds } } });
            await tx.patient.deleteMany({ where: { id: { in: patientIds } } });
          },
        );
      }

      if (practitionerId) {
        await prisma.practitioner.deleteMany({ where: { id: practitionerId } });
      }

      if (userIds.length > 0) {
        await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
        await prisma.user.deleteMany({ where: { id: { in: userIds } } });
      }
    } catch {
      // Best-effort cleanup (audit_log is protected by append-only database triggers)
    } finally {
      await app.close();
    }
  });

  // ============================================================================
  // 1. GRANT CONSENT
  // ============================================================================

  describe('POST /v1/consents -> Grant Consent', () => {
    it('should grant valid consent to an individual practitioner', async () => {
      const futureDate = new Date(Date.now() + 86400000 * 60).toISOString();

      const res = await request(app.getHttpServer())
        .post('/v1/consents')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          granteeType: ConsentGranteeType.practitioner,
          granteeId: practitionerId,
          dataType: ConsentDataType.all,
          purpose: ConsentPurpose.treatment,
          periodEnd: futureDate,
          notes: 'Consent granted to Dr. Zahid Hussain for clinical consultation',
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.patientId).toBe(patientAId);
      expect(res.body.data.granteeType).toBe(ConsentGranteeType.practitioner);
      expect(res.body.data.granteeId).toBe(practitionerId);
      expect(res.body.data.status).toBe(ConsentStatus.active);
      expect(res.body.data.dataType).toBe(ConsentDataType.all);
      expect(res.body.data.purpose).toBe(ConsentPurpose.treatment);

      activePractitionerConsentId = res.body.data.id;
    });

    it('should grant valid consent to an organization', async () => {
      const futureDate = new Date(Date.now() + 86400000 * 90).toISOString();

      const res = await request(app.getHttpServer())
        .post('/v1/consents')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          granteeType: ConsentGranteeType.organization,
          granteeId: SYSTEM_ORGANIZATION_ID,
          dataType: ConsentDataType.vitals,
          purpose: ConsentPurpose.care_coordination,
          periodEnd: futureDate,
        })
        .expect(201);

      expect(res.body.success).toBe(true);
      expect(res.body.data.patientId).toBe(patientAId);
      expect(res.body.data.granteeType).toBe(ConsentGranteeType.organization);
      expect(res.body.data.granteeId).toBe(SYSTEM_ORGANIZATION_ID);
      expect(res.body.data.status).toBe(ConsentStatus.active);

      activeOrgConsentId = res.body.data.id;
    });

    it('should reject consent grant if periodEnd is in the past', async () => {
      const pastDate = new Date(Date.now() - 86400000).toISOString();

      const res = await request(app.getHttpServer())
        .post('/v1/consents')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          granteeType: ConsentGranteeType.practitioner,
          granteeId: practitionerId,
          dataType: ConsentDataType.all,
          purpose: ConsentPurpose.treatment,
          periodEnd: pastDate,
        })
        .expect(400);

      expect(res.body.message).toContain('periodEnd must be in the future');
    });

    it('should reject consent grant if periodEnd is before periodStart', async () => {
      const startDate = new Date(Date.now() + 86400000 * 10).toISOString();
      const endDate = new Date(Date.now() + 86400000 * 5).toISOString();

      const res = await request(app.getHttpServer())
        .post('/v1/consents')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          granteeType: ConsentGranteeType.practitioner,
          granteeId: practitionerId,
          dataType: ConsentDataType.all,
          purpose: ConsentPurpose.treatment,
          periodStart: startDate,
          periodEnd: endDate,
        })
        .expect(400);

      expect(res.body.message).toContain('periodEnd cannot be earlier than periodStart');
    });

    it('should reject consent grant if granteeId is not a valid UUID', async () => {
      const futureDate = new Date(Date.now() + 86400000 * 30).toISOString();

      const res = await request(app.getHttpServer())
        .post('/v1/consents')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          granteeType: ConsentGranteeType.practitioner,
          granteeId: 'not-a-valid-uuid',
          dataType: ConsentDataType.all,
          purpose: ConsentPurpose.treatment,
          periodEnd: futureDate,
        })
        .expect(400);

      expect(res.body.message).toContain('granteeId must be a valid UUID');
    });

    it('should reject consent grant if target practitioner does not exist', async () => {
      const nonExistentUuid = '00000000-0000-4000-8000-999999999999';
      const futureDate = new Date(Date.now() + 86400000 * 30).toISOString();

      const res = await request(app.getHttpServer())
        .post('/v1/consents')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          granteeType: ConsentGranteeType.practitioner,
          granteeId: nonExistentUuid,
          dataType: ConsentDataType.all,
          purpose: ConsentPurpose.treatment,
          periodEnd: futureDate,
        })
        .expect(404);

      expect(res.body.message).toContain('Practitioner grantee not found');
    });
  });

  // ============================================================================
  // 2. LIST MY CONSENTS (Patient)
  // ============================================================================

  describe('GET /v1/consents/me -> List My Consents', () => {
    it('should list all consents granted by current patient with pagination', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/consents/me?page=1&limit=10')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(2);
      expect(res.body.meta).toEqual(
        expect.objectContaining({
          page: 1,
          limit: 10,
          total: expect.any(Number),
        }),
      );

      // Verify grantee details enrichment
      const pracConsent = res.body.data.find((c: any) => c.id === activePractitionerConsentId);
      expect(pracConsent).toBeDefined();
      expect(pracConsent.grantee).toBeDefined();
      expect(pracConsent.grantee.name).toContain('Zahid Hussain');
    });

    it('should filter consents by status=active', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/consents/me?status=active')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.every((c: any) => c.status === ConsentStatus.active)).toBe(true);
    });

    it('should filter consents by granteeType=organization', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/consents/me?granteeType=organization')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(
        res.body.data.every((c: any) => c.granteeType === ConsentGranteeType.organization),
      ).toBe(true);
    });
  });

  // ============================================================================
  // 3. WITHDRAW CONSENT
  // ============================================================================

  describe('POST /v1/consents/:id/withdraw -> Withdraw Consent', () => {
    it('should allow patient to withdraw their own active consent', async () => {
      const res = await request(app.getHttpServer())
        .post(`/v1/consents/${activeOrgConsentId}/withdraw`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ withdrawnReason: 'Consultation ended' })
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.id).toBe(activeOrgConsentId);
      expect(res.body.data.status).toBe(ConsentStatus.withdrawn);
      expect(res.body.data.withdrawnReason).toBe('Consultation ended');
      expect(res.body.data.withdrawnAt).toBeDefined();
    });

    it('should reject withdrawing a consent that is already withdrawn', async () => {
      const res = await request(app.getHttpServer())
        .post(`/v1/consents/${activeOrgConsentId}/withdraw`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({})
        .expect(400);

      expect(res.body.message).toContain('Only active consents can be withdrawn');
    });

    it('should reject withdrawing a consent belonging to another patient (Patient B -> Consent A)', async () => {
      const res = await request(app.getHttpServer())
        .post(`/v1/consents/${activePractitionerConsentId}/withdraw`)
        .set('Authorization', `Bearer ${tokenB}`)
        .send({})
        .expect(403);

      expect(res.body.message).toContain('You do not have permission to withdraw');
    });

    it('should return 404 for non-existent consent UUID', async () => {
      const nonExistentId = '00000000-0000-4000-8000-999999999999';

      await request(app.getHttpServer())
        .post(`/v1/consents/${nonExistentId}/withdraw`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({})
        .expect(404);
    });
  });

  // ============================================================================
  // 4. LIST RECEIVED CONSENTS (Practitioner)
  // ============================================================================

  describe('GET /v1/consents/received -> List Received Consents', () => {
    it('should allow practitioner to see consents where they are the grantee', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/consents/received?page=1&limit=10')
        .set('Authorization', `Bearer ${tokenDoctor}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      const consentItem = res.body.data.find((c: any) => c.id === activePractitionerConsentId);
      expect(consentItem).toBeDefined();
      expect(consentItem.granteeId).toBe(practitionerId);
      expect(consentItem.patient).toBeDefined();
      expect(consentItem.patient.givenName).toBe('Faiza');
    });

    it('should reject patient from accessing received consents endpoint', async () => {
      await request(app.getHttpServer())
        .get('/v1/consents/received')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(403);
    });
  });

  // ============================================================================
  // 5. PATIENT ACCESS LOGS
  // ============================================================================

  describe('GET /v1/access-log/me & /v1/consents/access-log/me', () => {
    it('GET /v1/access-log/me -> should return audit logs for current patient', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/access-log/me?page=1&limit=10')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data.length).toBeGreaterThanOrEqual(1);

      // Verify that consent.grant action is present in access log
      const grantAction = res.body.data.find((log: any) => log.actionCode === 'consent.grant');
      expect(grantAction).toBeDefined();
      expect(grantAction.resourceType).toBe('Consent');
    });

    it('GET /v1/consents/access-log/me -> should return 404 after duplicate alias removal', async () => {
      await request(app.getHttpServer())
        .get('/v1/consents/access-log/me')
        .set('Authorization', `Bearer ${tokenA}`)
        .expect(404);
    });
  });

  // ============================================================================
  // 6. MULTI-TENANT ISOLATION & ZERO-TRUST BOUNDARIES
  // ============================================================================

  describe('Multi-Tenant Data Isolation (RLS)', () => {
    it('Patient B should NOT see Patient A consents in GET /v1/consents/me', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/consents/me')
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.some((c: any) => c.patientId === patientAId)).toBe(false);
      expect(res.body.data.some((c: any) => c.id === activePractitionerConsentId)).toBe(false);
    });

    it('Patient B should NOT see Patient A access logs in GET /v1/access-log/me', async () => {
      const res = await request(app.getHttpServer())
        .get('/v1/access-log/me')
        .set('Authorization', `Bearer ${tokenB}`)
        .expect(200);

      expect(res.body.success).toBe(true);
      expect(res.body.data.some((l: any) => l.patientId === patientAId)).toBe(false);
    });

    it('Unauthenticated requests should be rejected with 401 Unauthorized', async () => {
      await request(app.getHttpServer()).get('/v1/consents/me').expect(401);
      await request(app.getHttpServer()).post('/v1/consents').expect(401);
      await request(app.getHttpServer()).get('/v1/access-log/me').expect(401);
    });
  });

  // ============================================================================
  // 7. INTERNAL CONSENT SERVICE EVALUATION
  // ============================================================================

  describe('ConsentService.hasActiveConsent() & getAuthorizedPatientIds()', () => {
    it('should return true for active consent matching data type and purpose', async () => {
      const hasConsent = await consentService.hasActiveConsent({
        patientId: patientAId,
        granteeType: ConsentGranteeType.practitioner,
        granteeId: practitionerId,
        dataType: ConsentDataType.vitals,
        purpose: ConsentPurpose.treatment,
        audit: false,
      });

      expect(hasConsent).toBe(true);
    });

    it('should return false for withdrawn consent', async () => {
      const hasConsent = await consentService.hasActiveConsent({
        patientId: patientAId,
        granteeType: ConsentGranteeType.organization,
        granteeId: SYSTEM_ORGANIZATION_ID,
        dataType: ConsentDataType.vitals,
        purpose: ConsentPurpose.care_coordination,
        audit: false,
      });

      expect(hasConsent).toBe(false);
    });

    it('should return false for mismatched medical purpose', async () => {
      const hasConsent = await consentService.hasActiveConsent({
        patientId: patientAId,
        granteeType: ConsentGranteeType.practitioner,
        granteeId: practitionerId,
        dataType: ConsentDataType.vitals,
        purpose: ConsentPurpose.emergency_access,
        audit: false,
      });

      expect(hasConsent).toBe(false);
    });

    it('should return patientId in getAuthorizedPatientIds() for active practitioner grantee', async () => {
      const patientIds = await consentService.getAuthorizedPatientIds(
        ConsentGranteeType.practitioner,
        practitionerId,
        ConsentDataType.all,
      );

      expect(patientIds).toContain(patientAId);
    });
  });

  // ============================================================================
  // 9. AUDIT LOG IMMUTABILITY ENFORCEMENT (Task 17 / Finding T-01)
  // ============================================================================

  describe('Audit Log Immutability (Database Trigger & RLS)', () => {
    it('should reject UPDATE operations on audit_log table via database trigger/RLS', async () => {
      const logEntry = await prisma.withContext({ isAdmin: true }, (tx) =>
        tx.auditLog.findFirst({
          where: { patientId: patientAId },
        }),
      );
      expect(logEntry).toBeDefined();

      await expect(
        prisma.withContext({ isAdmin: true }, (tx) =>
          tx.auditLog.update({
            where: { id: logEntry!.id },
            data: { actionCode: 'tampered.code' },
          }),
        ),
      ).rejects.toThrow(/permission denied|append-only|42501|No record was found for an update/i);
    });

    it('should reject DELETE operations on audit_log table via database trigger/RLS', async () => {
      const logEntry = await prisma.withContext({ isAdmin: true }, (tx) =>
        tx.auditLog.findFirst({
          where: { patientId: patientAId },
        }),
      );
      expect(logEntry).toBeDefined();

      await expect(
        prisma.withContext({ isAdmin: true }, (tx) =>
          tx.auditLog.delete({
            where: { id: logEntry!.id },
          }),
        ),
      ).rejects.toThrow(/permission denied|append-only|42501|No record was found for a delete/i);
    });
  });
});
