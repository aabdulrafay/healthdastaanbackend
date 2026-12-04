import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { ApprovalStatus, Prisma, UserStatus } from '@prisma/client';
import { PrismaService } from 'src/database/prisma.service';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import {
  QueryDirectoryPractitionersDto,
  UpdatePractitionerProfileDto,
} from './dto/practitioners.dto';

@Injectable()
export class PractitionersService {
  constructor(private readonly prisma: PrismaService) {}

  async getMyProfile(user: AuthenticatedUser) {
    const practitioner = await this.prisma.practitioner.findUnique({
      where: { userId: user.id },
      include: {
        roles: {
          include: {
            organization: {
              select: { id: true, name: true, status: true, isIndividual: true },
            },
          },
        },
      },
    });

    if (!practitioner) {
      throw new NotFoundException('Practitioner profile not found for this user account');
    }
    if (practitioner.verificationStatus !== ApprovalStatus.approved) {
      throw new ForbiddenException({
        errorCode: 'PRACTITIONER_NOT_APPROVED',
        message: 'Practitioner profile is not approved',
      });
    }

    return practitioner;
  }

  async updateMyProfile(user: AuthenticatedUser, dto: UpdatePractitionerProfileDto) {
    const practitioner = await this.getMyProfile(user);

    return this.prisma.$transaction(async (tx) => {
      if (dto.bio !== undefined || dto.qualification !== undefined) {
        await tx.practitioner.update({
          where: { id: practitioner.id },
          data: {
            ...(dto.bio !== undefined ? { bio: dto.bio.trim() } : {}),
            ...(dto.qualification !== undefined
              ? { qualification: dto.qualification.trim() }
              : {}),
          },
        });
      }

      const hasRoleUpdate =
        dto.languages !== undefined ||
        dto.serviceMode !== undefined ||
        dto.feeAmount !== undefined ||
        dto.feeCurrency !== undefined;

      if (hasRoleUpdate) {
        const existingRole = await tx.practitionerRole.findFirst({
          where: { practitionerId: practitioner.id, isActive: true },
          orderBy: { createdAt: 'asc' },
        });

        if (existingRole) {
          await tx.practitionerRole.update({
            where: { id: existingRole.id },
            data: {
              ...(dto.languages !== undefined ? { languages: dto.languages } : {}),
              ...(dto.serviceMode !== undefined ? { serviceMode: dto.serviceMode } : {}),
              ...(dto.feeAmount !== undefined ? { feeAmount: dto.feeAmount } : {}),
              ...(dto.feeCurrency !== undefined ? { feeCurrency: dto.feeCurrency } : {}),
            },
          });
        } else {
          const orgMember = await tx.organizationMember.findFirst({
            where: { userId: user.id, status: 'active' },
            orderBy: { createdAt: 'asc' },
          });
          if (orgMember) {
            await tx.practitionerRole.create({
              data: {
                practitionerId: practitioner.id,
                organizationId: orgMember.organizationId,
                specialtyCode: practitioner.category,
                languages: dto.languages ?? ['English', 'Urdu'],
                serviceMode: dto.serviceMode ?? 'both',
                feeAmount: dto.feeAmount ?? null,
                feeCurrency: dto.feeCurrency ?? 'PKR',
              },
            });
          }
        }
      }

      return tx.practitioner.findUniqueOrThrow({
        where: { id: practitioner.id },
        include: {
          roles: {
            include: {
              organization: {
                select: { id: true, name: true, status: true, isIndividual: true },
              },
            },
          },
        },
      });
    });
  }

  private toPublicDirectoryItem(p: any) {
    const primaryRole = (p.roles || []).find((r: any) => r.isActive) || p.roles?.[0] || null;
    return {
      id: p.id,
      givenName: p.givenName,
      familyName: p.familyName,
      gender: p.gender,
      category: p.category,
      qualification: p.qualification,
      bio: p.bio,
      languages: primaryRole?.languages || [],
      serviceMode: primaryRole?.serviceMode || null,
      feeAmount: primaryRole?.feeAmount ? Number(primaryRole.feeAmount) : null,
      feeCurrency: primaryRole?.feeCurrency || 'PKR',
      organizations: (p.roles || [])
        .filter((r: any) => r.isActive && r.organization?.status === 'verified')
        .map((r: any) => ({
          id: r.organization.id,
          name: r.organization.name,
          city: r.organization.city,
        })),
    };
  }

  async listDirectory(query: QueryDirectoryPractitionersDto) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 20));
    const skip = (page - 1) * limit;

    const roleFilter: Prisma.PractitionerRoleWhereInput = {
      isActive: true,
      ...(query.language ? { languages: { has: query.language } } : {}),
      ...(query.mode ? { serviceMode: query.mode } : {}),
    };

    const where: Prisma.PractitionerWhereInput = {
      verificationStatus: ApprovalStatus.approved,
      user: { status: UserStatus.active },
      AND: [
        {
          OR: [{ bio: { not: null } }, { qualification: { not: null } }],
        },
        ...(query.language || query.mode ? [{ roles: { some: roleFilter } }] : []),
      ],
      ...(query.category ? { category: query.category } : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.practitioner.count({ where }),
      this.prisma.practitioner.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          givenName: true,
          familyName: true,
          gender: true,
          category: true,
          qualification: true,
          bio: true,
          roles: {
            where: { isActive: true },
            select: {
              id: true,
              languages: true,
              serviceMode: true,
              feeAmount: true,
              feeCurrency: true,
              isActive: true,
              organization: {
                select: { id: true, name: true, city: true, status: true },
              },
            },
          },
        },
      }),
    ]);

    return {
      items: items.map((p) => this.toPublicDirectoryItem(p)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
      },
    };
  }

  async getDirectoryById(id: string) {
    const p = await this.prisma.practitioner.findFirst({
      where: {
        id,
        verificationStatus: ApprovalStatus.approved,
        user: { status: UserStatus.active },
      },
      select: {
        id: true,
        givenName: true,
        familyName: true,
        gender: true,
        category: true,
        qualification: true,
        bio: true,
        roles: {
          where: { isActive: true },
          select: {
            id: true,
            languages: true,
            serviceMode: true,
            feeAmount: true,
            feeCurrency: true,
            isActive: true,
            organization: {
              select: { id: true, name: true, city: true, status: true },
            },
          },
        },
      },
    });

    if (!p) {
      throw new NotFoundException(`Practitioner '${id}' not found`);
    }

    return this.toPublicDirectoryItem(p);
  }
}
