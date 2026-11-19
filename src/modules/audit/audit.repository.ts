import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/database/prisma.service';
import { Prisma } from '@prisma/client';

@Injectable()
export class AuditRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(data: Prisma.AuditLogUncheckedCreateInput) {
    return this.prisma.auditLog.create({ data });
  }

  async createInTransaction(
    tx: Prisma.TransactionClient,
    data: Prisma.AuditLogUncheckedCreateInput,
  ) {
    return tx.auditLog.create({ data });
  }

  async count(where: Prisma.AuditLogWhereInput) {
    return this.prisma.auditLog.count({ where });
  }

  async findMany(params: {
    where: Prisma.AuditLogWhereInput;
    orderBy?: Prisma.AuditLogOrderByWithRelationInput;
    skip?: number;
    take?: number;
    include?: Prisma.AuditLogInclude;
  }) {
    return this.prisma.auditLog.findMany(params);
  }
}
