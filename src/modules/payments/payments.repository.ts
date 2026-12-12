import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { DbContext } from 'src/database/db-context';
import { PrismaService } from 'src/database/prisma.service';

@Injectable()
export class PaymentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  withContext<T>(context: DbContext, operation: (tx: Prisma.TransactionClient) => Promise<T>) {
    return this.prisma.withContext(context, operation);
  }

  // All payment mutations for an existing appointment take the appointment row lock first.
  async lockAppointment(tx: Prisma.TransactionClient, id: string) {
    await tx.$queryRaw`SELECT id FROM appointments WHERE id = ${id}::uuid FOR UPDATE`;
  }
}
