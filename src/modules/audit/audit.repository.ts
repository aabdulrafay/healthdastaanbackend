import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/database/prisma.service';
import { DbContext } from 'src/database/db-context';
import { Prisma } from '@prisma/client';

@Injectable()
export class AuditRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: Prisma.AuditLogUncheckedCreateInput, ctx?: DbContext) {
    const effectiveCtx: DbContext = ctx ?? {
      userId: data.actorUserId ?? undefined,
      patientId: data.patientId ?? undefined,
      organizationId: data.organizationId ?? undefined,
      systemContext: true,
    };
    return this.prisma.withContext(effectiveCtx, (tx) => tx.auditLog.create({ data }));
  }

  async createInTransaction(
    tx: Prisma.TransactionClient,
    data: Prisma.AuditLogUncheckedCreateInput,
  ) {
    return tx.auditLog.create({ data });
  }

  async count(where: Prisma.AuditLogWhereInput, ctx?: DbContext) {
    return this.prisma.withContext(ctx ?? { isAdmin: true }, (tx) => tx.auditLog.count({ where }));
  }

  async findMany(
    params: {
      where: Prisma.AuditLogWhereInput;
      orderBy?: Prisma.AuditLogOrderByWithRelationInput;
      skip?: number;
      take?: number;
      include?: Prisma.AuditLogInclude;
    },
    ctx?: DbContext,
  ) {
    return this.prisma.withContext(ctx ?? { isAdmin: true }, (tx) => tx.auditLog.findMany(params));
  }
}
