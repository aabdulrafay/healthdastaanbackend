import { Injectable } from '@nestjs/common';
import {
  Prisma,
  Organization,
  OrganizationMember,
  ApiClient,
  OrganizationStatus,
  ApiClientStatus,
  VerificationPurpose,
} from '@prisma/client';
import { lockRefreshSessions } from 'src/database/refresh-session-lock';
import { PrismaService } from 'src/database/prisma.service';
import { ListOrganizationsQueryDto } from './dto';

@Injectable()
export class OrganizationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findOrganizationById(id: string) {
    return this.prisma.organization.findUnique({
      where: { id },
      include: {
        members: {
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
        },
        apiClients: {
          select: {
            id: true,
            name: true,
            clientId: true,
            scopes: true,
            status: true,
            lastUsedAt: true,
            revokedAt: true,
            createdAt: true,
          },
        },
      },
    });
  }

  async findOrganizationByEmail(email: string): Promise<Organization | null> {
    return this.prisma.organization.findFirst({
      where: {
        contactEmail: {
          equals: email.trim().toLowerCase(),
          mode: 'insensitive',
        },
      },
    });
  }

  async findOrganizations(query: ListOrganizationsQueryDto) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const where: Prisma.OrganizationWhereInput = {};

    if (query.status) {
      where.status = query.status;
    }

    if (query.search && query.search.trim()) {
      const s = query.search.trim();
      where.OR = [
        { name: { contains: s, mode: 'insensitive' } },
        { contactEmail: { contains: s, mode: 'insensitive' } },
        { registrationNumber: { contains: s, mode: 'insensitive' } },
        { contactPhone: { contains: s } },
      ];
    }

    const [items, total] = await Promise.all([
      this.prisma.organization.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          members: {
            take: 5,
            include: {
              user: {
                select: {
                  id: true,
                  email: true,
                  role: true,
                },
              },
            },
          },
          _count: {
            select: {
              members: true,
              apiClients: true,
            },
          },
        },
      }),
      this.prisma.organization.count({ where }),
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

  async createOrganizationWithAdmin(
    orgData: Prisma.OrganizationCreateInput,
    adminUserData: Prisma.UserCreateInput,
    memberRole: Prisma.OrganizationMemberCreateWithoutOrganizationInput['staffRole'],
    verificationData: {
      channel: 'email' | 'phone';
      purpose: VerificationPurpose;
      codeHash: string;
      expiresAt: Date;
    },
  ) {
    return this.prisma.$transaction(async (tx) => {
      // 1. Create Organization
      const org = await tx.organization.create({
        data: orgData,
      });

      // 2. Create Admin User
      const user = await tx.user.create({
        data: adminUserData,
      });

      // 3. Create Member Link (role: owner, status: active)
      const member = await tx.organizationMember.create({
        data: {
          organizationId: org.id,
          userId: user.id,
          staffRole: memberRole,
          status: 'active',
        },
      });

      // 4. Create Verification Code
      const verificationCode = await tx.verificationCode.create({
        data: {
          userId: user.id,
          channel: verificationData.channel,
          purpose: verificationData.purpose,
          codeHash: verificationData.codeHash,
          expiresAt: verificationData.expiresAt,
        },
      });

      return {
        organization: org,
        adminUser: user,
        member,
        verificationCode,
      };
    }, { maxWait: 10000, timeout: 20000 });
  }

  async updateOrganizationStatus(id: string, status: OrganizationStatus): Promise<Organization> {
    return this.prisma.organization.update({
      where: { id },
      data: { status },
    });
  }

  async revokeAllApiClientsForOrg(organizationId: string) {
    return this.prisma.apiClient.updateMany({
      where: {
        organizationId,
        status: ApiClientStatus.active,
      },
      data: {
        status: ApiClientStatus.revoked,
        revokedAt: new Date(),
      },
    });
  }

  async revokeMemberTokensForOrg(organizationId: string): Promise<number> {
    const memberships = await this.prisma.organizationMember.findMany({
      where: { organizationId, status: 'active' },
      select: { userId: true },
    });
    const userIds = Array.from(new Set(memberships.map((m) => m.userId)));
    if (userIds.length === 0) return 0;

    return this.prisma.$transaction(async (tx) => {
      for (const userId of userIds.sort()) await lockRefreshSessions(tx, userId);
      const result = await tx.refreshToken.updateMany({
        where: { userId: { in: userIds }, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      return result.count;
    });
  }

  async findUserMemberships(userId: string) {
    return this.prisma.organizationMember.findMany({
      where: {
        userId,
        status: 'active',
      },
      include: {
        organization: true,
      },
    });
  }

  async findUserMembership(userId: string, organizationId?: string) {
    if (organizationId) {
      return this.prisma.organizationMember.findUnique({
        where: {
          userId_organizationId: {
            userId,
            organizationId,
          },
        },
        include: {
          organization: true,
        },
      });
    }

    // Default to the first active membership
    return this.prisma.organizationMember.findFirst({
      where: {
        userId,
        status: 'active',
      },
      include: {
        organization: true,
      },
    });
  }

  async createApiClient(data: Prisma.ApiClientUncheckedCreateInput): Promise<ApiClient> {
    return this.prisma.apiClient.create({
      data,
    });
  }

  async findApiClientsByOrg(
    organizationId: string,
    query?: { page?: number; limit?: number },
  ) {
    const page = Math.max(1, query?.page ?? 1);
    const rawLimit = query?.limit ?? 20;
    if (rawLimit > 100) {
      const { BadRequestException } = await import('@nestjs/common');
      throw new BadRequestException({
        errorCode: 'PAGINATION_LIMIT_EXCEEDED',
        message: 'Page size cannot exceed 100.',
      });
    }
    const limit = Math.max(1, rawLimit);
    const skip = (page - 1) * limit;
    const where = { organizationId };
    const [total, data] = await Promise.all([
      this.prisma.apiClient.count({ where }),
      this.prisma.apiClient.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
        select: {
          id: true,
          organizationId: true,
          name: true,
          clientId: true,
          scopes: true,
          status: true,
          lastUsedAt: true,
          revokedAt: true,
          createdAt: true,
          updatedAt: true,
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

  async findApiClientById(id: string): Promise<ApiClient | null> {
    return this.prisma.apiClient.findUnique({
      where: { id },
    });
  }

  async findApiClientByClientId(clientId: string) {
    return this.prisma.apiClient.findUnique({
      where: { clientId },
      include: {
        organization: true,
      },
    });
  }

  async revokeApiClient(id: string): Promise<ApiClient> {
    return this.prisma.apiClient.update({
      where: { id },
      data: {
        status: ApiClientStatus.revoked,
        revokedAt: new Date(),
      },
    });
  }

  async updateApiClientLastUsed(id: string): Promise<ApiClient> {
    return this.prisma.apiClient.update({
      where: { id },
      data: {
        lastUsedAt: new Date(),
      },
    });
  }
}
