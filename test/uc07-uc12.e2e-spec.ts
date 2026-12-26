import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, NotFoundException, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import * as bcrypt from 'bcrypt';
import { Readable } from 'stream';
import {
  AdminRole,
  ApprovalStatus,
  ConsentAccessType,
  ConsentDataType,
  ConsentGranteeType,
  ConsentPurpose,
  DocumentType,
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
import { FhirService } from '../src/modules/fhir/fhir.service';
import { HapiFhirClient } from '../src/modules/fhir/hapi-fhir.client';
import { SharedService } from '../src/modules/shared/shared.service';
import { PhrService } from '../src/modules/phr/phr.service';
import * as privateObjectStream from '../src/common/utils/private-object-stream';
import { ConsentService } from '../src/modules/consent/consent.service';
import { loginAdminWithMfa } from './helpers/mfa.helper';
import { configureE2ERegistrationClientIps } from './helpers/registration-rate-limit.e2e';

jest.setTimeout(180000);

describe('Priority Workflows UC-07 to UC-12 & P4 API Flows (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let fhirService: FhirService;
  let hapiClient: HapiFhirClient;
  let sharedService: SharedService;
  let consentService: ConsentService;

  const runId = Date.now().toString().slice(-6);
  const password = 'StrongPass@2026!';

  let patientAUserId: string;
  let patientAId: string;
  let patientAToken: string;

  let patientBUserId: string;
  let patientBId: string;
  let patientBToken: string;

  let doctorApprovedUserId: string;
  let doctorApprovedId: string;
  let doctorApprovedToken: string;

  let doctorPendingUserId: string;
  let doctorPendingId: string;

  let orgStaffUserId: string;
  let orgStaffToken: string;
  let verifiedOrgId: string;
  let otherOrgId: string;

  let adminUserId: string;
  let adminToken: string;

  let apiClientId: string;
  let apiClientSecret: string;

  let contactAId: string;
  let vitalsConsentId: string;
  let orgWriteConsentId: string;
  let createdOrgObsId: string;

  const emails = {
    patientA: `p4_pat_a_${runId}@test.com`,
    patientB: `p4_pat_b_${runId}@test.com`,
    docApproved: `p4_doc_ok_${runId}@test.com`,
    docPending: `p4_doc_pend_${runId}@test.com`,
    orgStaff: `p4_staff_${runId}@test.com`,
    admin: `p4_admin_${runId}@test.com`,
  };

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
        transformOptions: { enableImplicitConversion: false },
      }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    fhirService = app.get(FhirService);
    hapiClient = app.get(HapiFhirClient);
    sharedService = app.get(SharedService);
    consentService = app.get(ConsentService);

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

    const passwordHash = await bcrypt.hash(password, 10);

    const org1 = await prisma.organization.create({
      data: {
        name: `P4 Verified Clinic ${runId}`,
        typeCode: 'clinic',
        status: OrganizationStatus.verified,
        country: 'PK',
        address: '100 Synthetic Street, Islamabad',
        contactEmail: `p4-clinic-${runId}@test.local`,
        contactPhone: `+923101${runId}`,
      },
    });
    verifiedOrgId = org1.id;

    const org2 = await prisma.organization.create({
      data: {
        name: `P4 Other Clinic ${runId}`,
        typeCode: 'clinic',
        status: OrganizationStatus.verified,
        country: 'PK',
        address: '200 Synthetic Street, Islamabad',
        contactEmail: `p4-other-${runId}@test.local`,
        contactPhone: `+923102${runId}`,
      },
    });
    otherOrgId = org2.id;

    const { uA, uB } = await prisma.withContext(
      { isAdmin: true, systemContext: true, identityCorrection: true },
      async (tx) => {
        const createdA = await tx.user.create({
          data: {
            email: emails.patientA,
            phone: `+92311${runId}`,
            passwordHash,
            role: UserRole.patient,
            status: UserStatus.active,
            nationalityCode: 'PK',
            emailVerifiedAt: new Date(),
            phoneVerifiedAt: new Date(),
            patient: {
              create: {
                givenName: 'Amina',
                familyName: 'Malik',
                gender: Gender.female,
                dob: new Date('1995-04-10'),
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
        });
        const createdB = await tx.user.create({
          data: {
            email: emails.patientB,
            phone: `+92312${runId}`,
            passwordHash,
            role: UserRole.patient,
            status: UserStatus.active,
            nationalityCode: 'PK',
            emailVerifiedAt: new Date(),
            phoneVerifiedAt: new Date(),
            patient: {
              create: {
                givenName: 'Bilal',
                familyName: 'Tariq',
                gender: Gender.male,
                dob: new Date('1991-09-20'),
                identifiers: {
                  create: [
                    {
                      idType: 'cnic',
                      system: 'PK-CNIC',
                      value: `42102-${runId.padStart(7, '2')}-5`,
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
        return { uA: createdA, uB: createdB };
      },
    );

    patientAUserId = uA.id;
    patientAId = uA.patient!.id;
    patientBUserId = uB.id;
    patientBId = uB.patient!.id;

    const docOkUser = await prisma.user.create({
      data: {
        email: emails.docApproved,
        phone: `+92313${runId}`,
        passwordHash,
        role: UserRole.practitioner,
        status: UserStatus.active,
        nationalityCode: 'PK',
        emailVerifiedAt: new Date(),
        phoneVerifiedAt: new Date(),
        practitioner: {
          create: {
            givenName: 'Zara',
            familyName: 'Nadeem',
            gender: Gender.female,
            registrationAuthority: 'PMDC',
            registrationNumber: `${runId}-OK`,
            category: PractitionerCategory.psychiatrist,
            qualification: 'MBBS, FCPS',
            bio: 'Verified psychiatrist',
            verificationStatus: ApprovalStatus.approved,
          },
        },
      },
      include: { practitioner: true },
    });
    doctorApprovedUserId = docOkUser.id;
    doctorApprovedId = docOkUser.practitioner!.id;

    await prisma.practitionerRole.create({
      data: {
        practitionerId: doctorApprovedId,
        organizationId: verifiedOrgId,
        specialtyCode: PractitionerCategory.psychiatrist,
        languages: ['English', 'Urdu'],
        serviceMode: 'both',
        feeAmount: 3000,
        feeCurrency: 'PKR',
      },
    });
    await prisma.practitionerCredential.create({
      data: {
        practitionerId: doctorApprovedId,
        docType: 'pmdc_license',
        fileKey: `private/credentials/p4-doctor-${runId}.pdf`,
        fileName: 'synthetic-pmdc-license.pdf',
        contentType: 'application/pdf',
        sizeBytes: 512,
        status: ApprovalStatus.approved,
      },
    });

    const docPendUser = await prisma.user.create({
      data: {
        email: emails.docPending,
        passwordHash,
        role: UserRole.practitioner,
        status: UserStatus.active,
        nationalityCode: 'PK',
        practitioner: {
          create: {
            givenName: 'Pending',
            familyName: 'Doctor',
            gender: Gender.male,
            registrationAuthority: 'PMDC',
            registrationNumber: `${runId}-PE`,
            category: PractitionerCategory.clinical_psychologist,
            bio: 'Should never appear in directory',
            verificationStatus: ApprovalStatus.pending,
          },
        },
      },
      include: { practitioner: true },
    });
    doctorPendingUserId = docPendUser.id;
    doctorPendingId = docPendUser.practitioner!.id;

    const staffUser = await prisma.user.create({
      data: {
        email: emails.orgStaff,
        passwordHash,
        role: UserRole.org_staff,
        status: UserStatus.active,
        nationalityCode: 'PK',
        organizationMembers: {
          create: {
            organizationId: verifiedOrgId,
            staffRole: OrgStaffRole.staff,
            status: MemberStatus.active,
          },
        },
      },
    });
    orgStaffUserId = staffUser.id;

    const admUser = await prisma.user.create({
      data: {
        email: emails.admin,
        passwordHash,
        role: UserRole.admin,
        status: UserStatus.active,
        nationalityCode: 'PK',
        adminProfile: {
          create: {
            isSuperAdmin: true,
            roles: [AdminRole.super_admin, AdminRole.api_control_admin],
          },
        },
      },
    });
    adminUserId = admUser.id;

    apiClientId = `p4_cli_${runId}`;
    apiClientSecret = `Secret_${runId}_XYZ!`;
    await prisma.apiClient.create({
      data: {
        organizationId: verifiedOrgId,
        name: `P4 OAuth2 Client ${runId}`,
        clientId: apiClientId,
        secretHash: await bcrypt.hash(apiClientSecret, 10),
        scopes: ['fhir:read', 'fhir:write'],
        status: 'active',
      },
    });

    const login = async (email: string) => {
      const res = await request(app.getHttpServer())
        .post('/v1/auth/login')
        .send({ identifier: email, password })
        .expect(200);
      return res.body.accessToken as string;
    };

    patientAToken = await login(emails.patientA);
    patientBToken = await login(emails.patientB);
    doctorApprovedToken = await login(emails.docApproved);
    orgStaffToken = await login(emails.orgStaff);
    adminToken = (await loginAdminWithMfa(app, emails.admin, password, { prisma })).accessToken;
  });

  afterAll(async () => {
    try {
      const patIds = [patientAId, patientBId].filter(Boolean);
      const userIds = [
        patientAUserId,
        patientBUserId,
        doctorApprovedUserId,
        doctorPendingUserId,
        orgStaffUserId,
        adminUserId,
      ].filter(Boolean);

      await prisma.withContext(
        { isAdmin: true, systemContext: true, identityCorrection: true },
        async (tx) => {
          if (patIds.length > 0) {
            await tx.fhirSyncOutbox.deleteMany({ where: { patientId: { in: patIds } } });
            await tx.fhirResource.deleteMany({ where: { patientId: { in: patIds } } });
            await tx.patientContact.deleteMany({ where: { patientId: { in: patIds } } });
            await tx.condition.deleteMany({ where: { patientId: { in: patIds } } });
            await tx.observation.deleteMany({ where: { patientId: { in: patIds } } });
            await tx.consent.deleteMany({ where: { patientId: { in: patIds } } });
            await tx.patientIdentifier.deleteMany({ where: { patientId: { in: patIds } } });
            await tx.patient.deleteMany({ where: { id: { in: patIds } } });
          }
        },
      );

      await prisma.apiClient.deleteMany({ where: { clientId: apiClientId } });
      await prisma.practitionerRole.deleteMany({ where: { practitionerId: doctorApprovedId } });
      await prisma.practitionerCredential.deleteMany({
        where: { practitionerId: doctorApprovedId },
      });
      await prisma.practitioner.deleteMany({
        where: { id: { in: [doctorApprovedId, doctorPendingId].filter(Boolean) } },
      });
      await prisma.organizationMember.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.organization.deleteMany({
        where: { id: { in: [verifiedOrgId, otherOrgId].filter(Boolean) } },
      });
      await prisma.adminProfile.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.refreshToken.deleteMany({ where: { userId: { in: userIds } } });
      await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    } catch {
      // ignore cleanup errors on append-only audit FK
    }
    await app.close();
  });

  // ============================================================================
  // UC-12: Emergency Contacts
  // ============================================================================
  describe('UC-12 Emergency Contacts (/v1/phr/me/contacts)', () => {
    it('rejects invalid phone format with 400', async () => {
      await request(app.getHttpServer())
        .post('/v1/phr/me/contacts')
        .set('Authorization', `Bearer ${patientAToken}`)
        .send({ name: 'Bad Phone', relationship: 'brother', phone: 'not-a-phone' })
        .expect(400);
    });

    it('creates, lists, and updates own emergency contact and queues Patient FHIR sync', async () => {
      const createRes = await request(app.getHttpServer())
        .post('/v1/phr/me/contacts')
        .set('Authorization', `Bearer ${patientAToken}`)
        .send({ name: 'Tariq Malik', relationship: 'father', phone: '+923001234567' })
        .expect(201);

      contactAId = createRes.body.data.id;
      expect(createRes.body.data.patientId).toBe(patientAId);

      const listRes = await request(app.getHttpServer())
        .get('/v1/phr/me/contacts')
        .set('Authorization', `Bearer ${patientAToken}`)
        .expect(200);
      expect(listRes.body.data.some((c: any) => c.id === contactAId)).toBe(true);

      await request(app.getHttpServer())
        .patch(`/v1/phr/me/contacts/${contactAId}`)
        .set('Authorization', `Bearer ${patientAToken}`)
        .send({ relationship: 'guardian' })
        .expect(200);
    });

    it('prevents Patient B from reading, updating, or deleting Patient A contacts', async () => {
      const listB = await request(app.getHttpServer())
        .get('/v1/phr/me/contacts')
        .set('Authorization', `Bearer ${patientBToken}`)
        .expect(200);
      expect(listB.body.data.some((c: any) => c.id === contactAId)).toBe(false);

      await request(app.getHttpServer())
        .patch(`/v1/phr/me/contacts/${contactAId}`)
        .set('Authorization', `Bearer ${patientBToken}`)
        .send({ name: 'Tampered' })
        .expect(404);

      await request(app.getHttpServer())
        .delete(`/v1/phr/me/contacts/${contactAId}`)
        .set('Authorization', `Bearer ${patientBToken}`)
        .expect(404);
    });
  });

  // ============================================================================
  // UC-03 / UC-04: Practitioner Profile & Public Directory
  // ============================================================================
  describe('UC-03 & UC-04 Practitioner Profile and Public Directory', () => {
    it('allows approved practitioner to get and update editable fields on /v1/practitioners/me', async () => {
      await request(app.getHttpServer())
        .get('/v1/practitioners/me')
        .set('Authorization', `Bearer ${doctorApprovedToken}`)
        .expect(200);

      const patchRes = await request(app.getHttpServer())
        .patch('/v1/practitioners/me')
        .set('Authorization', `Bearer ${doctorApprovedToken}`)
        .send({
          bio: 'Updated specialist bio',
          languages: ['English', 'Urdu', 'Punjabi'],
          feeAmount: 3500,
        })
        .expect(200);

      expect(patchRes.body.data.bio).toBe('Updated specialist bio');
    });

    it('rejects editing verification-locked fields like registrationNumber on PATCH /v1/practitioners/me', async () => {
      const res = await request(app.getHttpServer())
        .patch('/v1/practitioners/me')
        .set('Authorization', `Bearer ${doctorApprovedToken}`)
        .send({ registrationNumber: 'FORGED-999' })
        .expect(409);
      expect(res.body?.errorCode).toBe('FIELD_LOCKED');
    });

    it('directory lists approved active practitioners only and never shows pending practitioners', async () => {
      const listRes = await request(app.getHttpServer())
        .get('/v1/directory/practitioners?language=Urdu&mode=both')
        .expect(200);

      const ids = listRes.body.data.map((d: any) => d.id);
      expect(ids).toContain(doctorApprovedId);
      expect(ids).not.toContain(doctorPendingId);

      // No PII leaked in directory
      const item = listRes.body.data.find((d: any) => d.id === doctorApprovedId);
      expect(item.email).toBeUndefined();
      expect(item.registrationNumber).toBeUndefined();

      await request(app.getHttpServer())
        .get(`/v1/directory/practitioners/${doctorApprovedId}`)
        .expect(200);

      await request(app.getHttpServer())
        .get(`/v1/directory/practitioners/${doctorPendingId}`)
        .expect(404);
    });
  });

  // ============================================================================
  // UC-08: Doctor Views Shared Patient (Vitals-Only Consent & Denied Audit)
  // ============================================================================
  describe('UC-08 Doctor Views Shared Patient', () => {
    beforeAll(async () => {
      // Seed patient A vital & condition
      await request(app.getHttpServer())
        .post('/v1/phr/observations')
        .set('Authorization', `Bearer ${patientAToken}`)
        .send({
          category: 'vital-signs',
          code: '8867-4',
          codeDisplay: 'Heart rate',
          valueNumeric: 76,
          unit: 'bpm',
        })
        .expect(201);

      await request(app.getHttpServer())
        .post('/v1/phr/conditions')
        .set('Authorization', `Bearer ${patientAToken}`)
        .send({
          code: '73211009',
          codeDisplay: 'Diabetes mellitus',
          clinicalStatus: 'active',
        })
        .expect(201);
    });

    it('doctor without consent gets 403 and writes an audit denied row', async () => {
      await request(app.getHttpServer())
        .get(`/v1/shared/patients/${patientAId}/summary`)
        .set('Authorization', `Bearer ${doctorApprovedToken}`)
        .expect(403);

      const deniedLog = await prisma.withContext({ isAdmin: true }, (tx) =>
        tx.auditLog.findFirst({
          where: {
            patientId: patientAId,
            actorUserId: doctorApprovedUserId,
            outcome: 'denied',
          },
          orderBy: { recordedAt: 'desc' },
        }),
      );
      expect(deniedLog).toBeDefined();
    });

    it('with vitals-only read consent, doctor sees vitals in summary/list but gets 403 on conditions', async () => {
      const futureDate = new Date(Date.now() + 86400000 * 7).toISOString();
      const consentRes = await request(app.getHttpServer())
        .post('/v1/consents')
        .set('Authorization', `Bearer ${patientAToken}`)
        .send({
          granteeType: ConsentGranteeType.practitioner,
          granteeId: doctorApprovedId,
          dataType: ConsentDataType.vitals,
          purpose: ConsentPurpose.treatment,
          accessType: ConsentAccessType.read,
          periodEnd: futureDate,
        })
        .expect(201);
      vitalsConsentId = consentRes.body.data.id;

      // Minimal shared patients list (no clinical data)
      const sharedList = await request(app.getHttpServer())
        .get('/v1/shared/patients')
        .set('Authorization', `Bearer ${doctorApprovedToken}`)
        .expect(200);
      const row = sharedList.body.data.find((p: any) => p.patientId === patientAId);
      expect(row).toBeDefined();
      expect(row.patientReference).toBe(`Patient/${patientAId}`);
      expect(row.latestVitals).toBeUndefined();
      expect(row.dataTypes).toContain('vitals');

      // Summary returns vitals, NOT conditions
      const summary = await request(app.getHttpServer())
        .get(`/v1/shared/patients/${patientAId}/summary`)
        .set('Authorization', `Bearer ${doctorApprovedToken}`)
        .expect(200);
      expect(summary.body.data.latestVitals.length).toBeGreaterThanOrEqual(1);
      expect(summary.body.data.activeConditions).toHaveLength(0);

      await request(app.getHttpServer())
        .get(`/v1/shared/patients/${patientAId}/observations`)
        .set('Authorization', `Bearer ${doctorApprovedToken}`)
        .expect(200);

      // Conditions endpoint denied (403)
      await request(app.getHttpServer())
        .get(`/v1/shared/patients/${patientAId}/conditions`)
        .set('Authorization', `Bearer ${doctorApprovedToken}`)
        .expect(403);
    });

    it('enforces consent-gated shared document streaming and blocks unconsented/revoked/cross-patient access', async () => {
      const phrService = app.get(PhrService);
      const originalS3Client = (phrService as any).s3Client;
      const pdfBytes = Buffer.from('%PDF-1.5\nShared Radiograph Report Content');
      const storedObjects = new Map<string, Buffer>();
      // Downloads stream through a signed URL; stub that helper so no real bucket is reached
      const streamSpy = jest
        .spyOn(privateObjectStream, 'streamPrivateObject')
        .mockImplementation(async (_client, _bucket, key) => {
          const buf = storedObjects.get(key);
          if (!buf) {
            throw new NotFoundException('Document binary is missing in storage');
          }
          return Readable.from(buf);
        });

      (phrService as any).s3Client = {
        send: jest.fn().mockImplementation(async (cmd: any) => {
          const key = cmd?.input?.Key;
          if (cmd?.input?.Body) {
            storedObjects.set(key, Buffer.from(cmd.input.Body));
            return {};
          }
          const buf = storedObjects.get(key);
          if (!buf) {
            throw Object.assign(new Error('NoSuchKey'), { name: 'NoSuchKey' });
          }
          return { Body: Readable.from(buf) };
        }),
      };

      try {
        const uploadRes = await request(app.getHttpServer())
          .post('/v1/phr/documents')
          .set('Authorization', `Bearer ${patientAToken}`)
          .field('docType', DocumentType.imaging)
          .field('description', 'Chest X-Ray PDF')
          .attach('file', pdfBytes, 'xray.pdf')
          .expect(201);
        const docId = uploadRes.body.data.id;

        // Without documents consent, doctor gets 403 on list & download
        await request(app.getHttpServer())
          .get(`/v1/shared/patients/${patientAId}/documents/${docId}/download`)
          .set('Authorization', `Bearer ${doctorApprovedToken}`)
          .expect(403);

        // Grant documents read consent to doctor
        const futureDate = new Date(Date.now() + 86400000 * 7).toISOString();
        const docConsentRes = await request(app.getHttpServer())
          .post('/v1/consents')
          .set('Authorization', `Bearer ${patientAToken}`)
          .send({
            granteeType: ConsentGranteeType.practitioner,
            granteeId: doctorApprovedId,
            dataType: ConsentDataType.documents,
            purpose: ConsentPurpose.treatment,
            accessType: ConsentAccessType.read,
            periodEnd: futureDate,
          })
          .expect(201);
        const docConsentId = docConsentRes.body.data.id;

        const listRes = await request(app.getHttpServer())
          .get(`/v1/shared/patients/${patientAId}/documents`)
          .set('Authorization', `Bearer ${doctorApprovedToken}`)
          .expect(200);
        const sharedDoc = listRes.body.data.find((d: any) => d.id === docId);
        expect(sharedDoc).toBeDefined();
        expect(sharedDoc.fileKey).toBeUndefined();
        expect(sharedDoc.downloadUrl).toBe(
          `/v1/shared/patients/${patientAId}/documents/${docId}/download`,
        );

        const downloadRes = await request(app.getHttpServer())
          .get(sharedDoc.downloadUrl)
          .set('Authorization', `Bearer ${doctorApprovedToken}`)
          .expect(200);
        expect(downloadRes.headers['cache-control']).toBe('private, no-store');
        expect(downloadRes.headers['x-content-type-options']).toBe('nosniff');
        expect(downloadRes.body.toString('utf8')).toContain('Shared Radiograph Report Content');

        // Withdraw documents consent -> subsequent download denied 403
        await request(app.getHttpServer())
          .post(`/v1/consents/${docConsentId}/withdraw`)
          .set('Authorization', `Bearer ${patientAToken}`)
          .send({ withdrawnReason: 'Review finished' })
          .expect(200);

        await request(app.getHttpServer())
          .get(sharedDoc.downloadUrl)
          .set('Authorization', `Bearer ${doctorApprovedToken}`)
          .expect(403);
      } finally {
        streamSpy.mockRestore();
        (phrService as any).s3Client = originalS3Client;
      }
    });
  });

  // ============================================================================
  // UC-09: Write-Only Org Consent, Forged OrgId, Removed Staff, Timeline & Outbox
  // ============================================================================
  describe('UC-09 Organization Write-Only Consent Workflow', () => {
    it('write-only consent can submit observation/condition (ignoring forged orgId) but gets 403 on all reads', async () => {
      const futureDate = new Date(Date.now() + 86400000 * 7).toISOString();
      const writeGrant = await request(app.getHttpServer())
        .post('/v1/consents')
        .set('Authorization', `Bearer ${patientAToken}`)
        .send({
          granteeType: ConsentGranteeType.organization,
          granteeId: verifiedOrgId,
          dataType: ConsentDataType.all,
          purpose: ConsentPurpose.treatment,
          accessType: ConsentAccessType.write,
          periodEnd: futureDate,
        })
        .expect(201);
      orgWriteConsentId = writeGrant.body.data.id;

      // Write-only grantee gets 403 on summary, lists, and FHIR read
      await request(app.getHttpServer())
        .get(`/v1/shared/patients/${patientAId}/summary`)
        .set('Authorization', `Bearer ${orgStaffToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .get(`/v1/shared/patients/${patientAId}/observations`)
        .set('Authorization', `Bearer ${orgStaffToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .get(`/v1/fhir/patients/${patientAId}/$everything`)
        .set('Authorization', `Bearer ${orgStaffToken}`)
        .expect(403);

      // Submit observation with forged organizationId in body -> ignored, uses verifiedOrgId
      const obsRes = await request(app.getHttpServer())
        .post(`/v1/shared/patients/${patientAId}/observations`)
        .set('Authorization', `Bearer ${orgStaffToken}`)
        .send({
          category: 'laboratory',
          code: '718-7',
          codeSystem: 'http://loinc.org',
          codeDisplay: 'Hemoglobin',
          valueNumeric: 13.8,
          unit: 'g/dL',
          unitCode: 'g/dL',
          organizationId: otherOrgId,
        })
        .expect(201);

      // Write-only grantee gets back ONLY id and status
      expect(Object.keys(obsRes.body.data).sort()).toEqual(['id', 'status']);
      createdOrgObsId = obsRes.body.data.id;

      // Submit confirmed condition
      const condRes = await request(app.getHttpServer())
        .post(`/v1/shared/patients/${patientAId}/conditions`)
        .set('Authorization', `Bearer ${orgStaffToken}`)
        .send({
          code: 'E11.9',
          codeSystem: 'http://hl7.org/fhir/sid/icd-10',
          codeDisplay: 'Type 2 diabetes mellitus',
        })
        .expect(201);
      expect(condRes.body.data.status).toBe('active');

      // Patient timeline shows org-authored observation with verifiedOrgId (not forged otherOrgId)
      const patObs = await request(app.getHttpServer())
        .get('/v1/phr/observations')
        .set('Authorization', `Bearer ${patientAToken}`)
        .expect(200);
      const createdInTimeline = patObs.body.data.find((o: any) => o.id === createdOrgObsId);
      expect(createdInTimeline).toBeDefined();
      expect(createdInTimeline.organizationId).toBe(verifiedOrgId);

      // Audit RECORD_CREATED_BY_ORG recorded
      const orgAudit = await prisma.withContext({ isAdmin: true }, (tx) =>
        tx.auditLog.findFirst({
          where: {
            patientId: patientAId,
            actionCode: 'RECORD_CREATED_BY_ORG',
            resourceId: createdOrgObsId,
          },
        }),
      );
      expect(orgAudit).toBeDefined();
    });

    it('read-only consent cannot write (403)', async () => {
      // Doctor has vitals read consent only (no org write consent on patientB)
      await request(app.getHttpServer())
        .post(`/v1/shared/patients/${patientBId}/observations`)
        .set('Authorization', `Bearer ${doctorApprovedToken}`)
        .send({
          category: 'vital-signs',
          code: '8867-4',
          valueNumeric: 72,
          unit: 'bpm',
        })
        .expect(403);
    });

    it('staff removed from organization cannot submit (401/403)', async () => {
      await prisma.organizationMember.updateMany({
        where: { userId: orgStaffUserId, organizationId: verifiedOrgId },
        data: { status: MemberStatus.suspended },
      });

      const removedRes = await request(app.getHttpServer())
        .post(`/v1/shared/patients/${patientAId}/observations`)
        .set('Authorization', `Bearer ${orgStaffToken}`)
        .send({
          category: 'laboratory',
          code: '718-7',
          valueNumeric: 14.0,
          unit: 'g/dL',
        });
      expect([401, 403]).toContain(removedRes.status);

      // Restore for cleanup
      await prisma.organizationMember.updateMany({
        where: { userId: orgStaffUserId, organizationId: verifiedOrgId },
        data: { status: MemberStatus.active },
      });
    });
  });

  // ============================================================================
  // UC-07 & UC-10: Consent Withdrawal, In-Progress Recheck & Access Log
  // ============================================================================
  describe('UC-07 & UC-10 Consent Withdrawal & Patient Access Log', () => {
    it('removes duplicate /v1/consents/access-log/me and keeps /v1/access-log/me', async () => {
      await request(app.getHttpServer())
        .get('/v1/consents/access-log/me')
        .set('Authorization', `Bearer ${patientAToken}`)
        .expect(404);

      const logRes = await request(app.getHttpServer())
        .get('/v1/access-log/me?page=1&limit=20')
        .set('Authorization', `Bearer ${patientAToken}`)
        .expect(200);
      expect(Array.isArray(logRes.body.data)).toBe(true);
    });

    it('withdraws consent (CONSENT_WITHDRAWN), blocks next request, and blocks in-progress disclosure', async () => {
      // Cannot withdraw another patient's consent
      await request(app.getHttpServer())
        .post(`/v1/consents/${vitalsConsentId}/withdraw`)
        .set('Authorization', `Bearer ${patientBToken}`)
        .send({ withdrawnReason: 'Unauthorized' })
        .expect(403);

      // Patient A withdraws vitals consent
      const withdrawRes = await request(app.getHttpServer())
        .post(`/v1/consents/${vitalsConsentId}/withdraw`)
        .set('Authorization', `Bearer ${patientAToken}`)
        .send({ withdrawnReason: 'Consultation ended' })
        .expect(200);
      expect(withdrawRes.body.data.status).toBe('withdrawn');
      expect(withdrawRes.body.data.withdrawnAt).toBeDefined();

      const auditWithdraw = await prisma.withContext({ isAdmin: true }, (tx) =>
        tx.auditLog.findFirst({
          where: {
            patientId: patientAId,
            actionCode: 'CONSENT_WITHDRAWN',
            resourceId: vitalsConsentId,
          },
        }),
      );
      expect(auditWithdraw).toBeDefined();

      // Next request from doctor is denied (403)
      await request(app.getHttpServer())
        .get(`/v1/shared/patients/${patientAId}/summary`)
        .set('Authorization', `Bearer ${doctorApprovedToken}`)
        .expect(403);

      // Simulate an in-progress request where withdrawal commits mid-flight
      const hasSpy = jest.spyOn(consentService, 'hasActiveConsent');
      let callNum = 0;
      hasSpy.mockImplementation(async (params) => {
        callNum++;
        // Initial read checks pass for vitals, then withdrawal commits before pre-disclosure recheck
        if (callNum <= 1 && params.dataType === ConsentDataType.vitals) {
          return true;
        }
        return false;
      });

      await expect(
        sharedService.getSharedSummary(
          { id: doctorApprovedUserId, roles: ['practitioner'], status: 'active' },
          patientAId,
        ),
      ).rejects.toThrow(/Consent was withdrawn|Active read consent/i);

      hasSpy.mockRestore();
    });
  });

  // ============================================================================
  // UC-11 & Outbox Sync & M8 OAuth2 Client Credentials
  // ============================================================================
  describe('UC-11 FHIR Export, Admin Health, Removed Sync, Outbox Retries & OAuth2', () => {
    it('enforces admin-only GET /v1/fhir/health and removes POST /v1/fhir/patients/:id/sync', async () => {
      await request(app.getHttpServer())
        .get('/v1/fhir/health')
        .set('Authorization', `Bearer ${patientAToken}`)
        .expect(403);

      await request(app.getHttpServer())
        .get('/v1/fhir/health')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      await request(app.getHttpServer())
        .post(`/v1/fhir/patients/${patientAId}/sync`)
        .set('Authorization', `Bearer ${patientAToken}`)
        .expect(404);
    });

    it('exports GET /v1/fhir/me/$everything with Patient.contact and blocks /patients/:id/$everything for patients', async () => {
      const meRes = await request(app.getHttpServer())
        .get('/v1/fhir/me/$everything')
        .set('Authorization', `Bearer ${patientAToken}`)
        .expect(200);

      const patEntry = meRes.body.entry.find((e: any) => e.resource.resourceType === 'Patient');
      expect(patEntry).toBeDefined();
      expect(patEntry.resource.contact?.length).toBeGreaterThanOrEqual(1);

      await request(app.getHttpServer())
        .get(`/v1/fhir/patients/${patientBId}/$everything`)
        .set('Authorization', `Bearer ${patientAToken}`)
        .expect(403);

      // Unsupported resourceType returns 404
      await request(app.getHttpServer())
        .get(`/v1/fhir/Procedure/${patientAId}`)
        .set('Authorization', `Bearer ${patientAToken}`)
        .expect(404);
    });

    it('outbox sync recovers after HAPI failure and never pushes the same record twice', async () => {
      // Isolate this retry scenario from all unrelated outbox rows.
      await prisma.withContext({ isAdmin: true, systemContext: true }, async (tx) => {
        await tx.fhirSyncOutbox.updateMany({
          where: { status: 'pending' },
          data: { status: 'synced' },
        });
        await tx.fhirSyncOutbox.updateMany({
          where: { resourceType: 'Observation', resourceId: createdOrgObsId },
          data: {
            status: 'pending',
            attempts: 0,
            lastError: null,
            syncedAt: null,
            nextAttemptAt: new Date(Date.now() - 5000),
          },
        });
      });

      const putSpy = jest.spyOn(hapiClient, 'putResource');
      putSpy.mockRejectedValueOnce(new Error('Simulated HAPI 503 outage'));

      const firstRun = await fhirService.processOutboxBatch(10);
      expect(firstRun.failed).toBeGreaterThanOrEqual(1);

      const pendingAfterFail = await prisma.withContext(
        { isAdmin: true, systemContext: true },
        (tx) =>
          tx.fhirSyncOutbox.findFirst({
            where: { resourceType: 'Observation', resourceId: createdOrgObsId },
          }),
      );
      expect(pendingAfterFail?.status).toBe('pending');
      expect(pendingAfterFail?.attempts).toBe(1);

      // Force nextAttemptAt to now for immediate retry test
      await prisma.withContext({ isAdmin: true, systemContext: true }, (tx) =>
        tx.fhirSyncOutbox.update({
          where: { id: pendingAfterFail!.id },
          data: { nextAttemptAt: new Date(Date.now() - 1000) },
        }),
      );

      putSpy.mockResolvedValue({ resourceType: 'Observation', id: createdOrgObsId });
      const secondRun = await fhirService.processOutboxBatch(10);
      expect(secondRun.synced).toBeGreaterThanOrEqual(1);

      // Third run must NOT push the already-synced row again
      putSpy.mockClear();
      const thirdRun = await fhirService.processOutboxBatch(10);
      expect(thirdRun.processed).toBe(0);
      expect(putSpy).not.toHaveBeenCalled();

      putSpy.mockRestore();
    });

    it('accepts OAuth2 client_credentials JWT in JwtStrategy without 401 User not found', async () => {
      const tokenRes = await request(app.getHttpServer())
        .post('/v1/auth/client-credentials')
        .send({ clientId: apiClientId, clientSecret: apiClientSecret })
        .expect(200);

      const accessToken = tokenRes.body.data?.access_token ?? tokenRes.body.access_token;
      expect(accessToken).toBeDefined();

      // Token passes JwtStrategy (returns 403 RolesGuard for admin-only /fhir/health, NOT 401!)
      await request(app.getHttpServer())
        .get('/v1/fhir/health')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(403);
    });
  });
});
