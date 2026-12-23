import { Injectable, Logger } from '@nestjs/common';
import { AuditRepository } from './audit.repository';
import { ActorType, AuditOutcome, Prisma } from '@prisma/client';
import { buildCursorWhere, encodeCursor } from 'src/common/dto/pagination.dto';

export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;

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
  metadata?: Prisma.InputJsonValue | Record<string, any>;
  critical?: boolean;
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly auditRepository: AuditRepository) {}

  private mapCreateInput(params: CreateAuditLogParams): Prisma.AuditLogUncheckedCreateInput {
    return {
      actorType:
        params.actorType || (params.actorApiClientId ? ActorType.api_client : ActorType.user),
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
      metadata: (params.metadata as Prisma.InputJsonValue) || undefined,
    };
  }

  /**
   * Records an audit log entry.
   * If critical=true (default for security/consent mutations), errors propagate to fail-closed.
   */
  async log(params: CreateAuditLogParams) {
    try {
      return await this.auditRepository.create(this.mapCreateInput(params));
    } catch (err) {
      this.logger.error(`Failed to record audit log for action ${params.actionCode}: ${err}`);
      if (params.critical) {
        throw err;
      }
      return null;
    }
  }

  /**
   * Records an audit log entry within an existing Prisma transaction.
   * Guarantees atomic transactionality with parent resource mutation.
   */
  async logInTransaction(tx: Prisma.TransactionClient, params: CreateAuditLogParams) {
    return this.auditRepository.createInTransaction(tx, this.mapCreateInput(params));
  }

  async findAuditLogs(filters: {
    actorUserId?: string;
    actionCode?: string;
    resourceType?: string;
    resourceId?: string;
    startDate?: Date;
    endDate?: Date;
    cursor?: string;
    page?: number;
    limit?: number;
  }) {
    const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, filters.limit || DEFAULT_PAGE_SIZE));

    const where: Prisma.AuditLogWhereInput = {};
    if (filters.actorUserId) where.actorUserId = filters.actorUserId;
    if (filters.actionCode)
      where.actionCode = { contains: filters.actionCode, mode: 'insensitive' };
    if (filters.resourceType) where.resourceType = filters.resourceType;
    if (filters.resourceId) where.resourceId = filters.resourceId;
    if (filters.startDate || filters.endDate) {
      where.recordedAt = {};
      if (filters.startDate) where.recordedAt.gte = filters.startDate;
      if (filters.endDate) where.recordedAt.lte = filters.endDate;
    }

    const mapItem = (item: any) => {
      const actorName =
        item.actorUser?.adminProfile?.fullName ||
        (item.actorUser?.role === 'admin' ? 'Name not set' : null);
      return {
        ...item,
        actorName,
        actorUser: item.actorUser
          ? {
              ...item.actorUser,
              fullName: actorName,
            }
          : null,
      };
    };

    if (filters.cursor) {
      const cursorWhere = buildCursorWhere(filters.cursor, 'recordedAt');
      const rows = await this.auditRepository.findMany({
        where: cursorWhere ? { AND: [where, cursorWhere] } : where,
        orderBy: [{ recordedAt: 'desc' }, { id: 'desc' }],
        take: limit + 1,
        include: {
          actorUser: {
            select: {
              id: true,
              email: true,
              phone: true,
              role: true,
              adminProfile: { select: { fullName: true } },
            },
          },
        },
      });
      const hasMore = rows.length > limit;
      const sliced = hasMore ? rows.slice(0, limit) : rows;
      const last = sliced.length > 0 ? sliced[sliced.length - 1] : null;
      const mapped = sliced.map(mapItem);
      return {
        data: mapped,
        items: mapped,
        meta: {
          nextCursor: hasMore && last ? encodeCursor(last.recordedAt, last.id) : null,
          limit,
        },
      };
    }

    const page = Math.max(1, filters.page || 1);
    const skip = (page - 1) * limit;

    const [total, items] = await Promise.all([
      this.auditRepository.count(where),
      this.auditRepository.findMany({
        where,
        orderBy: [{ recordedAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
        include: {
          actorUser: {
            select: {
              id: true,
              email: true,
              phone: true,
              role: true,
              adminProfile: {
                select: { fullName: true },
              },
            },
          },
        },
      }),
    ]);

    const mapped = items.map(mapItem);
    const last = items.length > 0 ? items[items.length - 1] : null;
    const hasMore = skip + items.length < total;
    return {
      data: mapped,
      items: mapped,
      meta: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
        nextCursor: hasMore && last ? encodeCursor(last.recordedAt, last.id) : null,
      },
    };
  }
}
