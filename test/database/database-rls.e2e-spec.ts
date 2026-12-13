import { randomUUID } from 'crypto';
import {
  Prisma,
  PrismaClient,
  UserRole,
  UserStatus,
  Gender,
  IdentifierType,
  VerifiedStatus,
  AppointmentStatus,
  AppointmentType,
  ObservationStatus,
  ConsentGranteeType,
  ConsentDataType,
  ConsentPurpose,
  ConsentStatus,
  ConsentAccessType,
  PractitionerCategory,
} from '@prisma/client';
import { PrismaService } from '../../src/database/prisma.service';

const shouldRun = process.env.RUN_DB_TESTS === 'true' && Boolean(process.env.DATABASE_URL_APP);

jest.setTimeout(120000);

const describeOrSkip = shouldRun ? describe : describe.skip;

describeOrSkip('Database RLS & Constraints Integration Tests', () => {
  let adminPrisma: PrismaClient;
  let appPrisma: PrismaService;

  const testOrgAId = randomUUID();
  const testOrgBId = randomUUID();
  const testPatAId = randomUUID();
  const testPatBId = randomUUID();

  const testUserId = randomUUID();
  const testPractitionerId = randomUUID();
  const testPractitionerRoleId = randomUUID();
  const testSlotId = randomUUID();
  const docUser2 = randomUUID();
  const docUser3 = randomUUID();
  const runTag = Date.now().toString().slice(-6);
  const docEmail = `doc.test.${runTag}@example.com`;
  const docRegNum = `${runTag}-P`;
  const obsAId = randomUUID();
  const obsBId = randomUUID();
  const apptAId = randomUUID();
  const apptBId = randomUUID();

  const cleanupSql = `
    DO $$ BEGIN
      DELETE FROM appointments WHERE slot_id = '${testSlotId}';
      DELETE FROM availability_slots WHERE id = '${testSlotId}';
      DELETE FROM practitioner_roles WHERE id = '${testPractitionerRoleId}';
      DELETE FROM practitioners WHERE id = '${testPractitionerId}';
      DELETE FROM observations WHERE patient_id IN ('${testPatAId}', '${testPatBId}');
      DELETE FROM encounters WHERE patient_id IN ('${testPatAId}', '${testPatBId}');
      DELETE FROM patient_contacts WHERE patient_id IN ('${testPatAId}', '${testPatBId}');
      DELETE FROM consents WHERE patient_id IN ('${testPatAId}', '${testPatBId}');
      DELETE FROM patient_identifiers WHERE patient_id IN ('${testPatAId}', '${testPatBId}');
      DELETE FROM patients WHERE id IN ('${testPatAId}', '${testPatBId}');
      DELETE FROM organizations WHERE id IN ('${testOrgAId}', '${testOrgBId}');
      DELETE FROM users WHERE id IN ('${testUserId}', '${docUser2}', '${docUser3}');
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
        email: docEmail,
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
        registrationNumber: docRegNum,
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
        id: obsAId,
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
        id: obsBId,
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

  it('new restricted tables force RLS and expose no rows without a request context', async () => {
    const tables = [
      'pending_contact_changes', 'registration_rate_limit_buckets', 'payments',
      'record_versions', 'record_correction_requests', 'profile_change_requests',
    ] as const;
    const rows = await appPrisma.$queryRaw<Array<{ name: string; enabled: boolean; forced: boolean }>>`
      SELECT c.relname AS name, c.relrowsecurity AS enabled, c.relforcerowsecurity AS forced
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = current_schema() AND c.relname IN (${Prisma.join(tables)})
    `;
    expect(rows).toEqual(expect.arrayContaining(tables.map((name) => ({ name, enabled: true, forced: true }))));
    for (const table of tables) {
      const [result] = await appPrisma.$queryRaw<Array<{ count: bigint }>>(
        Prisma.sql`SELECT count(*) AS count FROM ${Prisma.raw('"' + table + '"')}`,
      );
      expect(result.count).toBe(0n);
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
        id: apptAId,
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
          id: apptBId,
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
        system: 'https://healthdastaan.com/fhir/sid/passport',
        issuingCountry: 'PK',
        value: 'PAK-12345678',
      },
    });

    await expect(
      adminPrisma.patientIdentifier.create({
        data: {
          patientId: testPatAId,
          idType: IdentifierType.passport,
          system: 'https://healthdastaan.com/fhir/sid/passport',
          issuingCountry: 'PK',
          value: 'PAK-12345678',
        },
      }),
    ).rejects.toThrow();
  });

  // =========================================================================
  // P3 Database Hardening & Fail-Closed RLS Tests
  // =========================================================================

  it('P3-1: fail-closed RLS returns zero rows and rejects uncontextualized writes when no context is set', async () => {
    await adminPrisma.consent.create({
      data: {
        patientId: testPatAId,
        granteeType: ConsentGranteeType.organization,
        granteeId: testOrgAId,
        dataType: ConsentDataType.all,
        purpose: ConsentPurpose.treatment,
        status: ConsentStatus.active,
        periodEnd: new Date('2027-12-31T23:59:59Z'),
      },
    });
    const rlsActionCode = `rls_test_action_${Date.now()}`;
    await adminPrisma.auditLog.create({
      data: {
        actionCode: rlsActionCode,
        outcome: 'granted',
      },
    });
    await adminPrisma.patientContact.create({
      data: {
        patientId: testPatAId,
        name: 'Emergency Kin',
        relationship: 'parent',
        phone: '+923001234567',
        isEmergency: true,
      },
    });

    const [consents, audits, patients, identifiers, contacts, doseLogs] = await Promise.all([
      appPrisma.consent.findMany({ where: { patientId: testPatAId } }),
      appPrisma.auditLog.findMany({ where: { actionCode: rlsActionCode } }),
      appPrisma.patient.findMany({ where: { id: testPatAId } }),
      appPrisma.patientIdentifier.findMany({ where: { patientId: testPatAId } }),
      appPrisma.patientContact.findMany({ where: { patientId: testPatAId } }),
      appPrisma.medicationDoseLog.findMany({ where: { patientId: testPatAId } }),
    ]);

    expect(consents).toHaveLength(0);
    expect(audits).toHaveLength(0);
    expect(patients).toHaveLength(0);
    expect(identifiers).toHaveLength(0);
    expect(contacts).toHaveLength(0);
    expect(doseLogs).toHaveLength(0);

    await expect(
      appPrisma.consent.create({
        data: {
          patientId: testPatAId,
          granteeType: ConsentGranteeType.organization,
          granteeId: testOrgBId,
          dataType: ConsentDataType.vitals,
          purpose: ConsentPurpose.treatment,
          status: ConsentStatus.active,
          periodEnd: new Date('2027-12-31T23:59:59Z'),
        },
      }),
    ).rejects.toThrow();
  });

  it('P3-2: RLS context from one request never leaks to the next query on the same pooled connection', async () => {
    const inside = await appPrisma.withContext({ patientId: testPatAId }, async (tx) => {
      return tx.patient.findMany({ where: { id: testPatAId } });
    });
    expect(inside).toHaveLength(1);

    const immediatelyAfter = await appPrisma.patient.findMany({ where: { id: testPatAId } });
    expect(immediatelyAfter).toHaveLength(0);
  });

  it('P3-3: one patient cannot read another patient identifiers or emergency contacts', async () => {
    await adminPrisma.patientIdentifier.create({
      data: {
        patientId: testPatBId,
        idType: IdentifierType.phone,
        system: 'https://healthdastaan.com/fhir/sid/phone',
        value: '+923009990001',
        verifiedStatus: VerifiedStatus.verified,
      },
    });
    await adminPrisma.patientContact.create({
      data: {
        patientId: testPatBId,
        name: 'Patient B Kin',
        relationship: 'sibling',
        phone: '+923009990002',
        isEmergency: true,
      },
    });

    const patAReadsPatBIds = await appPrisma.withContext({ patientId: testPatAId }, (tx) =>
      tx.patientIdentifier.findMany({ where: { patientId: testPatBId } }),
    );
    const patAReadsPatBContacts = await appPrisma.withContext({ patientId: testPatAId }, (tx) =>
      tx.patientContact.findMany({ where: { patientId: testPatBId } }),
    );

    expect(patAReadsPatBIds).toHaveLength(0);
    expect(patAReadsPatBContacts).toHaveLength(0);
  });

  it('P3-4 & P3-5: duplicate verified CNIC is rejected, while shared phone and same MRN in two orgs are allowed', async () => {
    const sharedHash = `p3_test_cnic_lookup_hash_${runTag}`;

    await adminPrisma.patientIdentifier.create({
      data: {
        patientId: testPatAId,
        idType: IdentifierType.cnic,
        system: 'https://healthdastaan.com/fhir/sid/pk-cnic',
        value: 'v1:encrypted-cnic-a',
        lookupHash: sharedHash,
        verifiedStatus: VerifiedStatus.verified,
      },
    });

    // Duplicate verified CNIC across patients must be rejected
    await expect(
      adminPrisma.patientIdentifier.create({
        data: {
          patientId: testPatBId,
          idType: IdentifierType.cnic,
          system: 'https://healthdastaan.com/fhir/sid/pk-cnic',
          value: 'v1:encrypted-cnic-b',
          lookupHash: sharedHash,
          verifiedStatus: VerifiedStatus.verified,
        },
      }),
    ).rejects.toThrow();

    // Shared phone number across two patients is allowed
    const phoneA = await adminPrisma.patientIdentifier.create({
      data: {
        patientId: testPatAId,
        idType: IdentifierType.phone,
        system: 'https://healthdastaan.com/fhir/sid/phone',
        value: '+923007776655',
        verifiedStatus: VerifiedStatus.verified,
      },
    });
    const phoneB = await adminPrisma.patientIdentifier.create({
      data: {
        patientId: testPatBId,
        idType: IdentifierType.phone,
        system: 'https://healthdastaan.com/fhir/sid/phone',
        value: '+923007776655',
        verifiedStatus: VerifiedStatus.verified,
      },
    });
    expect(phoneA.id).not.toBe(phoneB.id);

    // Same MRN value in two different organizations is allowed
    const mrnA = await adminPrisma.patientIdentifier.create({
      data: {
        patientId: testPatAId,
        organizationId: testOrgAId,
        idType: IdentifierType.hospital_mrn,
        system: `https://healthdastaan.com/fhir/sid/org/${testOrgAId}/mrn`,
        value: 'MRN-SHARED-100',
        verifiedStatus: VerifiedStatus.verified,
      },
    });
    const mrnB = await adminPrisma.patientIdentifier.create({
      data: {
        patientId: testPatBId,
        organizationId: testOrgBId,
        idType: IdentifierType.hospital_mrn,
        system: `https://healthdastaan.com/fhir/sid/org/${testOrgBId}/mrn`,
        value: 'MRN-SHARED-100',
        verifiedStatus: VerifiedStatus.verified,
      },
    });
    expect(mrnA.id).not.toBe(mrnB.id);
  });

  it('P3-6: duplicate PMDC registration (case-insensitive) is rejected', async () => {
    const suffix = Date.now().toString().slice(-6);
    await adminPrisma.user.createMany({
      data: [
        {
          id: docUser2,
          email: `pmdc.dup1.${suffix}@example.com`,
          passwordHash: 'hash',
          role: UserRole.practitioner,
          status: UserStatus.active,
        },
        {
          id: docUser3,
          email: `pmdc.dup2.${suffix}@example.com`,
          passwordHash: 'hash',
          role: UserRole.practitioner,
          status: UserStatus.active,
        },
      ],
    });

    await adminPrisma.practitioner.create({
      data: {
        userId: docUser2,
        givenName: 'First',
        familyName: 'Doctor',
        registrationAuthority: 'PMDC',
        registrationNumber: `${suffix}-P`,
        category: PractitionerCategory.psychiatrist,
      },
    });

    await expect(
      adminPrisma.practitioner.create({
        data: {
          userId: docUser3,
          givenName: 'Second',
          familyName: 'Doctor',
          registrationAuthority: 'pmdc',
          registrationNumber: `${suffix}-P`,
          category: PractitionerCategory.psychiatrist,
        },
      }),
    ).rejects.toThrow();
  });

  it('P3-7: consents default to read and allow independent active read and write grants', async () => {
    const readGrant = await adminPrisma.consent.create({
      data: {
        patientId: testPatBId,
        granteeType: ConsentGranteeType.organization,
        granteeId: testOrgBId,
        dataType: ConsentDataType.vitals,
        purpose: ConsentPurpose.treatment,
        status: ConsentStatus.active,
        periodEnd: new Date('2027-12-31T23:59:59Z'),
      },
    });
    expect(readGrant.accessType).toBe(ConsentAccessType.read);

    const writeGrant = await adminPrisma.consent.create({
      data: {
        patientId: testPatBId,
        granteeType: ConsentGranteeType.organization,
        granteeId: testOrgBId,
        dataType: ConsentDataType.vitals,
        purpose: ConsentPurpose.treatment,
        accessType: ConsentAccessType.write,
        status: ConsentStatus.active,
        periodEnd: new Date('2027-12-31T23:59:59Z'),
      },
    });
    expect(writeGrant.accessType).toBe(ConsentAccessType.write);
    expect(writeGrant.id).not.toBe(readGrant.id);
  });
});
