import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/database/prisma.service';
import { DbContext } from 'src/database/db-context';
import { buildCursorWhere, encodeCursor } from 'src/common/dto/pagination.dto';
import {
  Prisma,
  ConsentStatus,
  ConsentGranteeType,
  ConsentDataType,
  ConsentPurpose,
  ConsentAccessType,
  AuditOutcome,
} from '@prisma/client';
import { QueryConsentsDto, QueryReceivedConsentsDto, QueryAccessLogDto } from './dto';
import { DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE } from './consent.constants';

@Injectable()
export class ConsentRepository {
  constructor(private readonly prisma: PrismaService) {}

  // ============================================================================
  // 1. CONSENT MUTATIONS (Scoped with RLS DbContext)
  // ============================================================================

  async withTransaction<T>(
    ctx: DbContext,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.withContext(ctx, fn);
  }

  async createConsentInTransaction(
    tx: Prisma.TransactionClient,
    data: Prisma.ConsentUncheckedCreateInput,
  ) {
    return tx.consent.create({
      data,
      include: {
        patient: {
          select: {
            id: true,
            givenName: true,
            familyName: true,
          },
        },
      },
    });
  }

  async createConsent(data: Prisma.ConsentUncheckedCreateInput, ctx: DbContext) {
    return this.prisma.withContext(ctx, (tx) =>
      tx.consent.create({
        data,
        include: {
          patient: {
            select: {
              id: true,
              givenName: true,
              familyName: true,
            },
          },
        },
      }),
    );
  }

  async findConsentById(id: string, ctx?: DbContext) {
    if (ctx) {
      return this.prisma.withContext(ctx, (tx) =>
        tx.consent.findUnique({
          where: { id },
          include: {
            patient: {
              select: {
                id: true,
                givenName: true,
                familyName: true,
              },
            },
          },
        }),
      );
    }

    return this.prisma.consent.findUnique({
      where: { id },
      include: {
        patient: {
          select: {
            id: true,
            givenName: true,
            familyName: true,
          },
        },
      },
    });
  }

