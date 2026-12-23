import { Injectable } from '@nestjs/common';
import { ApprovalStatus, OrganizationStatus, Prisma, User, UserStatus } from '@prisma/client';
import { lockRefreshSessions } from 'src/database/refresh-session-lock';
import { PrismaService } from 'src/database/prisma.service';
import { ListPractitionersQueryDto, ListUsersQueryDto } from './dto';

@Injectable()
export class AdminRepository {
  constructor(private readonly prisma: PrismaService) {}

  async transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(fn, { maxWait: 10000, timeout: 20000 });
  }

  async findUserById(id: string) {
    return this.prisma.user.findUnique({
      where: { id },
      include: {
        patient: {
          include: {
            identifiers: true,
          },
        },
        practitioner: true,
        adminProfile: {
          include: {
            assignedByUser: {
              select: {
                id: true,
                email: true,
                role: true,
              },
            },
          },
        },
        blockedByUser: {
          select: {
            id: true,
            email: true,
            role: true,
          },
        },
        _count: {
          select: {
            refreshTokens: {
              where: {
                revokedAt: null,
                expiresAt: { gt: new Date() },
              },
            },
          },
        },
      },
    });
  }

  async findUsers(query: ListUsersQueryDto) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const where: Prisma.UserWhereInput = {};
    const andConditions: Prisma.UserWhereInput[] = [];

    if (query.role) {
      if (query.role === 'practitioner') {
        andConditions.push({ OR: [{ role: 'practitioner' }, { practitioner: { isNot: null } }] });
      } else if (query.role === 'patient') {
        andConditions.push({ OR: [{ role: 'patient' }, { patient: { isNot: null } }] });
      } else {
        andConditions.push({ role: query.role });
      }
    }

    if (query.status) {
      where.status = query.status;
    }

    if (query.search && query.search.trim()) {
      const s = query.search.trim();
      andConditions.push({
        OR: [
          { email: { contains: s, mode: 'insensitive' } },
          { phone: { contains: s } },
          { patient: { givenName: { contains: s, mode: 'insensitive' } } },
          { patient: { familyName: { contains: s, mode: 'insensitive' } } },
          { practitioner: { givenName: { contains: s, mode: 'insensitive' } } },
          { practitioner: { familyName: { contains: s, mode: 'insensitive' } } },
        ],
      });
    }

    if (andConditions.length > 0) {
      where.AND = andConditions;
    }

    const [total, items] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
        include: {
          patient: true,
          practitioner: true,
          adminProfile: true,
          _count: {
            select: {
              refreshTokens: {
                where: {
                  revokedAt: null,
                  expiresAt: { gt: new Date() },
                },
              },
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

  async updateUserStatus(
    userId: string,
    data: {
      status: UserStatus;
      blockedReason?: string | null;
      blockedAt?: Date | null;
      blockedBy?: string | null;
    },
    tx?: Prisma.TransactionClient,
  ): Promise<User> {
    const client = tx || this.prisma;
    return client.user.update({
      where: { id: userId },
      data,
    });
  }

  async revokeUserTokens(userId: string, tx?: Prisma.TransactionClient): Promise<number> {
    if (!tx) return this.transaction((client) => this.revokeUserTokens(userId, client));
    await lockRefreshSessions(tx, userId);
    const result = await tx.refreshToken.updateMany({
      where: {
        userId,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
    return result.count;
  }

  async findAdmins(query?: { page?: number; limit?: number }) {
    const page = Math.max(1, query?.page ?? 1);
    const limit = Math.min(100, Math.max(1, query?.limit ?? 20));
    const skip = (page - 1) * limit;
    const where: Prisma.UserWhereInput = {
      OR: [{ role: 'admin' }, { adminProfile: { isNot: null } }],
    };
    const [total, data] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
        include: {
          adminProfile: {
            include: {
              assignedByUser: {
                select: {
                  id: true,
                  email: true,
                  role: true,
                },
              },
            },
          },
        },
      }),
    ]);
    return {
      data,
      meta: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async countSuperAdmins(): Promise<number> {
    return this.prisma.adminProfile.count({
      where: {
        isSuperAdmin: true,
        user: {
          status: 'active',
        },
      },
    });
  }

  async findUserByEmail(email: string) {
    return this.prisma.user.findFirst({
      where: {
        email: {
          equals: email.trim().toLowerCase(),
          mode: 'insensitive',
        },
      },
      include: {
        adminProfile: true,
      },
    });
  }

  async findUserByPhone(phone: string) {
    return this.prisma.user.findFirst({
      where: {
        phone: phone.trim(),
      },
      include: {
        adminProfile: true,
      },
    });
  }

  async createAdminUser(
    userData: Prisma.UserCreateInput,
    profileData: Prisma.AdminProfileUncheckedCreateWithoutUserInput,
    tx?: Prisma.TransactionClient,
  ) {
    const client = tx || this.prisma;
    return client.user.create({
      data: {
        ...userData,
        adminProfile: {
          create: profileData,
        },
      },
      include: {
        adminProfile: true,
      },
    });
  }

  async updateAdminProfile(
    userId: string,
    data: Prisma.AdminProfileUpdateInput,
    tx?: Prisma.TransactionClient,
  ) {
    const client = tx || this.prisma;
    return client.adminProfile.update({
      where: { userId },
      data,
    });
  }

  async deleteAdminUser(userId: string, tx?: Prisma.TransactionClient) {
    const client = tx || this.prisma;
    await client.adminProfile.deleteMany({ where: { userId } });
    return client.user.delete({ where: { id: userId } });
  }

  async findPractitioners(query: ListPractitionersQueryDto) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const where: Prisma.PractitionerWhereInput = {};

    const effectiveStatus = query.status || query.verificationStatus;
    if (effectiveStatus) {
      where.verificationStatus = effectiveStatus;
    }

    if (query.search && query.search.trim()) {
      const s = query.search.trim();
      where.OR = [
        { givenName: { contains: s, mode: 'insensitive' } },
        { familyName: { contains: s, mode: 'insensitive' } },
        { registrationNumber: { contains: s, mode: 'insensitive' } },
        { user: { email: { contains: s, mode: 'insensitive' } } },
        { user: { phone: { contains: s } } },
      ];
    }

    const [total, items] = await Promise.all([
      this.prisma.practitioner.count({ where }),
      this.prisma.practitioner.findMany({
        where,
        orderBy: [{ verificationStatus: 'asc' }, { createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
        include: {
          user: {
            select: {
              id: true,
              email: true,
              phone: true,
              role: true,
              status: true,
              nationalityCode: true,
              emailVerifiedAt: true,
              phoneVerifiedAt: true,
              createdAt: true,
            },
          },
          credentials: {
            orderBy: { createdAt: 'desc' },
          },
          verifiedByUser: {
            select: {
              id: true,
              email: true,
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

  async findPractitionerById(id: string) {
    // Admin RLS context is required: practitioner qualification and
    // specialization rows are hidden from reads without it (fail-closed).
    return this.prisma.withContext({ isAdmin: true }, (tx) => tx.practitioner.findUnique({
      where: { id },
      include: {
        categoryReference: {
          include: {
            qualifications: true,
            specializations: true,
          },
        },
        qualifications: {
          include: { qualification: true },
        },
        specializations: {
          include: { specialization: true },
        },
        user: {
          select: {
            id: true,
            email: true,
            phone: true,
            role: true,
            status: true,
            nationalityCode: true,
            emailVerifiedAt: true,
            phoneVerifiedAt: true,
            createdAt: true,
          },
        },
        credentials: {
          orderBy: { createdAt: 'desc' },
        },
        verifiedByUser: {
          select: {
            id: true,
            email: true,
          },
        },
      },
    }));
  }

  async recordPmdcRegisterCheck(practitionerId: string, adminUserId: string) {
    return this.prisma.withContext({ userId: adminUserId, isAdmin: true }, (tx) =>
      tx.practitioner.update({
        where: { id: practitionerId },
        data: {
          pmdcRegisterCheckedByUserId: adminUserId,
          pmdcRegisterCheckedAt: new Date(),
        },
        select: {
          id: true,
          registrationAuthority: true,
          pmdcRegisterCheckedByUserId: true,
          pmdcRegisterCheckedAt: true,
        },
      }),
    );
  }

  async findPractitionerCredentialById(practitionerId: string, credentialId: string) {
    return this.prisma.practitionerCredential.findFirst({
      where: {
        id: credentialId,
        practitionerId,
      },
    });
  }

  async updatePractitionerVerification(
    practitionerId: string,
    params: {
      status: ApprovalStatus;
      adminUserId: string;
      reason?: string;
      ipAddress?: string;
      requirePending?: boolean;
      requireApproved?: boolean;
      previousStatus?: ApprovalStatus;
      actionCode?: string;
      acceptOtherQualification?: boolean;
    },
  ) {
    const isApproved = params.status === ApprovalStatus.approved;
    const targetOrgStatus =
      params.status === ApprovalStatus.approved
        ? OrganizationStatus.verified
        : params.status === ApprovalStatus.rejected
          ? OrganizationStatus.rejected
          : OrganizationStatus.pending;

    const now = new Date();
    const actionCode =
      params.actionCode ||
      (params.status === ApprovalStatus.approved
        ? 'PRACTITIONER_APPROVED'
        : params.status === ApprovalStatus.rejected
          ? 'PRACTITIONER_REJECTED'
          : 'PRACTITIONER_VERIFICATION_RESET');

    return this.prisma.withContext(
      { userId: params.adminUserId, isAdmin: true },
      async (tx) => {
      const updateResult = await tx.practitioner.updateMany({
        where: {
          id: practitionerId,
          ...(params.requirePending ? { verificationStatus: ApprovalStatus.pending } : {}),
          ...(params.requireApproved ? { verificationStatus: ApprovalStatus.approved } : {}),
        },
        data: {
          verificationStatus: params.status,
          verifiedByUserId: params.adminUserId,
          verifiedAt: isApproved ? now : null,
          rejectionReason: isApproved ? null : params.reason || null,
        },
      });

      if (updateResult.count === 0) {
        return { conflict: true as const, practitioner: null, revokedTokensCount: 0 };
      }

      if (isApproved) {
        await tx.practitionerCredential.updateMany({
          where: { practitionerId, status: ApprovalStatus.pending },
          data: {
            status: ApprovalStatus.approved,
            reviewedByUserId: params.adminUserId,
            reviewedAt: now,
            rejectReason: null,
          },
        });
      } else if (params.status === ApprovalStatus.rejected) {
        await tx.practitionerCredential.updateMany({
          where: {
            practitionerId,
            status: { in: [ApprovalStatus.pending, ApprovalStatus.approved] },
          },
          data: {
            status: ApprovalStatus.rejected,
            reviewedByUserId: params.adminUserId,
            reviewedAt: now,
            rejectReason: params.reason || null,
          },
        });
      }

      const updated = await tx.practitioner.findUniqueOrThrow({
        where: { id: practitionerId },
        include: {
          user: {
            select: {
              id: true,
              email: true,
              phone: true,
              role: true,
              status: true,
            },
          },
        },
      });

      // Keep any owned individual one-person clinic in sync with practitioner verification
      await tx.organization.updateMany({
        where: {
          isIndividual: true,
          members: {
            some: {
              userId: updated.userId,
              staffRole: 'owner',
            },
          },
        },
        data: { status: targetOrgStatus },
      });

      let revokedTokensCount = 0;
      if (!isApproved) {
        await lockRefreshSessions(tx, updated.userId);
        const revoked = await tx.refreshToken.updateMany({
          where: { userId: updated.userId, revokedAt: null },
          data: { revokedAt: now },
        });
        revokedTokensCount = revoked.count;
        await tx.applicationSession.updateMany({
          where: { userId: updated.userId, revokedAt: null },
          data: { revokedAt: now },
        });
      }

      await tx.auditLog.create({
        data: {
          actorType: 'user',
          actorUserId: params.adminUserId,
          actionCode,
          outcome: 'success',
          resourceType: 'practitioners',
          resourceId: practitionerId,
          ipAddress: params.ipAddress || null,
          recordedAt: now,
          metadata: {
            practitionerId,
            userId: updated.userId,
            previousStatus: params.previousStatus ?? null,
            newStatus: params.status,
            reason: params.reason || null,
            acceptedOtherQualification: params.acceptOtherQualification === true,
            revokedTokensCount,
          },
        },
      });

      return { conflict: false as const, practitioner: updated, revokedTokensCount };
    }, { maxWait: 10000, timeout: 20000 });
  }

  async resetAdminMfa(userId: string) {
    return this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          mfaEnabled: false,
          mfaSecretEncrypted: null,
          mfaLastUsedStep: null,
          mfaEnrolledAt: null,
        },
      });
      await tx.mfaRecoveryCode.deleteMany({ where: { userId } });
      await tx.mfaChallenge.updateMany({
        where: { userId, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      await lockRefreshSessions(tx, userId);
      const revoked = await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return revoked.count;
    });
  }

  async listSystemSettings() {
    return this.prisma.withContext({ systemContext: true, isAdmin: true }, (tx) =>
      tx.systemSetting.findMany({ orderBy: { key: 'asc' } }),
    );
  }

  async upsertSystemSettingWithAudit(
    key: string,
    valueJson: Prisma.InputJsonValue,
    adminUserId: string,
    auditFn: (tx: Prisma.TransactionClient, before: unknown) => Promise<void>,
  ) {
    return this.prisma.withContext({ systemContext: true, isAdmin: true }, async (tx) => {
      const existing = await tx.systemSetting.findUnique({ where: { key } });
      const updated = await tx.systemSetting.upsert({
        where: { key },
        create: { key, valueJson, updatedByUserId: adminUserId },
        update: { valueJson, updatedByUserId: adminUserId },
      });
      await auditFn(tx, existing?.valueJson ?? null);
      return updated;
    });
  }
}
