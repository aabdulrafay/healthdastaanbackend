import {
  PrismaClient,
  OrganizationStatus,
  UserRole,
  UserStatus,
  AdminRole,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import {
  SYSTEM_ORGANIZATION_ID,
  DEMO_HOSPITAL_X_ORGANIZATION_ID,
} from '../src/database/constants';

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
    { key: 'appointments.create', description: 'Appointment booking creation' },
    { key: 'phr.document_upload', description: 'Clinical document uploads' },
    { key: 'organizations.register', description: 'Healthcare organization registration' },
    { key: 'consents.grant', description: 'Patient consent grant operations' },
    { key: 'consents.withdraw', description: 'Patient consent withdrawal operations' },
  ];

  for (const flag of defaultFlags) {
    const existingFlag = await prisma.systemFeatureFlag.findUnique({
      where: { key: flag.key },
    });
    if (!existingFlag) {
      await prisma.systemFeatureFlag.create({
        data: {
          key: flag.key,
          isEnabled: true,
        },
      });
      console.log(`Seeded Feature Flag: ${flag.key}`);
    }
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