  async findConsentByIdUnscoped(id: string) {
    return this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.consent.findUnique({
        where: { id },
        select: {
          id: true,
          patientId: true,
        },
      }),
    );
  }

  async updateConsentInTransaction(
    tx: Prisma.TransactionClient,
    id: string,
    data: Prisma.ConsentUpdateInput,
  ) {
    return tx.consent.update({
      where: { id },
      data,
      include: {
        patient: {
          select: {
            id: true,
            givenName: true,
            familyName: true,
          },
        },
      },
    });
  }

  async updateConsent(id: string, data: Prisma.ConsentUpdateInput, ctx: DbContext) {
    return this.prisma.withContext(ctx, (tx) =>
      tx.consent.update({
        where: { id },
        data,
        include: {
          patient: {
            select: {
              id: true,
              givenName: true,
              familyName: true,
            },
          },
        },
      }),
    );
  }

  /**
   * Deletion hook: deletes all vector embeddings tied to the withdrawn consent.
   */
  async deletePatientEmbeddingsByConsentId(
    consentId: string,
    patientId: string,
    ctx: DbContext,
  ): Promise<number> {
    const result = await this.prisma.withContext(ctx, (tx) =>
      tx.patientEmbedding.deleteMany({
        where: {
          consentId,
          patientId,
        },
      }),
    );
    return result.count;
  }

  // ============================================================================
  // 2. CONSENT QUERIES
  // ============================================================================

  async findMyConsents(patientId: string, filters: QueryConsentsDto, ctx: DbContext) {
    const page = Math.max(1, filters.page || 1);
    const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, filters.limit || DEFAULT_PAGE_SIZE));
    const skip = (page - 1) * limit;

    const where: Prisma.ConsentWhereInput = {
      patientId,
    };

    if (filters.status) where.status = filters.status;
    if (filters.granteeType) where.granteeType = filters.granteeType;
    if (filters.granteeId) where.granteeId = filters.granteeId;
    if (filters.dataType) where.dataType = filters.dataType;
    if (filters.purpose) where.purpose = filters.purpose;
    if (filters.accessType) where.accessType = filters.accessType;

    return this.prisma.withContext(ctx, async (tx) => {
      const [total, items] = await Promise.all([
        tx.consent.count({ where }),
        tx.consent.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip,
          take: limit,
          include: {
            patient: {
              select: {
                id: true,
                givenName: true,
                familyName: true,
              },
            },
          },
        }),
      ]);

      const totalPages = Math.ceil(total / limit);

      return {
        items,
        meta: {
          page,
          limit,
          total,
          totalPages,
        },
      };
    });
  }

  async findReceivedConsents(
    granteeType: ConsentGranteeType,
    granteeIds: string[],
    filters: QueryReceivedConsentsDto,
    ctx?: DbContext,
  ) {
    const page = Math.max(1, filters.page || 1);
    const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, filters.limit || DEFAULT_PAGE_SIZE));
    const skip = (page - 1) * limit;

    const where: Prisma.ConsentWhereInput = {
      granteeType,
      granteeId: { in: granteeIds },
    };

    if (filters.status) {
      where.status = filters.status;
      if (filters.status === ConsentStatus.active) {
        const now = new Date();
        where.withdrawnAt = null;
        where.periodStart = { lte: now };
        where.periodEnd = { gt: now };
      }
    } else {
      const now = new Date();
      where.status = ConsentStatus.active;
      where.withdrawnAt = null;
      where.periodStart = { lte: now };
      where.periodEnd = { gt: now };
    }

    if (filters.dataType) where.dataType = filters.dataType;
    if (filters.purpose) where.purpose = filters.purpose;

    const effectiveCtx: DbContext =
      ctx ??
      (granteeType === ConsentGranteeType.practitioner
        ? { practitionerId: granteeIds[0] }
        : granteeIds.length === 1
          ? { organizationId: granteeIds[0] }
          : { systemContext: true });

    const [total, consents] = await this.prisma.withContext(effectiveCtx, (tx) =>
      Promise.all([
        tx.consent.count({ where }),
        tx.consent.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip,
          take: limit,
        }),
      ]),
    );

    const patientIds = Array.from(new Set(consents.map((c) => c.patientId)));
    const patients =
      patientIds.length > 0
        ? await this.prisma.withContext(
            { ...effectiveCtx, authorizedPatientIds: patientIds },
            (tx) =>
              tx.patient.findMany({
                where: { id: { in: patientIds } },
                select: {
                  id: true,
                  givenName: true,
                  familyName: true,
                  gender: true,
                  dob: true,
                },
              }),
          )
        : [];
    const patientMap = new Map(patients.map((p) => [p.id, p]));
    const items = consents.map((c) => ({
      ...c,
      patient: patientMap.get(c.patientId) ?? null,
    }));

    const totalPages = Math.ceil(total / limit);

    return {
      items,
      meta: {
        page,
        limit,
        total,
        totalPages,
      },
    };
  }

  async findStaleActiveConsents(now: Date, limit: number = MAX_PAGE_SIZE) {
    return this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.consent.findMany({
        where: {
          status: ConsentStatus.active,
          periodEnd: { lt: now },
        },
        take: limit,
        select: {
          id: true,
          patientId: true,
          periodEnd: true,
        },
      }),
    );
  }

  async updateConsentStatus(id: string, status: ConsentStatus) {
    return this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.consent.update({
        where: { id },
        data: { status },
      }),
    );
  }

  // ============================================================================
  // 3. CENTRAL CONSENT CHECK & AUTHORIZATION (Internal Service)
  // ============================================================================

  /**
   * Evaluates if there is an active, valid consent covering the specified parameters.
   * Treats dataType 'all' as covering any requested clinical sub-type.
   */
  async findActiveConsentMatch(params: {
    patientId: string;
    granteeType: ConsentGranteeType;
    granteeId: string;
    dataType: ConsentDataType;
    purpose: ConsentPurpose;
    accessType?: ConsentAccessType;
    now?: Date;
    ctx?: DbContext;
    period?: { start: Date; end: Date };
  }, transaction?: Prisma.TransactionClient) {
    const now = params.now || new Date();

    const allowedDataTypes = [params.dataType];
    if (params.dataType !== ConsentDataType.all) {
      allowedDataTypes.push(ConsentDataType.all);
    }

    const effectiveCtx: DbContext =
      params.ctx ?? {
        patientId: params.patientId,
        ...(params.granteeType === ConsentGranteeType.practitioner
          ? { practitionerId: params.granteeId }
          : { organizationId: params.granteeId }),
      };

    const lookup = (tx: Prisma.TransactionClient) =>
      tx.consent.findFirst({
        where: {
          patientId: params.patientId,
          granteeType: params.granteeType,
          granteeId: params.granteeId,
          status: ConsentStatus.active,
          purpose: params.purpose,
          ...(params.accessType ? { accessType: params.accessType } : {}),
          dataType: { in: allowedDataTypes },
          periodStart: { lte: params.period?.end ?? now },
          periodEnd: { gte: params.period?.start ?? now },
        },
      });
    return transaction ? lookup(transaction) : this.prisma.withContext(effectiveCtx, lookup);
  }

  /**
   * Retrieves list of patient IDs who have granted active consent to this grantee.
   */
  async findAuthorizedPatientIds(params: {
    granteeType: ConsentGranteeType;
    granteeId: string;
    dataType?: ConsentDataType;
    purpose?: ConsentPurpose;
    accessType?: ConsentAccessType;
    now?: Date;
  }): Promise<string[]> {
    const now = params.now || new Date();

    const where: Prisma.ConsentWhereInput = {
      granteeType: params.granteeType,
      granteeId: params.granteeId,
      status: ConsentStatus.active,
      periodStart: { lte: now },
      periodEnd: { gte: now },
    };

    if (params.dataType) {
      const allowedDataTypes = [params.dataType];
      if (params.dataType !== ConsentDataType.all) {
        allowedDataTypes.push(ConsentDataType.all);
      }
      where.dataType = { in: allowedDataTypes };
    }

    if (params.purpose) {
      where.purpose = params.purpose;
    }

    if (params.accessType) {
      where.accessType = params.accessType;
    }

    const effectiveCtx: DbContext =
      params.granteeType === ConsentGranteeType.practitioner
        ? { practitionerId: params.granteeId }
        : { organizationId: params.granteeId };

    const records = await this.prisma.withContext(effectiveCtx, (tx) =>
      tx.consent.findMany({
        where,
        select: { patientId: true },
        distinct: ['patientId'],
      }),
    );

    return records.map((r) => r.patientId);
  }

  // ============================================================================
  // 4. ENTITY & MEMBERSHIP LOOKUPS (Zero-Trust Validation)
  // ============================================================================

  async findPatientByUserId(userId: string) {
    return this.prisma.withContext({ userId }, (tx) =>
      tx.patient.findUnique({
        where: { userId },
        select: { id: true, userId: true, givenName: true, familyName: true },
      }),
    );
  }

  async findPractitionerByUserId(userId: string) {
    return this.prisma.practitioner.findUnique({
      where: { userId },
      select: {
        id: true,
        userId: true,
        givenName: true,
        familyName: true,
        registrationNumber: true,
        verificationStatus: true,
      },
    });
  }

  async findPractitionerById(id: string) {
    return this.prisma.practitioner.findUnique({
      where: { id },
      select: {
        id: true,
        givenName: true,
        familyName: true,
        category: true,
        registrationNumber: true,
        verificationStatus: true,
      },
    });
  }

  async findPractitionersByIds(ids: string[]) {
    if (ids.length === 0) return [];
    return this.prisma.practitioner.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        givenName: true,
        familyName: true,
        category: true,
        registrationNumber: true,
        verificationStatus: true,
      },
    });
  }

  async findOrganizationById(id: string) {
    return this.prisma.organization.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        typeCode: true,
        status: true,
        isSystem: true,
      },
    });
  }

  async findOrganizationsByIds(ids: string[]) {
    if (ids.length === 0) return [];
    return this.prisma.organization.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        name: true,
        typeCode: true,
        status: true,
        isSystem: true,
      },
    });
  }

  async findUserOrganizationMemberships(userId: string) {
    return this.prisma.organizationMember.findMany({
      where: {
        userId,
        status: 'active',
        organization: {
          status: 'verified',
        },
      },
      select: {
        organizationId: true,
        staffRole: true,
        organization: {
          select: {
            id: true,
            name: true,
            typeCode: true,
            status: true,
          },
        },
      },
    });
  }

  // ============================================================================
  // 5. PATIENT ACCESS LOGS (Forensic Read with RLS DbContext)
  // ============================================================================

  async findPatientAccessLogs(patientId: string, filters: QueryAccessLogDto, ctx: DbContext) {
    const page = Math.max(1, filters.page || 1);
    const limit = Math.min(MAX_PAGE_SIZE, Math.max(1, filters.limit || DEFAULT_PAGE_SIZE));
    const skip = (page - 1) * limit;

    const where: Prisma.AuditLogWhereInput = {
      patientId,
    };

    if (filters.actionCode) {
      where.actionCode = { contains: filters.actionCode, mode: 'insensitive' };
    }
    if (filters.outcome) {
      where.outcome = filters.outcome;
    }
    if (filters.from || filters.to) {
      where.recordedAt = {};
      if (filters.from) where.recordedAt.gte = new Date(filters.from);
      if (filters.to) where.recordedAt.lte = new Date(filters.to);
    }

    return this.prisma.withContext(ctx, async (tx) => {
      if (filters.cursor) {
        const cursorWhere = buildCursorWhere(filters.cursor, 'recordedAt');
        const rows = await tx.auditLog.findMany({
          where: cursorWhere ? { AND: [where, cursorWhere] } : where,
          orderBy: [{ recordedAt: 'desc' }, { id: 'desc' }],
          take: limit + 1,
          select: {
            id: true,
            actionCode: true,
            resourceType: true,
            resourceId: true,
            outcome: true,
            recordedAt: true,
            metadata: true,
            actorType: true,
            actorUser: { select: { id: true, role: true } },
          },
        });
        const hasMore = rows.length > limit;
        const data = hasMore ? rows.slice(0, limit) : rows;
        const last = data.length > 0 ? data[data.length - 1] : null;
        return {
          data,
          items: data,
          meta: {
            nextCursor: hasMore && last ? encodeCursor(last.recordedAt, last.id) : null,
            limit,
          },
        };
      }

      const [total, items] = await Promise.all([
        tx.auditLog.count({ where }),
        tx.auditLog.findMany({
          where,
          orderBy: [{ recordedAt: 'desc' }, { id: 'desc' }],
          skip,
          take: limit,
          select: {
            id: true,
            actionCode: true,
            resourceType: true,
            resourceId: true,
            outcome: true,
            recordedAt: true,
            metadata: true,
            actorType: true,
            actorUser: {
              select: {
                id: true,
                role: true,
              },
            },
            organization: {
              select: {
                id: true,
                name: true,
                typeCode: true,
              },
            },
          },
        }),
      ]);

      const totalPages = Math.ceil(total / limit);

      return {
        items,
        meta: {
          page,
          limit,
          total,
          totalPages,
        },
      };
    });
  }

  async findActiveConsentsForGrantees(
    grantees: Array<{ granteeType: ConsentGranteeType; granteeId: string }>,
    patientId?: string,
  ) {
    if (grantees.length === 0) return [];
    const now = new Date();

    const consents = await this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.consent.findMany({
        where: {
          status: ConsentStatus.active,
          periodStart: { lte: now },
          periodEnd: { gt: now },
          ...(patientId ? { patientId } : {}),
          OR: grantees.map((g) => ({
            granteeType: g.granteeType,
            granteeId: g.granteeId,
          })),
        },
        orderBy: { periodEnd: 'asc' },
      }),
    );

    const patientIds = Array.from(new Set(consents.map((c) => c.patientId)));
    const patients =
      patientIds.length > 0
        ? await this.prisma.withContext(
            { authorizedPatientIds: patientIds, systemContext: true },
            (tx) =>
              tx.patient.findMany({
                where: { id: { in: patientIds } },
                select: {
                  id: true,
                  givenName: true,
                  familyName: true,
                  dob: true,
                  gender: true,
                },
              }),
          )
        : [];
    const patientMap = new Map(patients.map((p) => [p.id, p]));

    return consents.map((c) => ({
      ...c,
      patient: patientMap.get(c.patientId) ?? null,
    }));
  }
}
