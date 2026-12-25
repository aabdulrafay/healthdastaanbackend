import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import * as request from 'supertest';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';
import { ApprovalStatus, Gender, OrganizationStatus, UserRole, UserStatus } from '@prisma/client';
import { JwtService } from '@nestjs/jwt';

jest.setTimeout(90000);

describe('FYP-I Gaps G1-G6 Integration (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;

  const runId = crypto.randomBytes(4).toString('hex');
  const password = 'TestUserPass@2026!';
  let passwordHash: string;

  let orgOwnerUserId: string;
  let orgOwnerToken: string;
  let orgId: string;
  let otherOrgId: string;

  let frontDeskUserId: string;
  let frontDeskToken: string;

  let doctorUserId: string;
  let doctorPractitionerId: string;
  let doctorToken: string;

  let patientUserId: string;
  let patientId: string;
  let patientToken: string;

  let departmentId: string;
  let clinicOrgId: string;
  let slot1Id: string;
  let slot2Id: string;
  let bookedAppointmentId: string;

  let apiClientDbId: string;
  let apiClientId: string;
  let rotatedSecret: string;
  let consentId: string;
  let createdObsId: string;

  const issueUserToken = async (
    userId: string,
    activeRole: string,
    roles: string[],
  ): Promise<string> => {
    const familyId = crypto.randomUUID();
    const rawRefresh = `fyp1_refresh_${crypto.randomUUID()}`;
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
    });
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();

    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);
    passwordHash = await bcrypt.hash(password, 10);

    await prisma.withContext({ systemContext: true }, async (tx) => {
      // 1. Seed verified org + owner
      const owner = await tx.user.create({
        data: {
          email: `test.owner.${runId}@healthdastaan.local`,
          phone: `+92300${Math.floor(1000000 + Math.random() * 8999999)}`,
          passwordHash,
          role: UserRole.org_staff,
          status: UserStatus.active,
          emailVerifiedAt: new Date(),
          phoneVerifiedAt: new Date(),
        },
      });
      orgOwnerUserId = owner.id;

      const org = await tx.organization.create({
        data: {
          name: `Test Clinic ${runId}`,
          typeCode: 'clinic',
          address: '100 Test Road, Islamabad',
          city: 'Islamabad',
          status: OrganizationStatus.verified,
          contactEmail: owner.email,
          country: 'PK',
        },
      });
      orgId = org.id;

      const otherOrg = await tx.organization.create({
        data: {
          name: `Other Clinic ${runId}`,
          typeCode: 'clinic',
          status: OrganizationStatus.verified,
          contactEmail: `test.other.${runId}@healthdastaan.local`,
          country: 'PK',
        },
      });
      otherOrgId = otherOrg.id;

      await tx.organizationMember.create({
        data: {
          userId: orgOwnerUserId,
          organizationId: orgId,
          staffRole: 'owner',
          status: 'active',
        },
      });

      // 2. Seed front-desk user (not yet added to org)
      const fd = await tx.user.create({
        data: {
          email: `test.frontdesk.${runId}@healthdastaan.local`,
          phone: `+92301${Math.floor(1000000 + Math.random() * 8999999)}`,
          passwordHash,
          role: UserRole.org_staff,
          status: UserStatus.active,
          emailVerifiedAt: new Date(),
          phoneVerifiedAt: new Date(),
        },
      });
      frontDeskUserId = fd.id;

      // 3. Seed approved practitioner
      const docUser = await tx.user.create({
        data: {
          email: `test.doctor.${runId}@healthdastaan.local`,
          phone: `+92302${Math.floor(1000000 + Math.random() * 8999999)}`,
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
          familyName: 'Doctor',
          gender: Gender.male,
          registrationNumber: `9${Math.floor(1000 + Math.random() * 8999)}-P`,
          registrationAuthority: 'PMDC',
          category: 'psychiatrist',
          qualification: 'MBBS, FCPS Psychiatry',
          bio: 'Consultant psychiatrist',
          verificationStatus: ApprovalStatus.approved,
          verifiedAt: new Date(),
        },
      });
      doctorPractitionerId = prac.id;

      // 4. Seed patient
      const patUser = await tx.user.create({
        data: {
          email: `test.patient.${runId}@healthdastaan.local`,
          phone: `+92303${Math.floor(1000000 + Math.random() * 8999999)}`,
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
          gender: Gender.female,
          dob: new Date('1995-01-01'),
        },
      });
      patientId = pat.id;
      await tx.patientIdentifier.create({
        data: {
          patientId,
          idType: 'cnic_hash',
          system: 'urn:nadra:cnic_hash',
          value: crypto.createHash('sha256').update(`35202-${runId}-1`).digest('hex'),
          verifiedStatus: 'verified',
        },
      });
    });

    orgOwnerToken = await issueUserToken(orgOwnerUserId, 'org_staff', ['org_staff', 'org_owner']);
    frontDeskToken = await issueUserToken(frontDeskUserId, 'org_staff', ['org_staff', 'org_front_desk']);
    doctorToken = await issueUserToken(doctorUserId, 'practitioner', ['practitioner']);
    patientToken = await issueUserToken(patientUserId, 'patient', ['patient']);
  });

  afterAll(async () => {
    try {
      await prisma.withContext({ systemContext: true }, async (tx) => {
        await tx.fhirSyncOutbox.deleteMany({ where: { organizationId: { in: [orgId, otherOrgId] } } });
        if (createdObsId) await tx.observation.deleteMany({ where: { id: createdObsId } });
        await tx.consent.deleteMany({ where: { patientId } });
        await tx.appointment.deleteMany({ where: { patientId } });
        if (clinicOrgId) {
          await tx.availabilitySlot.deleteMany({ where: { organizationId: clinicOrgId } });
          await tx.practitionerRole.deleteMany({ where: { organizationId: clinicOrgId } });
          await tx.organizationMember.deleteMany({ where: { organizationId: clinicOrgId } });
        }
        await tx.organizationService.deleteMany({ where: { organizationId: orgId } });
        await tx.practitionerRole.deleteMany({ where: { organizationId: orgId } });
        await tx.organizationMember.deleteMany({ where: { organizationId: orgId } });
        await tx.department.deleteMany({ where: { organizationId: orgId } });
        await tx.apiClient.deleteMany({ where: { organizationId: { in: [orgId, otherOrgId] } } });
        if (clinicOrgId) await tx.organization.deleteMany({ where: { id: clinicOrgId } });
        await tx.organization.deleteMany({ where: { id: { in: [orgId, otherOrgId] } } });
        await tx.patient.deleteMany({ where: { id: patientId } });
        await tx.practitioner.deleteMany({ where: { id: doctorPractitionerId } });
        await tx.user.deleteMany({ where: { id: { in: [orgOwnerUserId, frontDeskUserId, doctorUserId, patientUserId] } } });
      });
    } catch {
      // ignore cleanup errors in CI teardown
    }
    await app.close();
  });

  it('G2 & G1: creates department, service, adds front-desk staff, affiliates practitioner, and lets doctor see department', async () => {
    const deptRes = await request(app.getHttpServer())
      .post('/v1/organizations/me/departments')
      .set('Authorization', `Bearer ${orgOwnerToken}`)
      .send({ organizationId: orgId, name: 'Psychiatry Wing', code: 'PSY' })
      .expect(201);
    departmentId = deptRes.body.id;

    await request(app.getHttpServer())
      .post('/v1/organizations/me/services')
      .set('Authorization', `Bearer ${orgOwnerToken}`)
      .send({ organizationId: orgId, departmentId, name: 'Initial Consultation', feeAmount: 2500 })
      .expect(201);

    const addFd = await request(app.getHttpServer())
      .post('/v1/organizations/me/members')
      .set('Authorization', `Bearer ${orgOwnerToken}`)
      .send({
        organizationId: orgId,
        email: `test.frontdesk.${runId}@healthdastaan.local`,
        staffRole: 'front_desk',
        departmentId,
      })
      .expect(201);
    expect(addFd.body.staffRole).toBe('front_desk');

    const affRes = await request(app.getHttpServer())
      .post('/v1/organizations/me/practitioners')
      .set('Authorization', `Bearer ${orgOwnerToken}`)
      .send({
        organizationId: orgId,
        email: `test.doctor.${runId}@healthdastaan.local`,
        departmentId,
      })
      .expect(201);
    expect(affRes.body.departmentId).toBe(departmentId);

    // Doctor sees department on /v1/practitioners/me
    const docMe = await request(app.getHttpServer())
      .get('/v1/practitioners/me')
      .set('Authorization', `Bearer ${doctorToken}`)
      .expect(200);
    expect(docMe.body.data.roles.some((r: any) => r.department?.id === departmentId)).toBe(true);

    // Front desk cannot access clinical shared patients
    await request(app.getHttpServer())
      .get('/v1/shared/patients')
      .set('Authorization', `Bearer ${frontDeskToken}`)
      .expect(403);
  });

  it('G3: doctor creates clinic, front desk books, reschedules, and cancels without clinical access', async () => {
    const clinicRes = await request(app.getHttpServer())
      .post('/v1/practitioners/me/clinics')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ name: `Doctor Solo Clinic ${runId}`, city: 'Islamabad', address: 'F-7 Markaz' })
      .expect(201);
    clinicOrgId = clinicRes.body.data.organizationId;

    await request(app.getHttpServer())
      .patch('/v1/practitioners/me')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({ feeAmount: 1500, feeCurrency: 'PKR', serviceMode: 'both' })
      .expect(200);
    await prisma.withContext({ systemContext: true }, (tx) =>
      tx.practitionerRole.updateMany({
        where: { practitionerId: doctorPractitionerId },
        data: { feeAmount: 1500 },
      }),
    );

    // Add front-desk user to the doctor's clinic
    await request(app.getHttpServer())
      .post('/v1/organizations/me/members')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({
        organizationId: clinicOrgId,
        email: `test.frontdesk.${runId}@healthdastaan.local`,
        staffRole: 'front_desk',
      })
      .expect(201);

    const t1 = new Date(Date.now() + 24 * 3600 * 1000);
    const t2 = new Date(t1.getTime() + 30 * 60 * 1000);
    const t3 = new Date(t2.getTime() + 30 * 60 * 1000);
    const slotsRes = await request(app.getHttpServer())
      .post('/v1/practitioners/me/slots')
      .set('Authorization', `Bearer ${doctorToken}`)
      .send({
        slots: [
          { organizationId: clinicOrgId, startTime: t1.toISOString(), endTime: t2.toISOString(), slotType: 'in_person' },
          { organizationId: clinicOrgId, startTime: t2.toISOString(), endTime: t3.toISOString(), slotType: 'in_person' },
        ],
      });
    if (slotsRes.status !== 201) {
      throw new Error(`Slots failed (${slotsRes.status}): ${JSON.stringify(slotsRes.body)}`);
    }
    const createdSlots = Array.isArray(slotsRes.body.data)
      ? slotsRes.body.data
      : (slotsRes.body.data?.items ?? slotsRes.body.data?.slots ?? []);
    slot1Id = createdSlots[0].id;
    slot2Id = createdSlots[1].id;

    // Front desk books slot1
    const bookRes = await request(app.getHttpServer())
      .post('/v1/organizations/me/appointments')
      .set('Authorization', `Bearer ${frontDeskToken}`)
      .send({ organizationId: clinicOrgId, slotId: slot1Id, patientId, reason: 'Walk-in desk booking' })
      .expect(201);
    bookedAppointmentId = bookRes.body.data.id;

    // Front desk views clinic schedule & reschedules to slot2
    const listRes = await request(app.getHttpServer())
      .get(`/v1/organizations/me/appointments?organizationId=${clinicOrgId}`)
      .set('Authorization', `Bearer ${frontDeskToken}`)
      .expect(200);
    expect(listRes.body.data.some((a: any) => a.id === bookedAppointmentId)).toBe(true);

    const reschedRes = await request(app.getHttpServer())
      .post(`/v1/appointments/${bookedAppointmentId}/reschedule`)
      .set('Authorization', `Bearer ${frontDeskToken}`)
      .send({ newSlotId: slot2Id, reason: 'Moved to later slot' })
      .expect(200);
    expect(reschedRes.body.data.slotId).toBe(slot2Id);

    // Front desk cancels
    await request(app.getHttpServer())
      .post(`/v1/appointments/${bookedAppointmentId}/cancel`)
      .set('Authorization', `Bearer ${frontDeskToken}`)
      .send({ reason: 'Patient called to cancel' })
      .expect(200);
  });

  it('G4 & G6: API client rotate, OAuth2 token, FHIR R4 POST/GET with OperationOutcome & consent revocation', async () => {
    const cliRes = await request(app.getHttpServer())
      .post('/v1/organizations/me/api-clients')
      .set('Authorization', `Bearer ${orgOwnerToken}`)
      .send({ organizationId: orgId, name: 'Lab EHR', scopes: ['fhir:read', 'fhir:write'] })
      .expect(201);
    apiClientDbId = cliRes.body.id;
    apiClientId = cliRes.body.clientId;
    const initialSecret = cliRes.body.clientSecret;

    // Rotate secret
    const rotRes = await request(app.getHttpServer())
      .post(`/v1/organizations/me/api-clients/${apiClientDbId}/rotate`)
      .set('Authorization', `Bearer ${orgOwnerToken}`)
      .expect(200);
    rotatedSecret = rotRes.body.clientSecret;
    expect(rotatedSecret).not.toBe(initialSecret);

    // Old secret rejected
    await request(app.getHttpServer())
      .post('/v1/auth/client-credentials')
      .send({ clientId: apiClientId, clientSecret: initialSecret })
      .expect(401);

    // New secret succeeds
    const tokRes = await request(app.getHttpServer())
      .post('/v1/auth/client-credentials')
      .send({ clientId: apiClientId, clientSecret: rotatedSecret })
      .expect(200);
    const apiToken = tokRes.body.access_token;

    // Read-only client for wrong-scope test
    const roCli = await request(app.getHttpServer())
      .post('/v1/organizations/me/api-clients')
      .set('Authorization', `Bearer ${orgOwnerToken}`)
      .send({ organizationId: orgId, name: 'ReadOnly', scopes: ['fhir:read'] })
      .expect(201);
    const roTok = (
      await request(app.getHttpServer())
        .post('/v1/auth/client-credentials')
        .send({ clientId: roCli.body.clientId, clientSecret: roCli.body.clientSecret })
        .expect(200)
    ).body.access_token;

    // Wrong scope rejected
    const scopeFail = await request(app.getHttpServer())
      .post('/v1/fhir/Observation')
      .set('Authorization', `Bearer ${roTok}`)
      .send({ resourceType: 'Observation', subject: { reference: `Patient/${patientId}` } })
      .expect(403);
    expect(scopeFail.body.errorCode).toBe('INSUFFICIENT_SCOPE');

    // No consent rejected with OperationOutcome
    const noConsent = await request(app.getHttpServer())
      .post('/v1/fhir/Observation')
      .set('Authorization', `Bearer ${apiToken}`)
      .send({
        resourceType: 'Observation',
        code: { coding: [{ system: 'http://loinc.org', code: '8867-4', display: 'Heart rate' }] },
        subject: { reference: `Patient/${patientId}` },
        valueQuantity: { value: 78, unit: '/min', code: '/min' },
      })
      .expect(403);
    expect(noConsent.body.resourceType).toBe('OperationOutcome');

    // Grant write consent for vitals
    const cRes = await request(app.getHttpServer())
      .post('/v1/consents')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        granteeType: 'organization',
        granteeId: orgId,
        dataType: 'vitals',
        purpose: 'treatment',
        accessType: 'write',
        periodEnd: new Date(Date.now() + 7 * 86400000).toISOString(),
      })
      .expect(201);
    consentId = cRes.body.data.id;

    // Invalid FHIR payload returns 400 OperationOutcome
    const badRes = await request(app.getHttpServer())
      .post('/v1/fhir/Observation')
      .set('Authorization', `Bearer ${apiToken}`)
      .send({ resourceType: 'Observation', subject: { reference: `Patient/${patientId}` } })
      .expect(400);
    expect(badRes.body.resourceType).toBe('OperationOutcome');

    // Valid FHIR Observation ingested + outbox queued
    const obsRes = await request(app.getHttpServer())
      .post('/v1/fhir/Observation')
      .set('Authorization', `Bearer ${apiToken}`)
      .send({
        resourceType: 'Observation',
        code: { coding: [{ system: 'http://loinc.org', code: '8867-4', display: 'Heart rate' }] },
        subject: { reference: `Patient/${patientId}` },
        valueQuantity: { value: 78, unit: '/min', code: '/min' },
      })
      .expect(201);
    createdObsId = obsRes.body.id;

    const outboxRow = await prisma.withContext({ systemContext: true }, (tx) =>
      tx.fhirSyncOutbox.findFirst({
        where: { resourceId: createdObsId, organizationId: orgId },
      }),
    );
    expect(outboxRow).toBeDefined();

    // Grant read consent for vitals, then read back with api_client
    const readConsentRes = await request(app.getHttpServer())
      .post('/v1/consents')
      .set('Authorization', `Bearer ${patientToken}`)
      .send({
        granteeType: 'organization',
        granteeId: orgId,
        dataType: 'vitals',
        purpose: 'treatment',
        accessType: 'read',
        periodEnd: new Date(Date.now() + 7 * 86400000).toISOString(),
      })
      .expect(201);
    const readConsentId = readConsentRes.body.data.id;

    await request(app.getHttpServer())
      .get(`/v1/fhir/Observation/${createdObsId}`)
      .set('Authorization', `Bearer ${apiToken}`)
      .expect(200);

    // Revoke consent -> immediate 403
    await request(app.getHttpServer())
      .post(`/v1/consents/${readConsentId}/withdraw`)
      .set('Authorization', `Bearer ${patientToken}`)
      .send({})
      .expect(200);

    await request(app.getHttpServer())
      .post(`/v1/consents/${consentId}/withdraw`)
      .set('Authorization', `Bearer ${patientToken}`)
      .send({})
      .expect(200);

    await request(app.getHttpServer())
      .get(`/v1/fhir/Observation/${createdObsId}`)
      .set('Authorization', `Bearer ${apiToken}`)
      .expect(403);

    // Revoke API client -> 403 API_CLIENT_DISABLED on token exchange
    await request(app.getHttpServer())
      .delete(`/v1/organizations/me/api-clients/${apiClientDbId}`)
      .set('Authorization', `Bearer ${orgOwnerToken}`)
      .expect(200);

    await request(app.getHttpServer())
      .post('/v1/auth/client-credentials')
      .send({ clientId: apiClientId, clientSecret: rotatedSecret })
      .expect(403);
  });
});
