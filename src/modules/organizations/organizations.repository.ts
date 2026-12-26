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
          suspendedAt: true,
          suspendedReason: true,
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

  async rotateApiClientSecret(id: string, secretHash: string): Promise<ApiClient> {
    return this.prisma.apiClient.update({
      where: { id },
      data: { secretHash },
    });
  }

  // ============================================================================
  // 5. Organization Profile, Staff Members, Practitioner Affiliations, Departments & Services
  // ============================================================================

  async findOrganizationOverview(organizationId: string) {
    return this.prisma.organization.findUnique({
      where: { id: organizationId },
      include: {
        _count: {
          select: {
            members: true,
            practitionerRoles: true,
            departments: true,
            services: true,
            apiClients: true,
          },
        },
      },
    });
  }

  async updateOrganizationProfile(
    organizationId: string,
    data: {
      name?: string;
      typeCode?: string;
      contactEmail?: string;
      contactPhone?: string;
      address?: string;
      city?: string;
      province?: string;
    },
  ) {
    return this.prisma.withContext({ systemContext: true, organizationId }, (tx) =>
      tx.organization.update({
        where: { id: organizationId },
        data,
      }),
    );
  }

  async findUserByEmail(email: string) {
    return this.prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
      include: { practitioner: true },
    });
  }

  async findMemberById(memberId: string) {
    return this.prisma.organizationMember.findUnique({
      where: { id: memberId },
      include: {
        user: { select: { id: true, email: true } },
        department: { select: { id: true, name: true, code: true } },
      },
    });
  }

  async findMemberByUserAndOrg(userId: string, organizationId: string) {
    return this.prisma.organizationMember.findUnique({
      where: { userId_organizationId: { userId, organizationId } },
    });
  }

  async countActiveOwners(organizationId: string): Promise<number> {
    return this.prisma.organizationMember.count({
      where: {
        organizationId,
        staffRole: 'owner',
        status: 'active',
      },
    });
  }

  async listMembersByOrg(organizationId: string, query?: { page?: number; limit?: number; search?: string }) {
    const page = Math.max(1, query?.page ?? 1);
    const rawLimit = query?.limit ?? 20;
    if (rawLimit > 100) {
      const { BadRequestException } = await import('@nestjs/common');
      throw new BadRequestException({ errorCode: 'PAGINATION_LIMIT_EXCEEDED', message: 'Page size cannot exceed 100.' });
    }
    const limit = Math.max(1, rawLimit);
    const skip = (page - 1) * limit;
    const where: Prisma.OrganizationMemberWhereInput = { organizationId };
    if (query?.search?.trim()) {
      const q = query.search.trim();
      where.user = {
        OR: [
          { email: { contains: q, mode: 'insensitive' } },
          { practitioner: { givenName: { contains: q, mode: 'insensitive' } } },
          { practitioner: { familyName: { contains: q, mode: 'insensitive' } } },
        ],
      };
    }

    const [total, data] = await Promise.all([
      this.prisma.organizationMember.count({ where }),
      this.prisma.organizationMember.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
        include: {
          user: { select: { id: true, email: true, phone: true, status: true, practitioner: { select: { givenName: true, familyName: true } }, patient: { select: { givenName: true, familyName: true } } } },
          department: { select: { id: true, name: true, code: true } },
        },
      }),
    ]);

    return {
      data,
      meta: { page, limit, total, totalPages: total === 0 ? 0 : Math.ceil(total / limit) },
    };
  }

  async upsertOrgMember(data: {
    userId: string;
    organizationId: string;
    staffRole: any;
    status: any;
    departmentId?: string | null;
    invitedByUserId?: string;
    invitedAt?: Date;
  }) {
    return this.prisma.organizationMember.upsert({
      where: { userId_organizationId: { userId: data.userId, organizationId: data.organizationId } },
      create: {
        userId: data.userId,
        organizationId: data.organizationId,
        staffRole: data.staffRole,
        status: data.status,
        departmentId: data.departmentId ?? null,
        invitedByUserId: data.invitedByUserId ?? null,
        invitedAt: data.invitedAt ?? new Date(),
      },
      update: {
        staffRole: data.staffRole,
        status: data.status,
        departmentId: data.departmentId ?? undefined,
        deactivatedAt: data.status === 'active' ? null : undefined,
      },
      include: {
        user: { select: { id: true, email: true, phone: true, status: true, practitioner: { select: { givenName: true, familyName: true } }, patient: { select: { givenName: true, familyName: true } } } },
        department: { select: { id: true, name: true, code: true } },
      },
    });
  }

  async updateOrgMember(memberId: string, data: Prisma.OrganizationMemberUncheckedUpdateInput) {
    return this.prisma.organizationMember.update({
      where: { id: memberId },
      data,
      include: {
        user: { select: { id: true, email: true, phone: true, status: true, practitioner: { select: { givenName: true, familyName: true } }, patient: { select: { givenName: true, familyName: true } } } },
        department: { select: { id: true, name: true, code: true } },
      },
    });
  }

  async listPractitionerRolesByOrg(organizationId: string, query?: { page?: number; limit?: number }) {
    const page = Math.max(1, query?.page ?? 1);
    const rawLimit = query?.limit ?? 20;
    if (rawLimit > 100) {
      const { BadRequestException } = await import('@nestjs/common');
      throw new BadRequestException({ errorCode: 'PAGINATION_LIMIT_EXCEEDED', message: 'Page size cannot exceed 100.' });
    }
    const limit = Math.max(1, rawLimit);
    const skip = (page - 1) * limit;
    const where = { organizationId };

    const [total, data] = await Promise.all([
      this.prisma.practitionerRole.count({ where }),
      this.prisma.practitionerRole.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: limit,
        include: {
          practitioner: {
            include: { user: { select: { id: true, email: true } } },
          },
          department: { select: { id: true, name: true, code: true } },
        },
      }),
    ]);

    return {
      data,
      meta: { page, limit, total, totalPages: total === 0 ? 0 : Math.ceil(total / limit) },
    };
  }

  async upsertPractitionerAffiliation(data: {
    practitionerId: string;
    organizationId: string;
    specialtyCode: string;
    departmentId?: string | null;
    serviceMode?: any;
    feeAmount?: number | null;
    feeNightAmount?: number | null;
  }) {
    return this.prisma.practitionerRole.upsert({
      where: {
        practitionerId_organizationId_specialtyCode: {
          practitionerId: data.practitionerId,
          organizationId: data.organizationId,
          specialtyCode: data.specialtyCode,
        },
      },
      create: {
        practitionerId: data.practitionerId,
        organizationId: data.organizationId,
        specialtyCode: data.specialtyCode,
        languages: ['en', 'ur'],
        departmentId: data.departmentId ?? null,
        serviceMode: data.serviceMode ?? 'both',
        feeAmount: data.feeAmount ?? null,
        feeNightAmount: data.feeNightAmount ?? null,
        isActive: true,
      },
      update: {
        departmentId: data.departmentId ?? undefined,
        serviceMode: data.serviceMode ?? undefined,
        feeAmount: data.feeAmount ?? undefined,
        feeNightAmount: data.feeNightAmount ?? undefined,
        isActive: true,
      },
      include: {
        practitioner: {
          include: { user: { select: { id: true, email: true } } },
        },
        department: { select: { id: true, name: true, code: true } },
      },
    });
  }

  async findPractitionerRoleById(roleId: string) {
    return this.prisma.practitionerRole.findUnique({
      where: { id: roleId },
      include: {
        practitioner: { include: { user: { select: { id: true, email: true } } } },
        department: { select: { id: true, name: true, code: true } },
      },
    });
  }

  async updatePractitionerRole(roleId: string, data: Prisma.PractitionerRoleUncheckedUpdateInput) {
    return this.prisma.practitionerRole.update({
      where: { id: roleId },
      data,
      include: {
        practitioner: { include: { user: { select: { id: true, email: true } } } },
        department: { select: { id: true, name: true, code: true } },
      },
    });
  }

  async listDepartmentsByOrg(organizationId: string, query?: { page?: number; limit?: number }) {
    const page = Math.max(1, query?.page ?? 1);
    const rawLimit = query?.limit ?? 20;
    if (rawLimit > 100) {
      const { BadRequestException } = await import('@nestjs/common');
      throw new BadRequestException({ errorCode: 'PAGINATION_LIMIT_EXCEEDED', message: 'Page size cannot exceed 100.' });
    }
    const limit = Math.max(1, rawLimit);
    const skip = (page - 1) * limit;
    const where = { organizationId };
    const [total, data] = await this.prisma.withContext(
      { organizationId, systemContext: true },
      (tx) =>
        Promise.all([
          tx.department.count({ where }),
          tx.department.findMany({
            where,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            skip,
            take: limit,
            include: {
              _count: { select: { members: true, practitionerRoles: true, services: true } },
            },
          }),
        ]),
    );
    return { data, meta: { page, limit, total, totalPages: total === 0 ? 0 : Math.ceil(total / limit) } };
  }

  async findDepartmentById(id: string) {
    return this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.department.findUnique({ where: { id } }),
    );
  }

  async createDepartment(data: Prisma.DepartmentUncheckedCreateInput) {
    return this.prisma.withContext(
      { organizationId: data.organizationId, systemContext: true },
      (tx) => tx.department.create({ data }),
    );
  }

  async updateDepartment(id: string, data: Prisma.DepartmentUncheckedUpdateInput) {
    return this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.department.update({ where: { id }, data }),
    );
  }

  async listServicesByOrg(organizationId: string, query?: { page?: number; limit?: number; departmentId?: string }) {
    const page = Math.max(1, query?.page ?? 1);
    const rawLimit = query?.limit ?? 20;
    if (rawLimit > 100) {
      const { BadRequestException } = await import('@nestjs/common');
      throw new BadRequestException({ errorCode: 'PAGINATION_LIMIT_EXCEEDED', message: 'Page size cannot exceed 100.' });
    }
    const limit = Math.max(1, rawLimit);
    const skip = (page - 1) * limit;
    const where: Prisma.OrganizationServiceWhereInput = { organizationId };
    if (query?.departmentId) where.departmentId = query.departmentId;
    const [total, data] = await this.prisma.withContext(
      { organizationId, systemContext: true },
      (tx) =>
        Promise.all([
          tx.organizationService.count({ where }),
          tx.organizationService.findMany({
            where,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            skip,
            take: limit,
            include: { department: { select: { id: true, name: true, code: true } } },
          }),
        ]),
    );
    return { data, meta: { page, limit, total, totalPages: total === 0 ? 0 : Math.ceil(total / limit) } };
  }

  async findServiceById(id: string) {
    return this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.organizationService.findUnique({ where: { id } }),
    );
  }

  async createOrgService(data: Prisma.OrganizationServiceUncheckedCreateInput) {
    return this.prisma.withContext(
      { organizationId: data.organizationId, systemContext: true },
      (tx) =>
        tx.organizationService.create({
          data,
          include: { department: { select: { id: true, name: true, code: true } } },
        }),
    );
  }

  async updateOrgService(id: string, data: Prisma.OrganizationServiceUncheckedUpdateInput) {
    return this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.organizationService.update({
        where: { id },
        data,
        include: { department: { select: { id: true, name: true, code: true } } },
      }),
    );
  }
}
