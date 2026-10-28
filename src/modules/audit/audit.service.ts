import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from 'src/database/prisma.service';
import { ActorType, AuditOutcome } from '@prisma/client';

export interface CreateAuditLogParams {
  actorType?: ActorType;
  actorUserId?: string | null;
  actorApiClientId?: string | null;
  patientId?: string | null;
  organizationId?: string | null;
  actionCode: string;
  resourceType?: string | null;
  resourceId?: string | null;
  outcome?: AuditOutcome;
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
  metadata?: any;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async log(params: CreateAuditLogParams) {
    try {
      return await this.prisma.auditLog.create({
        data: {
          actorType:
            params.actorType ||
            (params.actorApiClientId ? ActorType.api_client : ActorType.user),
          actorUserId: params.actorUserId || null,
          actorApiClientId: params.actorApiClientId || null,
          patientId: params.patientId || null,
          organizationId: params.organizationId || null,
          actionCode: params.actionCode,
          resourceType: params.resourceType || null,
          resourceId: params.resourceId || null,
          outcome: params.outcome || AuditOutcome.success,
          ipAddress: params.ipAddress || null,
          userAgent: params.userAgent || null,
          requestId: params.requestId || null,
          metadata: params.metadata || undefined,
        },
      });
    } catch (err) {
      this.logger.error(`Failed to record audit log for action ${params.actionCode}: ${err}`);
      return null;
    }
  }

  async findAuditLogs(filters: {
    actorUserId?: string;
    actionCode?: string;
    resourceType?: string;
    resourceId?: string;
    startDate?: Date;
    endDate?: Date;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(1, filters.page || 1);
    const limit = Math.min(100, Math.max(1, filters.limit || 20));
    const skip = (page - 1) * limit;

    const where: any = {};
    if (filters.actorUserId) where.actorUserId = filters.actorUserId;
    if (filters.actionCode) where.actionCode = { contains: filters.actionCode, mode: 'insensitive' };
    if (filters.resourceType) where.resourceType = filters.resourceType;
    if (filters.resourceId) where.resourceId = filters.resourceId;
    if (filters.startDate || filters.endDate) {
      where.recordedAt = {};
      if (filters.startDate) where.recordedAt.gte = filters.startDate;
      if (filters.endDate) where.recordedAt.lte = filters.endDate;
    }

    const [total, items] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: { recordedAt: 'desc' },
        skip,
        take: limit,
        include: {
          actorUser: {
            select: {
              id: true,
              email: true,
              phone: true,
              role: true,
            },
          },
        },
      }),
    ]);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }
}

