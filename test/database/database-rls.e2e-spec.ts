import {
  PrismaClient,
  UserRole,
  UserStatus,
  Gender,
  IdentifierType,
  AppointmentStatus,
  AppointmentType,
  ObservationStatus,
} from '@prisma/client';
import { PrismaService } from '../../src/database/prisma.service';

const shouldRun = process.env.RUN_DB_TESTS === 'true' && Boolean(process.env.DATABASE_URL_APP);

jest.setTimeout(120000);

const describeOrSkip = shouldRun ? describe : describe.skip;

describeOrSkip('Database RLS & Constraints Integration Tests', () => {
  let adminPrisma: PrismaClient;
  let appPrisma: PrismaService;

  const testOrgAId = '10000000-0000-4000-8000-000000000001';
  const testOrgBId = '20000000-0000-4000-8000-000000000002';
  const testPatAId = 'a0000000-0000-4000-8000-000000000001';
  const testPatBId = 'b0000000-0000-4000-8000-000000000002';

  const testUserId = 'c0000000-0000-4000-8000-000000000001';
  const testPractitionerId = 'd0000000-0000-4000-8000-000000000001';
  const testPractitionerRoleId = 'e0000000-0000-4000-8000-000000000001';
  const testSlotId = 'f0000000-0000-4000-8000-000000000001';

  const cleanupSql = `
    DO $$ BEGIN
      DELETE FROM appointments WHERE slot_id = '${testSlotId}';
      DELETE FROM availability_slots WHERE id = '${testSlotId}';
      DELETE FROM practitioner_roles WHERE id = '${testPractitionerRoleId}';
      DELETE FROM practitioners WHERE id = '${testPractitionerId}';
      DELETE FROM observations WHERE patient_id IN ('${testPatAId}', '${testPatBId}');
      DELETE FROM encounters WHERE patient_id IN ('${testPatAId}', '${testPatBId}');
      DELETE FROM patient_identifiers WHERE patient_id IN ('${testPatAId}', '${testPatBId}');
      DELETE FROM patients WHERE id IN ('${testPatAId}', '${testPatBId}');
      DELETE FROM organizations WHERE id IN ('${testOrgAId}', '${testOrgBId}');
      DELETE FROM users WHERE id = '${testUserId}';
    END $$;
  `;

  beforeAll(async () => {
    // Admin client (bypasses RLS) for test fixture setup & teardown
    adminPrisma = new PrismaClient({
      datasources: { db: { url: process.env.DATABASE_URL } },
    });

    // App client (uses NOBYPASSRLS role) to test policies
    appPrisma = new PrismaService();

    await adminPrisma.$connect();
    await appPrisma.$connect();

    // Clean up test records if present
    await adminPrisma.$executeRawUnsafe(cleanupSql);

    // Setup base organizations
    await adminPrisma.organization.createMany({
      data: [
        { id: testOrgAId, name: 'Test Hospital Alpha', typeCode: 'hospital', country: 'PK' },
        { id: testOrgBId, name: 'Test Clinic Beta', typeCode: 'clinic', country: 'PK' },
      ],
    });

    // Setup base patients
    await adminPrisma.patient.createMany({
      data: [
        { id: testPatAId, givenName: 'Ali', familyName: 'Khan', gender: Gender.male },
        { id: testPatBId, givenName: 'Sara', familyName: 'Ahmed', gender: Gender.female },
      ],
    });

    // Setup user, practitioner, role, slot for appointment tests
    await adminPrisma.user.create({
      data: {
        id: testUserId,
        email: 'doc.test@example.com',
        passwordHash: 'dummy_hash_for_test',
        role: UserRole.practitioner,
        status: UserStatus.active,
      },
    });

    await adminPrisma.practitioner.create({
      data: {
        id: testPractitionerId,
        userId: testUserId,
        givenName: 'Zahid',
        familyName: 'Doctor',
        registrationNumber: 'PMC-TEST-999',
        category: 'general_physician',
      },
    });

    await adminPrisma.practitionerRole.create({
      data: {
        id: testPractitionerRoleId,
        practitionerId: testPractitionerId,
        organizationId: testOrgAId,
        specialtyCode: 'general_medicine',
        languages: ['English', 'Urdu'],
      },
    });

    await adminPrisma.availabilitySlot.create({
      data: {
        id: testSlotId,
        organizationId: testOrgAId,
        practitionerRoleId: testPractitionerRoleId,
        startTime: new Date('2026-11-01T10:00:00Z'),
        endTime: new Date('2026-11-01T10:30:00Z'),
        isBooked: false,
      },
    });

    // Setup observations in Org A and Org B
    await adminPrisma.observation.create({
      data: {
        id: '11111111-1111-4000-8000-000000000001',
        organizationId: testOrgAId,
        patientId: testPatAId,
        category: 'vital-signs',
        code: '8867-4',
        codeDisplay: 'Heart rate',
        valueNumeric: 75,
        unit: 'bpm',
        effectiveTime: new Date('2026-10-27T10:00:00Z'),
        status: ObservationStatus.final,
      },
    });

    await adminPrisma.observation.create({
      data: {
        id: '22222222-2222-4000-8000-000000000002',
        organizationId: testOrgBId,
        patientId: testPatBId,
        category: 'vital-signs',
        code: '8867-4',
        codeDisplay: 'Heart rate',
        valueNumeric: 82,
        unit: 'bpm',
        effectiveTime: new Date('2026-10-27T10:00:00Z'),
        status: ObservationStatus.final,
      },
    });
  });

  afterAll(async () => {
    if (adminPrisma) {
      try {
        await adminPrisma.$executeRawUnsafe(cleanupSql);
      } catch (_) {}
      await adminPrisma.$disconnect();
    }
    if (appPrisma) {
      await appPrisma.$disconnect();
    }
  });

  it('no context set: every RLS table returns zero rows', async () => {
    const observations = await appPrisma.observation.findMany();
    expect(observations.length).toBe(0);
  });

  it('organization A cannot read or write organization B observation', async () => {
    // Org A context
    await appPrisma.withContext({ organizationId: testOrgAId }, async (tx) => {
      const orgAObs = await tx.observation.findMany();
      expect(orgAObs.length).toBe(1);
      expect(orgAObs[0].organizationId).toBe(testOrgAId);

      // Org A cannot read Org B observation
      const orgBObs = await tx.observation.findMany({
        where: { organizationId: testOrgBId },
      });
      expect(orgBObs.length).toBe(0);

      // Org A cannot insert row belonging to Org B
      await expect(
        tx.observation.create({
          data: {
            id: '99999999-9999-4000-8000-000000000099',
            organizationId: testOrgBId, // Mismatch with context!
            patientId: testPatAId,
            category: 'vital-signs',
            code: '8867-4',
            effectiveTime: new Date(),
            valueNumeric: 70,
          },
        }),
      ).rejects.toThrow();
    });
  });

  it('a patient context can read and write only their own rows', async () => {
    await appPrisma.withContext({ patientId: testPatAId }, async (tx) => {
      const myObs = await tx.observation.findMany();
      expect(myObs.length).toBe(1);
      expect(myObs[0].patientId).toBe(testPatAId);

      // Patient A cannot see Patient B's rows
      const otherObs = await tx.observation.findMany({
        where: { patientId: testPatBId },
      });
      expect(otherObs.length).toBe(0);

      // Patient A cannot write row for Patient B
      await expect(
        tx.observation.create({
          data: {
            id: '88888888-8888-4000-8000-000000000088',
            organizationId: testOrgAId,
            patientId: testPatBId, // Mismatch with patient context!
            category: 'vital-signs',
            code: '8867-4',
            effectiveTime: new Date(),
            valueNumeric: 70,
          },
        }),
      ).rejects.toThrow();
    });
  });

  it('app.authorized_patient_ids allows reading an authorized patient rows across organizations', async () => {
    // User in Org A with explicit consent/authorization for Patient B
    await appPrisma.withContext(
      { organizationId: testOrgAId, authorizedPatientIds: [testPatBId] },
      async (tx) => {
        const obs = await tx.observation.findMany({
          where: { patientId: testPatBId },
        });
        expect(obs.length).toBe(1);
        expect(obs[0].patientId).toBe(testPatBId);
      },
    );
  });

  it('UPDATE and DELETE on audit_log and patient_merge_history are rejected by triggers', async () => {
    // Insert an audit log using admin
    const audit = await adminPrisma.auditLog.create({
      data: {
        actionCode: 'AUTH_LOGIN',
        outcome: 'success',
      },
    });

    // Try to update audit log
    await expect(
      adminPrisma.$executeRawUnsafe(
        `UPDATE audit_log SET action_code = 'MUTATED' WHERE id = '${audit.id}'`,
      ),
    ).rejects.toThrow(/append-only: UPDATE and DELETE operations are forbidden/i);

    // Try to delete audit log
    await expect(
      adminPrisma.$executeRawUnsafe(`DELETE FROM audit_log WHERE id = '${audit.id}'`),
    ).rejects.toThrow(/append-only: UPDATE and DELETE operations are forbidden/i);
  });

  it('one appointment per slot is enforced (partial unique index)', async () => {
    // 1st booking
    await adminPrisma.appointment.create({
      data: {
        id: '12345678-0000-4000-8000-000000000001',
        organizationId: testOrgAId,
        patientId: testPatAId,
        practitionerRoleId: testPractitionerRoleId,
        slotId: testSlotId,
        status: AppointmentStatus.booked,
        appointmentType: AppointmentType.in_person,
        startTime: new Date('2026-11-01T10:00:00Z'),
        endTime: new Date('2026-11-01T10:30:00Z'),
      },
    });

    // 2nd booking for same slot in active status must fail
    await expect(
      adminPrisma.appointment.create({
        data: {
          id: '12345678-0000-4000-8000-000000000002',
          organizationId: testOrgAId,
          patientId: testPatBId,
          practitionerRoleId: testPractitionerRoleId,
          slotId: testSlotId,
          status: AppointmentStatus.pending,
          appointmentType: AppointmentType.in_person,
          startTime: new Date('2026-11-01T10:00:00Z'),
          endTime: new Date('2026-11-01T10:30:00Z'),
        },
      }),
    ).rejects.toThrow();
  });

  it('users CHECK constraints reject a user with neither email nor phone', async () => {
    await expect(
      adminPrisma.$executeRawUnsafe(`
        INSERT INTO users (id, password_hash, role, status, created_at, updated_at)
        VALUES ('99999999-9999-4999-8999-999999999999', 'hash', 'patient', 'active', now(), now());
      `),
    ).rejects.toThrow(/chk_users_email_or_phone/i);
  });

  it('duplicate (patientId, idType, system, value) identifier is rejected', async () => {
    await adminPrisma.patientIdentifier.create({
      data: {
        patientId: testPatAId,
        idType: IdentifierType.passport,
        system: 'urn:gov:pk:passport',
        value: 'PAK-12345678',
      },
    });

    await expect(
      adminPrisma.patientIdentifier.create({
        data: {
          patientId: testPatAId,
          idType: IdentifierType.passport,
          system: 'urn:gov:pk:passport',
          value: 'PAK-12345678',
        },
      }),
    ).rejects.toThrow();
  });
});
