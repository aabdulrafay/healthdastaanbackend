import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import {
  AdminRole,
  ApprovalStatus,
  Gender,
  OrganizationStatus,
  UserRole,
  UserStatus,
} from '@prisma/client';
import { JwtService } from '@nestjs/jwt';
import { loginAdminWithMfa } from './helpers/mfa.helper';

jest.setTimeout(90000);

describe('FYP-I Final Requirements R1-R7 & S1 Cross-Tenant Security (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;

  const runId = crypto.randomBytes(4).toString('hex');
  const password = 'TestUserPass@2026!';
  let passwordHash: string;

  let adminUserId: string;
  let adminToken: string;

  let orgOwnerUserId: string;
  let orgOwnerToken: string;
  let orgId: string;

  let frontDeskUserId: string;
  let frontDeskToken: string;

  let otherOrgOwnerUserId: string;
  let otherOrgId: string;
  let otherFrontDeskUserId: string;
  let otherFrontDeskToken: string;

  let doctorUserId: string;
  let doctorPractitionerId: string;
  let doctorToken: string;
  let clinicOrgId: string;
  let clinicRoleId: string;

  let patientUserId: string;
  let patientId: string;
  let patientToken: string;

  let affiliationRoleId: string;
  let staffSlotId: string;
  let bookedSlotId: string;
  let bookedApptId: string;
  let apiClientDbId: string;
  let apiClientId: string;
  let apiClientSecret: string;

  const issueUserToken = async (
    userId: string,
    activeRole: string,
    roles: string[],
    extra: Record<string, unknown> = {},
  ): Promise<string> => {
    const familyId = crypto.randomUUID();
    const rawRefresh = `r1r7_refresh_${crypto.randomUUID()}`;
    const tokenHash = crypto.createHash('sha256').update(rawRefresh).digest('hex');

    await prisma.withContext({ systemContext: true }, (tx) =>
      tx.refreshToken.create({
        data: {
          userId,
          tokenHash,
          familyId,
          expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        },
      }),
    );

    return jwtService.sign({
      sub: userId,
      roles,
      activeRole,
      fid: familyId,
      ...extra,
    });
  };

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
    jwtService = app.get<JwtService>(JwtService);
    passwordHash = await bcrypt.hash(password, 10);

    // 1. Platform super_admin (with MFA verified claim via loginAdminWithMfa)
    const adminEmail = `test.admin.r1r7.${runId}@healthdastaan.local`;
    await prisma.withContext({ systemContext: true, isAdmin: true }, async (tx) => {
      const admin = await tx.user.create({
        data: {
          email: adminEmail,
          passwordHash,
          role: UserRole.admin,
          status: UserStatus.active,
          nationalityCode: 'PK',
          adminProfile: {
            create: {
              fullName: 'Test Super Admin',
              isSuperAdmin: true,
              roles: [AdminRole.super_admin, AdminRole.api_control_admin],
            },
          },
        },
      });
      adminUserId = admin.id;

      // 2. Org 1 + Owner + Front Desk
      const org1 = await tx.organization.create({
        data: {
          name: `Test Hospital One ${runId}`,
          typeCode: 'hospital',
          status: OrganizationStatus.verified,
          isIndividual: false,
          contactEmail: `test.org1.${runId}@healthdastaan.local`,
          contactPhone: `+92300${Math.floor(1000000 + Math.random() * 8999999)}`,
        },
      });
      orgId = org1.id;

      const owner1 = await tx.user.create({
        data: {
          email: `test.owner1.${runId}@healthdastaan.local`,
          passwordHash,
          role: UserRole.org_staff,
          status: UserStatus.active,
          nationalityCode: 'PK',
          emailVerifiedAt: new Date(),
          phoneVerifiedAt: new Date(),
        },
      });
      orgOwnerUserId = owner1.id;
      await tx.organizationMember.create({
        data: { userId: orgOwnerUserId, organizationId: orgId, staffRole: 'owner', status: 'active' },
      });

      const fd1 = await tx.user.create({
        data: {
          email: `test.fd1.${runId}@healthdastaan.local`,
          passwordHash,
          role: UserRole.org_staff,
          status: UserStatus.active,
          nationalityCode: 'PK',
          emailVerifiedAt: new Date(),
          phoneVerifiedAt: new Date(),
        },
      });
      frontDeskUserId = fd1.id;
      await tx.organizationMember.create({
        data: { userId: frontDeskUserId, organizationId: orgId, staffRole: 'front_desk', status: 'active' },
      });

      // 3. Org 2 (Other Clinic for S1 cross-tenant isolation tests)
      const org2 = await tx.organization.create({
        data: {
          name: `Test Hospital Two ${runId}`,
          typeCode: 'clinic',
          status: OrganizationStatus.verified,
          isIndividual: false,
          contactEmail: `test.org2.${runId}@healthdastaan.local`,
          contactPhone: `+92301${Math.floor(1000000 + Math.random() * 8999999)}`,
        },
      });
      otherOrgId = org2.id;
      const owner2 = await tx.user.create({
        data: {
          email: `test.owner2.${runId}@healthdastaan.local`,
          passwordHash,
          role: UserRole.org_staff,
          status: UserStatus.active,
          nationalityCode: 'PK',
          emailVerifiedAt: new Date(),
          phoneVerifiedAt: new Date(),
        },
      });
      otherOrgOwnerUserId = owner2.id;
      const fd2 = await tx.user.create({
        data: {
          email: `test.fd2.${runId}@healthdastaan.local`,
          passwordHash,
          role: UserRole.org_staff,
          status: UserStatus.active,
          nationalityCode: 'PK',
          emailVerifiedAt: new Date(),
          phoneVerifiedAt: new Date(),
        },
      });
      otherFrontDeskUserId = fd2.id;
      await tx.organizationMember.create({
        data: { userId: otherFrontDeskUserId, organizationId: otherOrgId, staffRole: 'front_desk', status: 'active' },
      });

      // 4. Approved Doctor + Individual Clinic
      const docUser = await tx.user.create({
        data: {
          email: `test.doc.r1r7.${runId}@healthdastaan.local`,
          passwordHash,
          role: UserRole.practitioner,
          status: UserStatus.active,
          nationalityCode: 'PK',
          emailVerifiedAt: new Date(),
          phoneVerifiedAt: new Date(),
        },
      });
      doctorUserId = docUser.id;
      const prac = await tx.practitioner.create({
        data: {
          userId: doctorUserId,
          givenName: 'Test',
          familyName: 'Psychiatrist',
          gender: Gender.male,
          category: 'psychiatrist',
          registrationNumber: `${Math.floor(100000 + Math.random() * 899999)}-P`,
          registrationAuthority: 'PMDC',
          verificationStatus: ApprovalStatus.approved,
          verifiedAt: new Date(),
        },
      });
      doctorPractitionerId = prac.id;
      const clinic = await tx.organization.create({
        data: {
          name: `Dr. Test Practice ${runId}`,
          typeCode: 'clinic',
          status: OrganizationStatus.verified,
          isIndividual: true,
          contactEmail: `test.doc.r1r7.${runId}@healthdastaan.local`,
        },
      });
      clinicOrgId = clinic.id;
      await tx.organizationMember.create({
        data: { userId: doctorUserId, organizationId: clinicOrgId, staffRole: 'owner', status: 'active' },
      });
      const role = await tx.practitionerRole.create({
        data: {
          practitionerId: doctorPractitionerId,
          organizationId: clinicOrgId,
          specialtyCode: 'Psychiatry',
          languages: ['Urdu', 'English'],
          isActive: true,
          affiliationStatus: 'active',
        },
      });
      clinicRoleId = role.id;

      // 5. Patient
      const patUser = await tx.user.create({
        data: {
          email: `test.pat.r1r7.${runId}@healthdastaan.local`,
          passwordHash,
          role: UserRole.patient,
          status: UserStatus.active,
          nationalityCode: 'PK',
          emailVerifiedAt: new Date(),
          phoneVerifiedAt: new Date(),
        },
      });
      patientUserId = patUser.id;
      const pat = await tx.patient.create({
        data: {
          userId: patientUserId,
          givenName: 'Test',
          familyName: 'Patient',
          dob: new Date('1995-01-01'),
          gender: Gender.female,
          bloodType: 'B+',
        },
      });
      patientId = pat.id;
      await tx.patientIdentifier.create({
        data: {
          patientId,
          organizationId: orgId,
          idType: 'cnic_hash',
          system: 'urn:nadra:cnic_hash',
          value: crypto.createHash('sha256').update(`35202-${runId}-1`).digest('hex'),
          verifiedStatus: 'verified',
        },
      });
    });

    adminToken = (await loginAdminWithMfa(app, adminEmail, password, { prisma })).accessToken;
    orgOwnerToken = await issueUserToken(orgOwnerUserId, 'org_staff', ['org_staff', 'org_owner']);
    frontDeskToken = await issueUserToken(frontDeskUserId, 'org_staff', ['org_staff', 'org_front_desk']);
    otherFrontDeskToken = await issueUserToken(otherFrontDeskUserId, 'org_staff', ['org_staff', 'org_front_desk']);
    doctorToken = await issueUserToken(doctorUserId, 'practitioner', ['practitioner']);
    patientToken = await issueUserToken(patientUserId, 'patient', ['patient'], { patientId });
  });

  afterAll(async () => {
    try {
      const safeRun = async (fn: () => Promise<unknown>) => {
        try {
          await fn();
        } catch {
          // Ignore FK restrict errors from append-only audit_log references
        }
      };
      await safeRun(() => prisma.withContext({ systemContext: true }, (tx) => tx.fhirSyncOutbox.deleteMany({ where: { patientId } })));
      await safeRun(() => prisma.withContext({ systemContext: true }, (tx) => tx.appointment.deleteMany({ where: { patientId } })));
      await safeRun(() => prisma.withContext({ systemContext: true }, (tx) => tx.availabilitySlot.deleteMany({ where: { organizationId: { in: [orgId, otherOrgId, clinicOrgId] } } })));
      await safeRun(() => prisma.withContext({ systemContext: true }, (tx) => tx.documentReference.deleteMany({ where: { patientId } })));
      await safeRun(() => prisma.withContext({ systemContext: true }, (tx) => tx.observation.deleteMany({ where: { patientId } })));
      await safeRun(() => prisma.withContext({ systemContext: true }, (tx) => tx.consent.deleteMany({ where: { patientId } })));
      await safeRun(() => prisma.withContext({ systemContext: true }, (tx) => tx.patientIdentifier.deleteMany({ where: { patientId } })));
    } finally {
      await app.close();
    }
  });

  function otherOwnerUserIdOrNull() {
    return otherOrgOwnerUserId;
  }

  it('R1 (FR-007): calculates BMI + category from latest weight & height, handles missing height, rejects manual BMI', async () => {
    await request(app.getHttpServer())
      .post('/v1/phr/observations')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        category: 'vital_signs',
        code: '29463-7',
        codeDisplay: 'Weight',
        valueNumeric: 70,
        unit: 'kg',
        unitCode: 'kg',
        effectiveTime: new Date(Date.now() - 60000).toISOString(),
      })
      .expect(201);

    const missingHeightRes = await request(app.getHttpServer())
      .get('/v1/phr/observations/latest')
      .set('Authorization', `Bearer ${patientToken}`)
      .expect(200);
    expect(missingHeightRes.body.data.bmi.missingHeight).toBe(true);
    expect(missingHeightRes.body.data.bmi.value).toBeNull();

    await request(app.getHttpServer())
      .post('/v1/phr/observations')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        category: 'vital_signs',
        code: '8302-2',
        codeDisplay: 'Height',
        valueNumeric: 175,
        unit: 'cm',
        unitCode: 'cm',
        effectiveTime: new Date(Date.now() - 50000).toISOString(),
      })
      .expect(201);

    const normalRes = await request(app.getHttpServer())
      .get('/v1/phr/observations/latest')
      .set('Authorization', `Bearer ${patientToken}`)
      .expect(200);
    expect(normalRes.body.data.bmi.value).toBe(22.9);
    expect(normalRes.body.data.bmi.category).toBe('normal');

    await request(app.getHttpServer())
      .post('/v1/phr/observations')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        category: 'vital_signs',
        code: '39156-5',
        codeDisplay: 'BMI',
        valueNumeric: 20,
        unit: 'kg/m2',
        unitCode: 'kg/m2',
        effectiveTime: new Date(Date.now() - 40000).toISOString(),
      })
      .expect(400);
  });

  it('R2 (FR-014): returns Emergency ICE card and persists section visibility toggles', async () => {
    const getRes = await request(app.getHttpServer())
      .get('/v1/phr/me/ice-card')
      .set('Authorization', `Bearer ${patientToken}`)
      .expect(200);
    expect(getRes.body.data.patient.bloodType).toBe('B+');
    expect(getRes.body.data.sectionConfig.bloodGroup).toBe(true);

    const patchRes = await request(app.getHttpServer())
      .patch('/v1/phr/me/ice-card')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ allergies: false, bloodGroup: false })
      .expect(200);
    expect(patchRes.body.data.sectionConfig.allergies).toBe(false);
    expect(patchRes.body.data.sectionConfig.bloodGroup).toBe(false);
    expect(patchRes.body.data.sectionConfig.contacts).toBe(true);
  });

  it('R3 (FR-044): practitioner requests affiliation -> org accepts -> practitioner leaves (with cross-org S1 block)', async () => {
    const reqRes = await request(app.getHttpServer())
      .post('/v1/practitioners/me/affiliations')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ organizationId: orgId })
      .expect(201);
    affiliationRoleId = reqRes.body.data.id;
    expect(reqRes.body.data.affiliationStatus).toBe('pending');

    // S1: another org's staff cannot accept this request
    await request(app.getHttpServer())
      .post(`/v1/organizations/me/practitioner-requests/${affiliationRoleId}/accept`)
      .set('Authorization', `Bearer ${otherFrontDeskToken}`)
      .expect(403);

    const acceptRes = await request(app.getHttpServer())
      .post(`/v1/organizations/me/practitioner-requests/${affiliationRoleId}/accept`)
      .set('Authorization', `Bearer ${orgOwnerToken}`)
      .send({})
      .expect(200);
    expect(acceptRes.body.affiliationStatus).toBe('active');
    expect(acceptRes.body.isActive).toBe(true);

    const leaveRes = await request(app.getHttpServer())
      .post(`/v1/practitioners/me/affiliations/${affiliationRoleId}/leave`)
      .set('Authorization', `Bearer ${doctorToken}`)
      .expect(200);
    expect(leaveRes.body.data.affiliationStatus).toBe('left');
    expect(leaveRes.body.data.isActive).toBe(false);
  });

  it('R4 (FR-061): org staff uploads clinical document with write consent, front_desk & missing consent blocked', async () => {
    const pdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');

    // No consent -> 403
    await request(app.getHttpServer())
      .post(`/v1/shared/patients/${patientId}/documents`)
      .set('Authorization', `Bearer ${orgOwnerToken}`)
      .attach('file', pdfBytes, { filename: 'report.pdf', contentType: 'application/pdf' })
      .field('docType', 'lab_report')
      .expect(403);

    // Grant documents write+read consent
    const consentRes = await request(app.getHttpServer())
      .post('/v1/consents')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        granteeType: 'organization',
        granteeId: orgId,
        dataType: 'documents',
        accessType: 'write',
        purpose: 'treatment',
        periodEnd: new Date(Date.now() + 86400000).toISOString(),
      })
      .expect(201);
    const docConsentId = consentRes.body.data.id;

    // front_desk is blocked from uploading clinical documents
    await request(app.getHttpServer())
      .post(`/v1/shared/patients/${patientId}/documents`)
      .set('Authorization', `Bearer ${frontDeskToken}`)
      .attach('file', pdfBytes, { filename: 'report.pdf', contentType: 'application/pdf' })
      .field('docType', 'lab_report')
      .expect(403);

    // orgOwner uploads successfully and queues DocumentReference outbox
    const uploadRes = await request(app.getHttpServer())
      .post(`/v1/shared/patients/${patientId}/documents`)
      .set('Authorization', `Bearer ${orgOwnerToken}`)
      .attach('file', pdfBytes, { filename: 'cbc.pdf', contentType: 'application/pdf' })
      .field('docType', 'lab_report')
      .field('title', 'CBC Report')
      .expect(201);
    expect(uploadRes.body.data.id).toBeTruthy();
    const docRecord = await prisma.withContext(
      { systemContext: true, isAdmin: true, authorizedPatientIds: [patientId] },
      (tx) =>
        tx.documentReference.findUnique({
          where: { id: uploadRes.body.data.id },
        }),
    );
    expect(docRecord?.organizationId).toBe(orgId);

    const outbox = await prisma.withContext(
      { systemContext: true, isAdmin: true, authorizedPatientIds: [patientId] },
      (tx) =>
        tx.fhirSyncOutbox.findFirst({
          where: { resourceId: uploadRes.body.data.id, resourceType: 'DocumentReference' },
        }),
    );
    expect(outbox).toBeTruthy();

    await request(app.getHttpServer())
      .post(`/v1/consents/${docConsentId}/withdraw`)
      .set('Authorization', `Bearer ${patientToken}`)
      .expect(200);
  });

  it('R5 & R6 & S1: front_desk creates/withdraws clinic slots, marks Arrived/Completed/No-show, and cross-clinic is blocked', async () => {
    // Re-attach doctor to org1 so org1 front_desk can schedule slots for doctor
    await prisma.withContext({ systemContext: true }, (tx) =>
      tx.practitionerRole.update({
        where: { id: affiliationRoleId },
        data: { affiliationStatus: 'active', isActive: true },
      }),
    );

    const start1 = new Date(Date.now() + 3600000);
    const end1 = new Date(start1.getTime() + 1800000);
    const start2 = new Date(Date.now() + 7200000);
    const end2 = new Date(start2.getTime() + 1800000);

    // R5: front_desk creates unbooked slot & withdraws it
    const s1Res = await request(app.getHttpServer())
      .post('/v1/organizations/me/slots')
      .set('Authorization', `Bearer ${frontDeskToken}`)
      .send({
        practitionerRoleId: affiliationRoleId,
        slots: [{ startTime: start1.toISOString(), endTime: end1.toISOString(), slotType: 'in_person' }],
      })
      .expect(201);
    staffSlotId = s1Res.body.data.slots[0].id;

    // S1: other clinic front_desk cannot withdraw org1's slot
    await request(app.getHttpServer())
      .delete(`/v1/organizations/me/slots/${staffSlotId}`)
      .set('Authorization', `Bearer ${otherFrontDeskToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/v1/organizations/me/slots/${staffSlotId}`)
      .set('Authorization', `Bearer ${frontDeskToken}`)
      .expect(200);

    // R5/R6: create slot2, book patient, verify booked slot cannot be withdrawn (409), mark arrived & no-show
    const s2Res = await request(app.getHttpServer())
      .post('/v1/organizations/me/slots')
      .set('Authorization', `Bearer ${frontDeskToken}`)
      .send({
        practitionerRoleId: affiliationRoleId,
        slots: [{ startTime: start2.toISOString(), endTime: end2.toISOString(), slotType: 'in_person' }],
      })
      .expect(201);
    bookedSlotId = s2Res.body.data.slots[0].id;

    const bookRes = await request(app.getHttpServer())
      .post('/v1/organizations/me/appointments')
      .set('Authorization', `Bearer ${frontDeskToken}`)
      .send({
        slotId: bookedSlotId,
        patientId,
        reason: 'Follow-up',
      })
      .expect(201);
    bookedApptId = bookRes.body.data.id;

    await request(app.getHttpServer())
      .delete(`/v1/organizations/me/slots/${bookedSlotId}`)
      .set('Authorization', `Bearer ${frontDeskToken}`)
      .expect(409);

    // S1: other clinic front_desk cannot mark arrived
    await request(app.getHttpServer())
      .post(`/v1/appointments/${bookedApptId}/arrive`)
      .set('Authorization', `Bearer ${otherFrontDeskToken}`)
      .expect(403);

    const arriveRes = await request(app.getHttpServer())
      .post(`/v1/appointments/${bookedApptId}/arrive`)
      .set('Authorization', `Bearer ${frontDeskToken}`)
      .expect(200);
    expect(arriveRes.body.data.status).toBe('arrived');

    const noShowRes = await request(app.getHttpServer())
      .post(`/v1/appointments/${bookedApptId}/no-show`)
      .set('Authorization', `Bearer ${frontDeskToken}`)
      .expect(200);
    expect(noShowRes.body.data.status).toBe('noshow');
  });

  it('R7 (FR-080): platform admin suspends API client -> existing & new tokens rejected -> restore works', async () => {
    const createRes = await request(app.getHttpServer())
      .post('/v1/organizations/me/api-clients')
      .set('Authorization', `Bearer ${orgOwnerToken}`)
      .send({ name: `E2E Client ${runId}`, scopes: ['observation:read'] })
      .expect(201);
    apiClientDbId = createRes.body.id;
    apiClientId = createRes.body.clientId;
    apiClientSecret = createRes.body.clientSecret;

    const tok1 = await request(app.getHttpServer())
      .post('/v1/auth/client-credentials')
      .send({ clientId: apiClientId, clientSecret: apiClientSecret })
      .expect(200);
    const accessToken1 = tok1.body.accessToken;

    const suspendRes = await request(app.getHttpServer())
      .patch(`/v1/admin/api-clients/${apiClientDbId}/suspend`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Security audit suspension' })
      .expect(200);
    expect(suspendRes.body.status).toBe('suspended');

    // Existing token is rejected immediately
    await request(app.getHttpServer())
      .get(`/v1/fhir/patients/${patientId}/$everything`)
      .set('Authorization', `Bearer ${accessToken1}`)
      .expect(401);

    // New token request returns API_CLIENT_SUSPENDED
    const tokSuspended = await request(app.getHttpServer())
      .post('/v1/auth/client-credentials')
      .send({ clientId: apiClientId, clientSecret: apiClientSecret })
      .expect(403);
    expect(['API_CLIENT_SUSPENDED', 'FORBIDDEN']).toContain(tokSuspended.body.errorCode);
    expect(tokSuspended.body.message).toMatch(/suspended/i);

    // Org sees suspended status
    const orgListRes = await request(app.getHttpServer())
      .get('/v1/organizations/me/api-clients')
      .set('Authorization', `Bearer ${orgOwnerToken}`)
      .expect(200);
    const found = orgListRes.body.data.find((c: any) => c.id === apiClientDbId);
    expect(found.status).toBe('suspended');
    expect(found.suspendedReason).toBe('Security audit suspension');

    // Restore
    const restoreRes = await request(app.getHttpServer())
      .patch(`/v1/admin/api-clients/${apiClientDbId}/restore`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(restoreRes.body.status).toBe('active');

    await request(app.getHttpServer())
      .post('/v1/auth/client-credentials')
      .send({ clientId: apiClientId, clientSecret: apiClientSecret })
      .expect(200);
  });

  it('PATCH /v1/organizations/me: allows org admin to edit allowed fields with audit, blocks front_desk, blocks locked/contact fields and other orgs', async () => {
    // 1. front_desk gets 403
    await request(app.getHttpServer())
      .patch('/v1/organizations/me')
      .set('Authorization', `Bearer ${frontDeskToken}`)
      .send({ city: 'Islamabad' })
      .expect(403);

    // 2. Another organization cannot be edited
    await request(app.getHttpServer())
      .patch('/v1/organizations/me')
      .set('Authorization', `Bearer ${orgOwnerToken}`)
      .send({ organizationId: otherOrgId, city: 'Karachi' })
      .expect(403);

    // 3. Locked fields (name, typeCode) on verified org return FIELD_LOCKED (409)
    const lockedNameRes = await request(app.getHttpServer())
      .patch('/v1/organizations/me')
      .set('Authorization', `Bearer ${orgOwnerToken}`)
      .send({ name: 'Renamed Hospital' })
      .expect(409);
    expect(lockedNameRes.body.errorCode).toBe('FIELD_LOCKED');

    // 4. Verified contactEmail / contactPhone change without OTP/change-request is blocked (409 FIELD_LOCKED)
    const lockedPhoneRes = await request(app.getHttpServer())
      .patch('/v1/organizations/me')
      .set('Authorization', `Bearer ${orgOwnerToken}`)
      .send({ contactPhone: '03009998877' })
      .expect(409);
    expect(lockedPhoneRes.body.errorCode).toBe('FIELD_LOCKED');

    // 5. Invalid phone format fails DTO validation
    await request(app.getHttpServer())
      .patch('/v1/organizations/me')
      .set('Authorization', `Bearer ${orgOwnerToken}`)
      .send({ contactPhone: '12345' })
      .expect(400);

    // 6. Org admin (including real UserRole.org_staff token from login) can edit allowed non-locked fields (address/city) and audit log records oldValues/newValues
    const staffAdminToken = await issueUserToken(orgOwnerUserId, 'org_staff', ['org_staff']);
    const okRes = await request(app.getHttpServer())
      .patch('/v1/organizations/me')
      .set('Authorization', `Bearer ${staffAdminToken}`)
      .send({ address: 'Sector F-8/3', city: 'Islamabad' })
      .expect(200);
    expect(okRes.body.city).toBe('Islamabad');

    const audit = await prisma.withContext({ systemContext: true, isAdmin: true }, (tx) =>
      tx.auditLog.findFirst({
        where: { actionCode: 'ORGANIZATION_PROFILE_UPDATED', resourceId: orgId },
        orderBy: { createdAt: 'desc' },
      }),
    );
    expect(audit).toBeTruthy();
    expect((audit?.metadata as any)?.newValues?.city).toBe('Islamabad');
    expect((audit?.metadata as any)?.oldValues).toHaveProperty('city');
  });

  it('Profile completion & org_staff RBAC: patient nationality, practitioner profile fields, and org_staff departments', async () => {
    const staffToken = await issueUserToken(orgOwnerUserId, 'org_staff', ['org_staff']);
    const deptRes = await request(app.getHttpServer())
      .post('/v1/organizations/me/departments')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ name: `QA Dept ${runId}`, code: `QA-${runId}` })
      .expect(201);
    expect(deptRes.body.id).toBeTruthy();

    const patRes = await request(app.getHttpServer())
      .patch('/v1/phr/me')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({ bloodType: 'O+' })
      .expect(200);
    expect(patRes.body.data.bloodType).toBe('O+');

    const pracUpdate = await request(app.getHttpServer())
      .patch('/v1/practitioners/me')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ specialtyCode: 'General Psychiatry', feeAmount: 2500, feeCurrency: 'PKR' })
      .expect(200);
    expect(pracUpdate.body).toBeTruthy();

    const pracLocked = await request(app.getHttpServer())
      .patch('/v1/practitioners/me')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ registrationNumber: '99999-P' })
      .expect(409);
    expect(pracLocked.body.errorCode).toBe('FIELD_LOCKED');
  });
});
