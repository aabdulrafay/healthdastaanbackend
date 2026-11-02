import { Injectable } from '@nestjs/common';
import { Prisma, User, UserStatus } from '@prisma/client';
import { PrismaService } from 'src/database/prisma.service';
import { ListUsersQueryDto } from './dto';

@Injectable()
export class AdminRepository {
  constructor(private readonly prisma: PrismaService) {}

  async transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(fn);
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

    if (query.role) {
      where.role = query.role;
    }

    if (query.status) {
      where.status = query.status;
    }

    if (query.search && query.search.trim()) {
      const s = query.search.trim();
      where.OR = [
        { email: { contains: s, mode: 'insensitive' } },
        { phone: { contains: s } },
        { patient: { givenName: { contains: s, mode: 'insensitive' } } },
        { patient: { familyName: { contains: s, mode: 'insensitive' } } },
        { practitioner: { givenName: { contains: s, mode: 'insensitive' } } },
        { practitioner: { familyName: { contains: s, mode: 'insensitive' } } },
      ];
    }

    const [total, items] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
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
    const client = tx || this.prisma;
    const result = await client.refreshToken.updateMany({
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

  async findAdmins() {
    return this.prisma.user.findMany({
      where: {
        OR: [
          { role: 'admin' },
          { adminProfile: { isNot: null } },
        ],
      },
      orderBy: { createdAt: 'desc' },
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
    });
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
}

