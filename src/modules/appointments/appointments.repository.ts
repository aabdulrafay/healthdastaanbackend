import { Injectable } from '@nestjs/common';
import { ApprovalStatus, AppointmentStatus, Prisma, UserStatus } from '@prisma/client';
import { PrismaService } from 'src/database/prisma.service';
import { DbContext } from 'src/database/db-context';

@Injectable()
export class AppointmentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  withContext<T>(
    ctx: DbContext,
    fn: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T> {
    return this.prisma.withContext(ctx, fn);
  }

  async findPractitionerByUserId(userId: string) {
    return this.prisma.practitioner.findUnique({
      where: { userId },
      include: {
        user: { select: { id: true, status: true } },
        roles: {
          where: { isActive: true },
          include: {
            organization: {
              select: { id: true, name: true, status: true, city: true, isIndividual: true },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  async findApprovedDirectoryPractitionerById(practitionerId: string) {
    return this.prisma.practitioner.findFirst({
      where: {
        id: practitionerId,
        verificationStatus: ApprovalStatus.approved,
        user: { status: UserStatus.active },
      },
      include: {
        roles: {
          where: {
            isActive: true,
            organization: { status: 'verified' },
          },
          include: {
            organization: {
              select: { id: true, name: true, city: true, status: true },
            },
          },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
  }

  async findPatientByUserId(userId: string, ctx: DbContext) {
    return this.prisma.withContext(ctx, (tx) =>
      tx.patient.findUnique({
        where: { userId },
        select: { id: true, userId: true, givenName: true, familyName: true, gender: true },
      }),
    );
  }

  async findSlotByIdSystem(slotId: string) {
    return this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.availabilitySlot.findUnique({
        where: { id: slotId },
        include: {
          organization: { select: { id: true, name: true, status: true, city: true } },
          practitionerRole: {
            include: {
              practitioner: {
                include: {
                  user: { select: { id: true, status: true } },
                },
              },
              organization: { select: { id: true, name: true, status: true, city: true } },
            },
          },
        },
      }),
    );
  }

  async findAppointmentByIdSystem(appointmentId: string) {
    return this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.appointment.findUnique({
        where: { id: appointmentId },
        include: {
          organization: { select: { id: true, name: true, city: true } },
          practitionerRole: {
            include: {
              practitioner: {
                select: {
                  id: true,
                  userId: true,
                  givenName: true,
                  familyName: true,
                  category: true,
                  verificationStatus: true,
                },
              },
            },
          },
        },
      }),
    );
  }

  async findOverlappingSlotsInTx(
    tx: Prisma.TransactionClient,
    roleIds: string[],
    ranges: Array<{ startTime: Date; endTime: Date }>,
  ) {
    if (roleIds.length === 0 || ranges.length === 0) return [];
    const minStart = new Date(Math.min(...ranges.map((r) => r.startTime.getTime())));
    const maxEnd = new Date(Math.max(...ranges.map((r) => r.endTime.getTime())));

    return tx.availabilitySlot.findMany({
      where: {
        practitionerRoleId: { in: roleIds },
        startTime: { lt: maxEnd },
        endTime: { gt: minStart },
      },
      orderBy: { startTime: 'asc' },
    });
  }

  async findDoctorSlots(
    roleIds: string[],
    filters: { from?: Date; to?: Date; skip: number; take: number },
    ctx: DbContext,
  ) {
    const where: Prisma.AvailabilitySlotWhereInput = {
      practitionerRoleId: { in: roleIds },
      ...(filters.from || filters.to
        ? {
            startTime: {
              ...(filters.from ? { gte: filters.from } : {}),
              ...(filters.to ? { lte: filters.to } : {}),
            },
          }
        : {}),
    };

    return this.prisma.withContext(ctx, async (tx) => {
      const [total, items] = await Promise.all([
        tx.availabilitySlot.count({ where }),
        tx.availabilitySlot.findMany({
          where,
          skip: filters.skip,
          take: filters.take,
          orderBy: { startTime: 'asc' },
          include: {
            organization: { select: { id: true, name: true, city: true } },
            practitionerRole: {
              select: {
                id: true,
                feeAmount: true,
                feeNightAmount: true,
                feeCurrency: true,
                specialtyCode: true,
              },
            },
          },
        }),
      ]);
      return { total, items };
    });
  }

  async findPublicFreeSlots(
    roleIds: string[],
    filters: { from: Date; to?: Date; skip: number; take: number },
  ) {
    const where: Prisma.AvailabilitySlotWhereInput = {
      practitionerRoleId: { in: roleIds },
      isBooked: false,
      startTime: {
        gt: filters.from,
        ...(filters.to ? { lte: filters.to } : {}),
      },
    };

    return this.prisma.withContext({ systemContext: true }, async (tx) => {
      const [total, items] = await Promise.all([
        tx.availabilitySlot.count({ where }),
        tx.availabilitySlot.findMany({
          where,
          skip: filters.skip,
          take: filters.take,
          orderBy: { startTime: 'asc' },
          include: {
            organization: { select: { id: true, name: true, city: true } },
            practitionerRole: {
              select: {
                id: true,
                feeAmount: true,
                feeNightAmount: true,
                feeCurrency: true,
                specialtyCode: true,
              },
            },
          },
        }),
      ]);
      return { total, items };
    });
  }

  async findDoctorAppointments(
    practitionerId: string,
    filters: { from?: Date; to?: Date; status?: AppointmentStatus; skip: number; take: number },
    ctx: DbContext,
  ) {
    const where: Prisma.AppointmentWhereInput = {
      practitionerRole: { practitionerId },
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.from || filters.to
        ? {
            startTime: {
              ...(filters.from ? { gte: filters.from } : {}),
              ...(filters.to ? { lte: filters.to } : {}),
            },
          }
        : {}),
    };

    return this.prisma.withContext(ctx, async (tx) => {
      const [total, items] = await Promise.all([
        tx.appointment.count({ where }),
        tx.appointment.findMany({
          where,
          skip: filters.skip,
          take: filters.take,
          orderBy: { startTime: 'asc' },
          include: {
            organization: { select: { id: true, name: true, city: true } },
            practitionerRole: {
              select: {
                id: true,
                specialtyCode: true,
                practitioner: {
                  select: { id: true, givenName: true, familyName: true, category: true },
                },
              },
            },
            encounters: { select: { id: true, status: true, encounterClass: true } },
          },
        }),
      ]);
      return { total, items };
    });
  }

  async findMinimalPatientsByIds(patientIds: string[], ctx: DbContext) {
    if (patientIds.length === 0) return [];
    return this.prisma.withContext(ctx, (tx) =>
      tx.patient.findMany({
        where: { id: { in: patientIds } },
        select: { id: true, givenName: true, familyName: true, gender: true },
      }),
    );
  }

  async findPatientAppointments(
    patientId: string,
    filters: { from?: Date; to?: Date; status?: AppointmentStatus; skip: number; take: number },
    ctx: DbContext,
  ) {
    const where: Prisma.AppointmentWhereInput = {
      patientId,
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.from || filters.to
        ? {
            startTime: {
              ...(filters.from ? { gte: filters.from } : {}),
              ...(filters.to ? { lte: filters.to } : {}),
            },
          }
        : {}),
    };

    return this.prisma.withContext(ctx, async (tx) => {
      const [total, items] = await Promise.all([
        tx.appointment.count({ where }),
        tx.appointment.findMany({
          where,
          skip: filters.skip,
          take: filters.take,
          orderBy: { startTime: 'desc' },
          include: {
            organization: { select: { id: true, name: true, city: true } },
            practitionerRole: {
              select: {
                id: true,
                specialtyCode: true,
                practitioner: {
                  select: {
                    id: true,
                    givenName: true,
                    familyName: true,
                    category: true,
                    qualification: true,
                  },
                },
              },
            },
            encounters: { select: { id: true, status: true, encounterClass: true } },
          },
        }),
      ]);
      return { total, items };
    });
  }
}
