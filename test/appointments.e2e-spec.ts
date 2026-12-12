import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import * as request from 'supertest';
import * as crypto from 'crypto';
import * as bcrypt from 'bcrypt';
import {
  ApprovalStatus,
  AppointmentStatus,
  AppointmentType,
  EncounterClass,
  EncounterStatus,
  FeeBand,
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
import { GlobalExceptionFilter } from '../src/common/filters/global-exception.filter';

jest.setTimeout(180000);

describe('M7-1 Appointments End-to-End (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;

  const runId = `${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;

  let doctorAUserId = '';
  let doctorAPractitionerId = '';
  let doctorARoleId = '';
  let doctorAOrgId = '';
  let doctorAToken = '';

  let doctorBUserId = '';
  let doctorBPractitionerId = '';
  let doctorBOrgId = '';
  let doctorBToken = '';

  let pendingDocUserId = '';
  let pendingDocAppToken = '';

  let patientAUserId = '';
  let patientAId = '';
  let patientAToken = '';

  let patientBUserId = '';
  let patientBId = '';
  let patientBToken = '';

  let daySlotId = '';
  let nightSlotId = '';
  let freeSlotToDeleteId = '';
  let bookedAppointmentId = '';

  async function issueUserToken(
    userId: string,
    roles: string[],
    activeRole: string,
  ): Promise<string> {
    const familyId = crypto.randomUUID();
    const rawRefresh = `m7_refresh_${crypto.randomUUID()}`;
    const tokenHash = crypto.createHash('sha256').update(rawRefresh).digest('hex');

    await prisma.refreshToken.create({
      data: {
        userId,
        tokenHash,
        familyId,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    return jwtService.sign({
      sub: userId,
      roles,
      activeRole,
      fid: familyId,
    });
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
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
    jwtService = app.get<JwtService>(JwtService);

    await prisma.systemFeatureFlag.upsert({
      where: { key: 'appointments' },
      update: { isEnabled: true, disabledReason: null },
      create: { key: 'appointments', isEnabled: true },
    });

    const passwordHash = await bcrypt.hash('StrongPassword123!', 10);

    // Doctor A (approved, active, verified solo clinic)
    const docAUser = await prisma.user.create({
      data: {
        email: `m7_doc_a_${runId}@test.local`,
        phone: `+92301${runId.slice(-7)}`,
        passwordHash,
        role: UserRole.practitioner,
        status: UserStatus.active,
        nationalityCode: 'PK',
        emailVerifiedAt: new Date(),
        phoneVerifiedAt: new Date(),
      },
    });
    doctorAUserId = docAUser.id;

    const docAOrg = await prisma.organization.create({
      data: {
        name: `Dr. A Clinic ${runId}`,
        typeCode: 'clinic',
        status: OrganizationStatus.verified,
        isIndividual: true,
        country: 'PK',
        city: 'Islamabad',
        address: '100 Synthetic Street, Islamabad',
      },
    });
    doctorAOrgId = docAOrg.id;

    const docA = await prisma.practitioner.create({
      data: {
        userId: doctorAUserId,
        givenName: 'Amina',
        familyName: 'Raza',
        gender: Gender.female,
        registrationNumber: `${runId.slice(-7)}-A`,
        registrationAuthority: 'PMDC',
        category: PractitionerCategory.psychiatrist,
        verificationStatus: ApprovalStatus.approved,
        bio: 'Consultant psychiatrist',
        qualification: 'MBBS, FCPS',
      },
    });
    doctorAPractitionerId = docA.id;
    await prisma.practitionerCredential.create({
      data: {
        practitionerId: doctorAPractitionerId,
        docType: 'pmdc_license',
        fileKey: `private/credentials/m7-doc-a-${runId}.pdf`,
        fileName: 'synthetic-pmdc-license.pdf',
        contentType: 'application/pdf',
        sizeBytes: 512,
        status: ApprovalStatus.approved,
      },
    });

    await prisma.organizationMember.create({
      data: {
        userId: doctorAUserId,
        organizationId: doctorAOrgId,
        staffRole: OrgStaffRole.owner,
        status: MemberStatus.active,
      },
    });

    const docARole = await prisma.practitionerRole.create({
      data: {
        practitionerId: doctorAPractitionerId,
        organizationId: doctorAOrgId,
        specialtyCode: PractitionerCategory.psychiatrist,
        languages: ['English', 'Urdu'],
        feeAmount: 1500,
        feeCurrency: 'PKR',
        isActive: true,
      },
    });
    doctorARoleId = docARole.id;
    doctorAToken = await issueUserToken(doctorAUserId, ['practitioner'], 'practitioner');

    // Doctor B (approved, separate doctor for cross-doctor 403 tests)
    const docBUser = await prisma.user.create({
      data: {
        email: `m7_doc_b_${runId}@test.local`,
        phone: `+92302${runId.slice(-7)}`,
        passwordHash,
        role: UserRole.practitioner,
        status: UserStatus.active,
        nationalityCode: 'PK',
        emailVerifiedAt: new Date(),
        phoneVerifiedAt: new Date(),
      },
    });
    doctorBUserId = docBUser.id;

    const docBOrg = await prisma.organization.create({
      data: {
        name: `Dr. B Clinic ${runId}`,
        typeCode: 'clinic',
        status: OrganizationStatus.verified,
        isIndividual: true,
        country: 'PK',
        address: '200 Synthetic Street, Islamabad',
      },
    });
    doctorBOrgId = docBOrg.id;

    const docB = await prisma.practitioner.create({
      data: {
        userId: doctorBUserId,
        givenName: 'Bilal',
        familyName: 'Shah',
        gender: Gender.male,
        registrationNumber: `${runId.slice(-7)}-B`,
        registrationAuthority: 'PMDC',
        category: PractitionerCategory.general_physician,
        verificationStatus: ApprovalStatus.approved,
        qualification: 'MBBS',
      },
    });
    doctorBPractitionerId = docB.id;
    await prisma.practitionerCredential.create({
      data: {
        practitionerId: doctorBPractitionerId,
        docType: 'pmdc_license',
        fileKey: `private/credentials/m7-doc-b-${runId}.pdf`,
        fileName: 'synthetic-pmdc-license.pdf',
        contentType: 'application/pdf',
        sizeBytes: 512,
        status: ApprovalStatus.approved,
      },
    });

    await prisma.organizationMember.create({
      data: {
        userId: doctorBUserId,
        organizationId: doctorBOrgId,
        staffRole: OrgStaffRole.owner,
        status: MemberStatus.active,
      },
    });
    await prisma.practitionerRole.create({
      data: {
        practitionerId: doctorBPractitionerId,
        organizationId: doctorBOrgId,
        specialtyCode: PractitionerCategory.general_physician,
        languages: ['English'],
        feeAmount: 1000,
        feeCurrency: 'PKR',
        isActive: true,
      },
    });
    doctorBToken = await issueUserToken(doctorBUserId, ['practitioner'], 'practitioner');

    // Pending practitioner with limited applicationToken
    const pendingUser = await prisma.user.create({
      data: {
        email: `m7_pending_${runId}@test.local`,
        phone: `+92303${runId.slice(-7)}`,
        passwordHash,
        role: UserRole.practitioner,
        status: UserStatus.active,
        nationalityCode: 'PK',
        emailVerifiedAt: new Date(),
        phoneVerifiedAt: new Date(),
      },
    });
    pendingDocUserId = pendingUser.id;
    await prisma.practitioner.create({
      data: {
        userId: pendingDocUserId,
        givenName: 'Pending',
        familyName: 'Doctor',
        gender: Gender.male,
        registrationNumber: `${runId.slice(-7)}-P`,
        registrationAuthority: 'PMDC',
        category: PractitionerCategory.general_physician,
        verificationStatus: ApprovalStatus.pending,
      },
    });
    const appSession = await prisma.applicationSession.create({
      data: {
        userId: pendingDocUserId,
        scope: 'practitioner_application',
        expiresAt: new Date(Date.now() + 600_000),
      },
    });
    pendingDocAppToken = jwtService.sign({
      sub: pendingDocUserId,
      type: 'practitioner_application',
      aud: 'practitioner_application',
      scope: 'practitioner_application',
      jti: appSession.id,
      roles: ['practitioner_application'],
    });

    // Patient A & Patient B
    const patAUser = await prisma.user.create({
      data: {
        email: `m7_pat_a_${runId}@test.local`,
        phone: `+92311${runId.slice(-7)}`,
        passwordHash,
        role: UserRole.patient,
        status: UserStatus.active,
        nationalityCode: 'PK',
        emailVerifiedAt: new Date(),
        phoneVerifiedAt: new Date(),
      },
    });
    patientAUserId = patAUser.id;
    const patA = await prisma.withContext(
      { isAdmin: true, systemContext: true, identityCorrection: true },
      (tx) =>
        tx.patient.create({
          data: {
            userId: patientAUserId,
            givenName: 'Zainab',
            familyName: 'Ali',
            gender: Gender.female,
            dob: new Date('1995-02-01'),
            identifiers: {
              create: [
                {
                  idType: 'cnic',
                  system: 'PK-CNIC',
                  value: `42101-${runId.slice(0, 7)}-3`,
                  verifiedStatus: 'verified',
                  verifiedAt: new Date(),
                },
              ],
            },
          },
        }),
    );
    patientAId = patA.id;
    patientAToken = await issueUserToken(patientAUserId, ['patient'], 'patient');

    const patBUser = await prisma.user.create({
      data: {
        email: `m7_pat_b_${runId}@test.local`,
        phone: `+92312${runId.slice(-7)}`,
        passwordHash,
        role: UserRole.patient,
        status: UserStatus.active,
        nationalityCode: 'PK',
        emailVerifiedAt: new Date(),
        phoneVerifiedAt: new Date(),
      },
    });
    patientBUserId = patBUser.id;
    const patB = await prisma.withContext(
      { isAdmin: true, systemContext: true, identityCorrection: true },
      (tx) =>
        tx.patient.create({
          data: {
            userId: patientBUserId,
            givenName: 'Hamza',
            familyName: 'Noor',
            gender: Gender.male,
            dob: new Date('1994-06-15'),
            identifiers: {
              create: [
                {
                  idType: 'cnic',
                  system: 'PK-CNIC',
                  value: `42102-${runId.slice(0, 7)}-5`,
                  verifiedStatus: 'verified',
                  verifiedAt: new Date(),
                },
              ],
            },
          },
        }),
    );
    patientBId = patB.id;
    patientBToken = await issueUserToken(patientBUserId, ['patient'], 'patient');
  });

  afterAll(async () => {
    try {
      await prisma.withContext(
        { isAdmin: true, systemContext: true, identityCorrection: true },
        async (tx) => {
          await tx.fhirSyncOutbox.deleteMany({
            where: { patientId: { in: [patientAId, patientBId] } },
          });
          await tx.encounter.deleteMany({
            where: { patientId: { in: [patientAId, patientBId] } },
          });
          await tx.appointment.deleteMany({
            where: { patientId: { in: [patientAId, patientBId] } },
          });
          await tx.availabilitySlot.deleteMany({
            where: { practitionerRoleId: doctorARoleId },
          });
          await tx.practitionerRole.deleteMany({
            where: { practitionerId: { in: [doctorAPractitionerId, doctorBPractitionerId] } },
          });
          await tx.practitionerCredential.deleteMany({
            where: { practitionerId: { in: [doctorAPractitionerId, doctorBPractitionerId] } },
          });
          await tx.organizationMember.deleteMany({
            where: { organizationId: { in: [doctorAOrgId, doctorBOrgId] } },
          });
          await tx.practitioner.deleteMany({
            where: { userId: { in: [doctorAUserId, doctorBUserId, pendingDocUserId] } },
          });
          await tx.organization.deleteMany({
            where: { id: { in: [doctorAOrgId, doctorBOrgId] } },
          });
          await tx.patientIdentifier.deleteMany({
            where: { patientId: { in: [patientAId, patientBId] } },
          });
          await tx.patient.deleteMany({
            where: { id: { in: [patientAId, patientBId] } },
          });
          await tx.auditLog.deleteMany({
            where: {
              actorUserId: {
                in: [doctorAUserId, doctorBUserId, patientAUserId, patientBUserId],
              },
            },
          });
          await tx.applicationSession.deleteMany({
            where: { userId: pendingDocUserId },
          });
          await tx.refreshToken.deleteMany({
            where: {
              userId: { in: [doctorAUserId, doctorBUserId, patientAUserId, patientBUserId] },
            },
          });
          await tx.user.deleteMany({
            where: {
              id: {
                in: [
                  doctorAUserId,
                  doctorBUserId,
                  pendingDocUserId,
                  patientAUserId,
                  patientBUserId,
                ],
              },
            },
          });
        },
      );
    } catch {
      // best-effort cleanup
    }

    if (app) {
      await app.close();
    }
  });

  it('UC-13: doctor sets day & night fees and manages single/bulk/adjacent slots while rejecting overlaps, past times, pending practitioners, and limited applicationToken', async () => {
    // Update day & night fee on profile
    const patchRes = await request(app.getHttpServer())
      .patch('/v1/practitioners/me')
      .set('Authorization', `Bearer ${doctorAToken}`)
      .send({ feeAmount: 1500, feeNightAmount: 2500, feeCurrency: 'PKR' })
      .expect(200);

    expect(Number(patchRes.body.data.roles[0].feeNightAmount)).toBe(2500);

    // Limited applicationToken rejected (403)
    await request(app.getHttpServer())
      .post('/v1/practitioners/me/slots')
      .set('Authorization', `Bearer ${pendingDocAppToken}`)
      .send({
        startTime: '2099-12-10T09:00:00.000Z',
        endTime: '2099-12-10T09:30:00.000Z',
      })
      .expect(403);

    // Past slot rejected (400)
    await request(app.getHttpServer())
      .post('/v1/practitioners/me/slots')
      .set('Authorization', `Bearer ${doctorAToken}`)
      .send({
        startTime: '2020-01-01T09:00:00.000Z',
        endTime: '2020-01-01T09:30:00.000Z',
      })
      .expect(400);

    // Create bulk adjacent slots: day (14:00 PKT = 09:00Z), adjacent day (14:30 PKT), night (22:00 PKT = 17:00Z)
    const createRes = await request(app.getHttpServer())
      .post('/v1/practitioners/me/slots')
      .set('Authorization', `Bearer ${doctorAToken}`)
      .send({
        slots: [
          {
            startTime: '2099-12-10T09:00:00.000Z',
            endTime: '2099-12-10T09:30:00.000Z',
            slotType: AppointmentType.in_person,
          },
          {
            startTime: '2099-12-10T09:30:00.000Z',
            endTime: '2099-12-10T10:00:00.000Z',
            slotType: AppointmentType.in_person,
          },
          {
            startTime: '2099-12-10T17:00:00.000Z',
            endTime: '2099-12-10T17:30:00.000Z',
            slotType: AppointmentType.online,
            meetingLink: 'https://meet.jit.si/m7-night-test',
          },
        ],
      })
      .expect(201);

    expect(createRes.body.data.count).toBe(3);
    daySlotId = createRes.body.data.items[0].id;
    freeSlotToDeleteId = createRes.body.data.items[1].id;
    nightSlotId = createRes.body.data.items[2].id;

    // Overlap rejected with 409 SLOT_OVERLAP
    const overlapRes = await request(app.getHttpServer())
      .post('/v1/practitioners/me/slots')
      .set('Authorization', `Bearer ${doctorAToken}`)
      .send({
        startTime: '2099-12-10T09:15:00.000Z',
        endTime: '2099-12-10T09:45:00.000Z',
      })
      .expect(409);

    expect(overlapRes.body.errorCode).toBe('SLOT_OVERLAP');

    // Doctor lists own slots & deletes the unbooked middle slot
    const listRes = await request(app.getHttpServer())
      .get('/v1/practitioners/me/slots')
      .set('Authorization', `Bearer ${doctorAToken}`)
      .expect(200);
    expect(listRes.body.data.length).toBe(3);

    // Doctor B cannot delete Doctor A's slot (403)
    await request(app.getHttpServer())
      .delete(`/v1/practitioners/me/slots/${freeSlotToDeleteId}`)
      .set('Authorization', `Bearer ${doctorBToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/v1/practitioners/me/slots/${freeSlotToDeleteId}`)
      .set('Authorization', `Bearer ${doctorAToken}`)
      .expect(200);
  });

  it('UC-14 & UC-15: patient views free slots with day/night fee band and books atomically; second booker gets 409 SLOT_ALREADY_BOOKED', async () => {
    const dirSlotsRes = await request(app.getHttpServer())
      .get(`/v1/directory/practitioners/${doctorAPractitionerId}/slots`)
      .expect(200);

    expect(dirSlotsRes.body.data).toHaveLength(2);
    const daySlot = dirSlotsRes.body.data.find((s: any) => s.id === daySlotId);
    const nightSlot = dirSlotsRes.body.data.find((s: any) => s.id === nightSlotId);
    expect(daySlot).toMatchObject({ feeAmount: 1500, feeBand: FeeBand.day, feeCurrency: 'PKR' });
    expect(nightSlot).toMatchObject({
      feeAmount: 2500,
      feeBand: FeeBand.night,
      feeCurrency: 'PKR',
    });
    expect(nightSlot.meetingLink).toBeUndefined();

    // Concurrent double booking race -> 1 succeeds (201), 1 fails (409 SLOT_ALREADY_BOOKED)
    const [resA, resB] = await Promise.all([
      request(app.getHttpServer())
        .post('/v1/appointments')
        .set('Authorization', `Bearer ${patientAToken}`)
        .send({ slotId: nightSlotId, reason: 'Night anxiety check-in' }),
      request(app.getHttpServer())
        .post('/v1/appointments')
        .set('Authorization', `Bearer ${patientBToken}`)
        .send({ slotId: nightSlotId, reason: 'Competing booking attempt' }),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    expect(statuses).toEqual([201, 409]);

    const winnerRes = resA.status === 201 ? resA : resB;
    const loserRes = resA.status === 409 ? resA : resB;
    expect(loserRes.body.errorCode).toBe('SLOT_ALREADY_BOOKED');
    expect(winnerRes.body.data.feeBand).toBe(FeeBand.night);
    expect(winnerRes.body.data.feeAmount).toBe(2500);
    expect(winnerRes.body.data.meetingLink).toBe('https://meet.jit.si/m7-night-test');

    bookedAppointmentId = winnerRes.body.data.id;

    // Doctor cannot delete booked slot (409 SLOT_ALREADY_BOOKED)
    const delBookedRes = await request(app.getHttpServer())
      .delete(`/v1/practitioners/me/slots/${nightSlotId}`)
      .set('Authorization', `Bearer ${doctorAToken}`)
      .expect(409);
    expect(delBookedRes.body.errorCode).toBe('SLOT_ALREADY_BOOKED');
  });

  it('UC-16 & UC-17: appointments are strictly scoped per patient/doctor, cancel before start frees slot, and cancel after start rejects', async () => {
    // Patient A & B only see their own appointments
    const patAList = await request(app.getHttpServer())
      .get('/v1/appointments/me')
      .set('Authorization', `Bearer ${patientAToken}`)
      .expect(200);
    const patBList = await request(app.getHttpServer())
      .get('/v1/appointments/me')
      .set('Authorization', `Bearer ${patientBToken}`)
      .expect(200);

    const totalOwned = patAList.body.data.length + patBList.body.data.length;
    expect(totalOwned).toBe(1);

    const ownerToken = patAList.body.data.length === 1 ? patientAToken : patientBToken;
    const otherToken = patAList.body.data.length === 1 ? patientBToken : patientAToken;

    // Other patient cannot cancel
    await request(app.getHttpServer())
      .post(`/v1/appointments/${bookedAppointmentId}/cancel`)
      .set('Authorization', `Bearer ${otherToken}`)
      .send({ reason: 'Unauthorized attempt' })
      .expect(403);

    // Doctor A sees the appointment
    const docAList = await request(app.getHttpServer())
      .get('/v1/practitioners/me/appointments')
      .set('Authorization', `Bearer ${doctorAToken}`)
      .expect(200);
    expect(docAList.body.data.some((a: any) => a.id === bookedAppointmentId)).toBe(true);

    // Owner cancels before start -> frees slot
    const cancelRes = await request(app.getHttpServer())
      .post(`/v1/appointments/${bookedAppointmentId}/cancel`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ reason: 'Schedule conflict' })
      .expect(200);
    expect(cancelRes.body.data.status).toBe(AppointmentStatus.cancelled);

    // Freed slot is bookable again by Patient B
    const rebookRes = await request(app.getHttpServer())
      .post('/v1/appointments')
      .set('Authorization', `Bearer ${patientBToken}`)
      .send({ slotId: nightSlotId, reason: 'Rebooked released slot' })
      .expect(201);
    const rebookedId = rebookRes.body.data.id;

    // Move rebooked appointment to past so cancel-after-start fails
    await prisma.withContext({ isAdmin: true, systemContext: true }, (tx) =>
      tx.appointment.update({
        where: { id: rebookedId },
        data: {
          startTime: new Date(Date.now() - 3600_000),
          endTime: new Date(Date.now() - 1800_000),
        },
      }),
    );

    const lateCancelRes = await request(app.getHttpServer())
      .post(`/v1/appointments/${rebookedId}/cancel`)
      .set('Authorization', `Bearer ${patientBToken}`)
      .send({ reason: 'Too late to cancel' })
      .expect(400);
    expect(lateCancelRes.body.errorCode).toBe('APPOINTMENT_NOT_CANCELLABLE');

    bookedAppointmentId = rebookedId;
  });

  it('UC-18: complete rejects before start (400) and another doctor (403); assigned doctor completes after start, creating Encounter and queueing FHIR outbox', async () => {
    // Future day slot booked by Patient A -> cannot complete before start
    const futureBookRes = await request(app.getHttpServer())
      .post('/v1/appointments')
      .set('Authorization', `Bearer ${patientAToken}`)
      .send({ slotId: daySlotId, reason: 'Day clinic checkup' })
      .expect(201);
    const futureApptId = futureBookRes.body.data.id;

    const prematureRes = await request(app.getHttpServer())
      .post(`/v1/appointments/${futureApptId}/complete`)
      .set('Authorization', `Bearer ${doctorAToken}`)
      .send({ notes: 'Too early' })
      .expect(400);
    expect(prematureRes.body.errorCode).toBe('APPOINTMENT_NOT_COMPLETABLE');

    // Another doctor (Doctor B) cannot complete Doctor A's past appointment (403)
    await request(app.getHttpServer())
      .post(`/v1/appointments/${bookedAppointmentId}/complete`)
      .set('Authorization', `Bearer ${doctorBToken}`)
      .send({ notes: 'Wrong doctor' })
      .expect(403);

    // Assigned Doctor A completes past online appointment -> Encounter (virtual) + FHIR outbox
    const completeRes = await request(app.getHttpServer())
      .post(`/v1/appointments/${bookedAppointmentId}/complete`)
      .set('Authorization', `Bearer ${doctorAToken}`)
      .send({ notes: 'Consultation finished cleanly' })
      .expect(200);

    expect(completeRes.body.data.status).toBe(AppointmentStatus.fulfilled);
    expect(completeRes.body.data.encounter).toMatchObject({
      status: EncounterStatus.finished,
      encounterClass: EncounterClass.virtual,
    });

    const encounterId = completeRes.body.data.encounter.id;
    const outboxRow = await prisma.withContext({ isAdmin: true, systemContext: true }, (tx) =>
      tx.fhirSyncOutbox.findFirst({
        where: { resourceType: 'Encounter', resourceId: encounterId },
      }),
    );
    expect(outboxRow).toBeDefined();
  });
});
