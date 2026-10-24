import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  // Stub seed: No domain or business tables exist in initial setup.
  // When domain models are created, seed only SYNTHETIC test data.
  // Real patient data or actual PII is strictly prohibited.
  console.log('Database seed completed successfully (stub - no domain tables yet).');
}

main()
  .catch((e) => {
    console.error('Database seed error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
