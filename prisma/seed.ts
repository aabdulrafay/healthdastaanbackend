import 'dotenv/config';
import {
  PrismaClient,
  OrganizationStatus,
  UserRole,
  UserStatus,
  AdminRole,
  Gender,
  IdentifierType,
  VerifiedStatus,
  ApprovalStatus,
  PractitionerCategory,
  OrgStaffRole,
  MemberStatus,
  ConsentGranteeType,
  ConsentDataType,
  ConsentPurpose,
  ConsentStatus,
  ConsentAccessType,
  ConditionClinicalStatus,
  ConditionVerificationStatus,
  IdentityReviewStatus,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import {
  SYSTEM_ORGANIZATION_ID,
  DEMO_HOSPITAL_X_ORGANIZATION_ID,
} from '../src/database/constants';
import { encryptCnic, hashCnicHmac } from '../src/common/utils/cnic-crypto.util';
import {
  PRACTITIONER_REFERENCE_PROPOSALS,
  QUALIFICATION_REFERENCE_PROPOSALS,
  SPECIALIZATION_REFERENCE_PROPOSALS,
} from '../src/config/domain-proposals';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding foundational database records...');

  // 1. System Organization for patient self-reported data
  const systemOrg = await prisma.organization.upsert({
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
  console.log(`Upserted System Organization: ${systemOrg.name} (${systemOrg.id})`);

  // 2. Demo Hospital X baseline synthetic clinical organization
  const demoHospital = await prisma.organization.upsert({
    where: { id: DEMO_HOSPITAL_X_ORGANIZATION_ID },
    update: {
      name: 'Demo Hospital X',
      typeCode: 'hospital',
      status: OrganizationStatus.verified,
      city: 'Islamabad',
      country: 'PK',
    },
    create: {
      id: DEMO_HOSPITAL_X_ORGANIZATION_ID,
      name: 'Demo Hospital X',
      typeCode: 'hospital',
      status: OrganizationStatus.verified,
      city: 'Islamabad',
      country: 'PK',
    },
  });
  console.log(`Upserted Demo Hospital: ${demoHospital.name} (${demoHospital.id})`);

  // 3. Seed Initial Master Super Admin (if not present)
  const existingSuperAdmin = await prisma.adminProfile.findFirst({
    where: {
      isSuperAdmin: true,
      user: {
        status: UserStatus.active,
      },
    },
    include: {
      user: true,
    },
  });

  if (!existingSuperAdmin) {
    if (
      process.env.NODE_ENV === 'production' &&
      (!process.env.INITIAL_SUPER_ADMIN_EMAIL || !process.env.INITIAL_SUPER_ADMIN_PASSWORD)
    ) {
      throw new Error(
        'INITIAL_SUPER_ADMIN_EMAIL and INITIAL_SUPER_ADMIN_PASSWORD must be explicitly configured in production before running seed.',
      );
    }
    const adminEmail = process.env.INITIAL_SUPER_ADMIN_EMAIL || 'master.admin@healthdastaan.com';
    const adminPassword = process.env.INITIAL_SUPER_ADMIN_PASSWORD || 'SuperAdmin@Secure2026!';
    const passwordHash = await bcrypt.hash(adminPassword, 10);

    const superAdminUser = await prisma.user.upsert({
      where: { email: adminEmail },
      update: {
        role: UserRole.admin,
        status: UserStatus.active,
      },
      create: {
        email: adminEmail,
        passwordHash,
        role: UserRole.admin,
        status: UserStatus.active,
        nationalityCode: 'PK',
      },
    });

    await prisma.adminProfile.upsert({
      where: { userId: superAdminUser.id },
      update: {
        isSuperAdmin: true,
        roles: [
          AdminRole.super_admin,
          AdminRole.verification_admin,
          AdminRole.support_admin,
          AdminRole.compliance_admin,
          AdminRole.api_control_admin,
        ],
        department: 'Master Security & Operations',
      },
      create: {
        userId: superAdminUser.id,
        isSuperAdmin: true,
        roles: [
          AdminRole.super_admin,
          AdminRole.verification_admin,
          AdminRole.support_admin,
          AdminRole.compliance_admin,
          AdminRole.api_control_admin,
        ],
        department: 'Master Security & Operations',
      },
    });

    console.log(`Seeded Initial Master Super Admin: ${adminEmail}`);
  } else {
    console.log(`Active Master Super Admin already exists: ${existingSuperAdmin.user.email}`);
  }

  // 4. Seed Essential System Feature Flags
  const defaultFlags = [
    { key: 'auth.register.patient', description: 'Patient registration endpoint' },
    { key: 'auth.register.practitioner', description: 'Practitioner registration endpoint' },
    { key: 'auth.login', description: 'User login authentication' },
    { key: 'auth.forgot_password', description: 'Forgot password reset requests' },
    { key: 'appointments', description: 'Appointments scheduling, booking, cancellation, and completion' },
    { key: 'appointments.create', description: 'Appointment booking creation' },
    { key: 'phr.document_upload', description: 'Clinical document uploads' },
    { key: 'organizations.register', description: 'Healthcare organization registration' },
    { key: 'consents.grant', description: 'Patient consent grant operations' },
    { key: 'consents.withdraw', description: 'Patient consent withdrawal operations' },
    { key: 'ai_assistant_preview', description: 'AI Assistant preview entry on patient home' },
    { key: 'instant_consultation', description: 'Doctor online availability and instant consultation requests' },
  ];

  const isProdSeed = process.env.NODE_ENV === 'production';
  for (const flag of defaultFlags) {
    const existingFlag = await prisma.systemFeatureFlag.findUnique({
      where: { key: flag.key },
    });
    if (!existingFlag) {
      await prisma.systemFeatureFlag.create({
        data: {
          key: flag.key,
          isEnabled: flag.key === 'ai_assistant_preview' ? !isProdSeed : true,
        },
      });
      console.log(`Seeded Feature Flag: ${flag.key}`);
    }
  }

  // 4b. Seed Practitioner Categories, Qualifications, and Specializations (idempotent)
  for (const qual of QUALIFICATION_REFERENCE_PROPOSALS) {
    await prisma.qualificationReference.upsert({
      where: { code: qual },
      update: { display: qual, active: true },
      create: { code: qual, display: qual, active: true },
    });
  }
  for (const spec of SPECIALIZATION_REFERENCE_PROPOSALS) {
    await prisma.specializationReference.upsert({
      where: { code: spec },
      update: { display: spec, active: true },
      create: { code: spec, display: spec, active: true },
    });
  }
  for (const cat of PRACTITIONER_REFERENCE_PROPOSALS) {
    const isActive = cat.active ?? true;
    await prisma.practitionerCategoryReference.upsert({
      where: { code: cat.code },
      update: {
        display: cat.display,
        canPrescribeMedicines: cat.proposedCapabilities.canPrescribeMedicines,
        canOrderLabTests: cat.proposedCapabilities.canOrderLabTests,
        canRecordDiagnoses: cat.proposedCapabilities.canRecordDiagnoses,
        canWriteClinicalNotes: cat.proposedCapabilities.canWriteClinicalNotes,
        active: isActive,
      },
      create: {
        code: cat.code,
        display: cat.display,
        canPrescribeMedicines: cat.proposedCapabilities.canPrescribeMedicines,
        canOrderLabTests: cat.proposedCapabilities.canOrderLabTests,
        canRecordDiagnoses: cat.proposedCapabilities.canRecordDiagnoses,
        canWriteClinicalNotes: cat.proposedCapabilities.canWriteClinicalNotes,
        active: isActive,
      },
    });
    for (const qual of cat.acceptableQualifications) {
      await prisma.practitionerCategoryQualification.upsert({
        where: { categoryCode_qualificationCode: { categoryCode: cat.code, qualificationCode: qual } },
        update: {},
        create: { categoryCode: cat.code, qualificationCode: qual },
      });
    }
    for (const spec of cat.specializations) {
      await prisma.practitionerCategorySpecialization.upsert({
        where: { categoryCode_specializationCode: { categoryCode: cat.code, specializationCode: spec } },
        update: {},
        create: { categoryCode: cat.code, specializationCode: spec },
      });
    }
  }
  console.log(`Seeded ${PRACTITIONER_REFERENCE_PROPOSALS.length} practitioner categories, ${QUALIFICATION_REFERENCE_PROPOSALS.length} qualifications, and ${SPECIALIZATION_REFERENCE_PROPOSALS.length} specializations.`);

  // 5. Non-production demo & MPI flow records (idempotent)
  if (process.env.NODE_ENV !== 'production') {
    const demoPasswordHash = await bcrypt.hash('DemoPass@2026!', 10);

    await prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(
        "SELECT set_config('app.is_admin', 'true', true), set_config('app.system_context', 'true', true), set_config('app.identity_correction', 'true', true)",
      );

      // Verification Admin for UC-04
      const verifAdminUser = await tx.user.upsert({
        where: { email: 'verification.admin@healthdastaan.com' },
        update: { role: UserRole.admin, status: UserStatus.active },
        create: {
          email: 'verification.admin@healthdastaan.com',
          passwordHash: demoPasswordHash,
          role: UserRole.admin,
          status: UserStatus.active,
          nationalityCode: 'PK',
        },
      });
      await tx.adminProfile.upsert({
        where: { userId: verifAdminUser.id },
        update: {
          isSuperAdmin: false,
          roles: [AdminRole.verification_admin],
          department: 'Practitioner & Organization Verification',
        },
        create: {
          userId: verifAdminUser.id,
          isSuperAdmin: false,
          roles: [AdminRole.verification_admin],
          department: 'Practitioner & Organization Verification',
        },
      });

      // Demo Patient for UC-01, UC-05, UC-06, UC-09, UC-12
      const demoPatientUser = await tx.user.upsert({
        where: { email: 'patient.demo@healthdastaan.com' },
        update: { role: UserRole.patient, status: UserStatus.active },
        create: {
          email: 'patient.demo@healthdastaan.com',
          phone: '+923001112233',
          passwordHash: demoPasswordHash,
          role: UserRole.patient,
          status: UserStatus.active,
          nationalityCode: 'PK',
        },
      });

      let demoPatient = await tx.patient.findUnique({
        where: { userId: demoPatientUser.id },
      });
      if (!demoPatient) {
        demoPatient = await tx.patient.create({
          data: {
            userId: demoPatientUser.id,
            createdByOrganizationId: SYSTEM_ORGANIZATION_ID,
            givenName: 'Ali',
            familyName: 'Raza',
            dob: new Date('1995-03-15'),
            gender: Gender.male,
            bloodType: 'O+',
          },
        });
      }

      const demoCnic = '6110112345671';
      const cnicKey = process.env.CNIC_ENCRYPTION_KEY;
      const cnicHmacSecret = process.env.CNIC_HMAC_SECRET;
      if (cnicKey && cnicHmacSecret) {
        const lookupHash = hashCnicHmac(demoCnic, cnicHmacSecret);
        const existingCnic = await tx.patientIdentifier.findFirst({
          where: { idType: IdentifierType.cnic, lookupHash },
        });
        if (!existingCnic) {
          await tx.patientIdentifier.create({
            data: {
              patientId: demoPatient.id,
              idType: IdentifierType.cnic,
              system: 'https://healthdastaan.com/fhir/sid/pk-cnic',
              value: encryptCnic(demoCnic, cnicKey),
              lookupHash,
              verifiedStatus: VerifiedStatus.verified,
            },
          });
        }
      }

      const existingPhone = await tx.patientIdentifier.findFirst({
        where: { patientId: demoPatient.id, idType: IdentifierType.phone },
      });
      if (!existingPhone) {
        await tx.patientIdentifier.create({
          data: {
            patientId: demoPatient.id,
            idType: IdentifierType.phone,
            system: 'https://healthdastaan.com/fhir/sid/phone',
            value: '+923001112233',
            verifiedStatus: VerifiedStatus.verified,
          },
        });
      }

      // Emergency Contact (UC-12)
      const existingContact = await tx.patientContact.findFirst({
        where: { patientId: demoPatient.id, isEmergency: true },
      });
      if (!existingContact) {
        await tx.patientContact.create({
          data: {
            patientId: demoPatient.id,
            name: 'Fatima Raza',
            relationship: 'spouse',
            phone: '+923009998877',
            isEmergency: true,
          },
        });
      }

      // Self-reported Condition & Vital Observation (UC-05, M5)
      const existingCondition = await tx.condition.findFirst({
        where: { patientId: demoPatient.id, code: '73211009' },
      });
      if (!existingCondition) {
        await tx.condition.create({
          data: {
            patientId: demoPatient.id,
            organizationId: SYSTEM_ORGANIZATION_ID,
            code: '73211009',
            codeSystem: 'http://snomed.info/sct',
            codeDisplay: 'Diabetes mellitus',
            clinicalStatus: ConditionClinicalStatus.active,
            verificationStatus: ConditionVerificationStatus.unconfirmed,
            onsetDate: new Date('2024-01-10'),
          },
        });
      }

      const existingObs = await tx.observation.findFirst({
        where: { patientId: demoPatient.id, code: '8867-4' },
      });
      if (!existingObs) {
        await tx.observation.create({
          data: {
            patientId: demoPatient.id,
            organizationId: SYSTEM_ORGANIZATION_ID,
            category: 'vital-signs',
            code: '8867-4',
            codeSystem: 'http://loinc.org',
            codeDisplay: 'Heart rate',
            valueNumeric: 74,
            unit: 'beats/minute',
            unitCode: '/min',
            effectiveTime: new Date('2026-01-15T09:00:00Z'),
          },
        });
      }

      // Approved & Pending Practitioners (UC-03, UC-04)
      const approvedDocUser = await tx.user.upsert({
        where: { email: 'dr.approved@healthdastaan.com' },
        update: { role: UserRole.practitioner, status: UserStatus.active },
        create: {
          email: 'dr.approved@healthdastaan.com',
          passwordHash: demoPasswordHash,
          role: UserRole.practitioner,
          status: UserStatus.active,
          nationalityCode: 'PK',
        },
      });
      await tx.practitioner.upsert({
        where: { userId: approvedDocUser.id },
        update: {
          verificationStatus: ApprovalStatus.approved,
        },
        create: {
          userId: approvedDocUser.id,
          givenName: 'Sara',
          familyName: 'Khan',
          category: PractitionerCategory.psychiatrist,
          registrationAuthority: 'PMDC',
          registrationNumber: '10001-P',
          verificationStatus: ApprovalStatus.approved,
        },
      });

      const pendingDocUser = await tx.user.upsert({
        where: { email: 'dr.pending@healthdastaan.com' },
        update: { role: UserRole.practitioner, status: UserStatus.active },
        create: {
          email: 'dr.pending@healthdastaan.com',
          passwordHash: demoPasswordHash,
          role: UserRole.practitioner,
          status: UserStatus.active,
          nationalityCode: 'PK',
        },
      });
      await tx.practitioner.upsert({
        where: { userId: pendingDocUser.id },
        update: {
          verificationStatus: ApprovalStatus.pending,
        },
        create: {
          userId: pendingDocUser.id,
          givenName: 'Usman',
          familyName: 'Tariq',
          category: PractitionerCategory.clinical_psychologist,
          registrationAuthority: 'PMDC',
          registrationNumber: '10002-P',
          verificationStatus: ApprovalStatus.pending,
        },
      });

      // Demo Hospital X Staff
      const staffUser = await tx.user.upsert({
        where: { email: 'staff.demo@healthdastaan.com' },
        update: { role: UserRole.org_staff, status: UserStatus.active },
        create: {
          email: 'staff.demo@healthdastaan.com',
          passwordHash: demoPasswordHash,
          role: UserRole.org_staff,
          status: UserStatus.active,
          nationalityCode: 'PK',
        },
      });
      await tx.organizationMember.upsert({
        where: {
          userId_organizationId: {
            userId: staffUser.id,
            organizationId: DEMO_HOSPITAL_X_ORGANIZATION_ID,
          },
        },
        update: { staffRole: OrgStaffRole.owner, status: MemberStatus.active },
        create: {
          userId: staffUser.id,
          organizationId: DEMO_HOSPITAL_X_ORGANIZATION_ID,
          staffRole: OrgStaffRole.owner,
          status: MemberStatus.active,
        },
      });

      // Independent Read & Write Consents (UC-06, UC-09)
      for (const accessType of [ConsentAccessType.read, ConsentAccessType.write]) {
        const existingConsent = await tx.consent.findFirst({
          where: {
            patientId: demoPatient.id,
            granteeType: ConsentGranteeType.organization,
            granteeId: DEMO_HOSPITAL_X_ORGANIZATION_ID,
            dataType: ConsentDataType.all,
            purpose: ConsentPurpose.treatment,
            accessType,
            status: ConsentStatus.active,
          },
        });
        if (!existingConsent) {
          await tx.consent.create({
            data: {
              patientId: demoPatient.id,
              granteeType: ConsentGranteeType.organization,
              granteeId: DEMO_HOSPITAL_X_ORGANIZATION_ID,
              dataType: ConsentDataType.all,
              purpose: ConsentPurpose.treatment,
              accessType,
              status: ConsentStatus.active,
              periodEnd: new Date('2027-12-31T23:59:59Z'),
            },
          });
        }
      }

      // MPI Duplicate Review Candidate Pair
      const existingMpiTask = await tx.identityReviewTask.findFirst({
        where: {
          matchReason: { contains: 'demo_seed_mpi_pair' },
        },
      });
      if (!existingMpiTask) {
        const candA = await tx.patient.create({
          data: {
            createdByOrganizationId: DEMO_HOSPITAL_X_ORGANIZATION_ID,
            givenName: 'Ayesha',
            familyName: 'Siddiqui',
            dob: new Date('1992-05-14'),
            gender: Gender.female,
          },
        });
        const candB = await tx.patient.create({
          data: {
            createdByOrganizationId: SYSTEM_ORGANIZATION_ID,
            givenName: 'Ayesha M.',
            familyName: 'Siddiqui',
            dob: new Date('1992-05-14'),
            gender: Gender.female,
          },
        });
        await tx.patientIdentifier.createMany({
          data: [
            {
              patientId: candA.id,
              idType: IdentifierType.phone,
              system: 'https://healthdastaan.com/fhir/sid/phone',
              value: '+923215554433',
              verifiedStatus: VerifiedStatus.unverified,
            },
            {
              patientId: candB.id,
              idType: IdentifierType.phone,
              system: 'https://healthdastaan.com/fhir/sid/phone',
              value: '+923215554433',
              verifiedStatus: VerifiedStatus.unverified,
            },
          ],
        });
        await tx.identityReviewTask.create({
          data: {
            patientId: candA.id,
            candidatePatientId: candB.id,
            organizationId: DEMO_HOSPITAL_X_ORGANIZATION_ID,
            matchScore: 85,
            matchReason: 'exact_dob, exact_phone, fuzzy_name, demo_seed_mpi_pair',
            status: IdentityReviewStatus.open,
          },
        });
      }
    }, { maxWait: 10000, timeout: 30000 });

    console.log('Seeded non-production demo & MPI flow records.');
  }

  console.log('Database seed completed successfully.');
}

main()
  .catch((e) => {
    console.error('Database seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
