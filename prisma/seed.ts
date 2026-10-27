import { PrismaClient, OrganizationStatus } from '@prisma/client';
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
