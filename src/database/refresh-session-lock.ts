import { Prisma } from '@prisma/client';

// Serialize token rotation with activity updates and revocations for the same user.
export async function lockRefreshSessions(tx: Prisma.TransactionClient, userId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${userId}::text, 187421))`;
}
