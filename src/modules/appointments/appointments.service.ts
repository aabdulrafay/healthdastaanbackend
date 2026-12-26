import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  ApprovalStatus,
  AppointmentStatus,
  AppointmentType,
  AuditOutcome,
  EncounterClass,
  EncounterStatus,
  FeeBand,
  OrganizationStatus,
  Prisma,
  UserStatus,
} from '@prisma/client';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { AuditService, CreateAuditLogParams } from '../audit/audit.service';
import { queueFhirSyncInTx } from '../fhir/outbox.util';
import { PaymentsService } from '../payments/payments.service';
import { AppointmentsRepository } from './appointments.repository';
import {
  CancelAppointmentDto,
  CompleteAppointmentDto,
  CreateAppointmentDto,
  CreateSlotItemDto,
  CreateSlotsDto,
  FrontDeskBookAppointmentDto,
  QueryDoctorAppointmentsDto,
  QueryOrgAppointmentsDto,
  QueryPatientAppointmentsDto,
  QuerySlotsDto,
  RescheduleAppointmentDto,
} from './dto';

const KARACHI_HOUR_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Karachi',
  hour: '2-digit',
  hourCycle: 'h23',
});

const CANCELLABLE_STATUSES = new Set<AppointmentStatus>([
  AppointmentStatus.pending_payment,
  AppointmentStatus.pending,
  AppointmentStatus.booked,
  AppointmentStatus.arrived,
]);

const COMPLETABLE_STATUSES = new Set<AppointmentStatus>([
  AppointmentStatus.booked,
  AppointmentStatus.arrived,
]);

export interface FeeScheduleConfig {
  dayStartHour: number;
  nightStartHour: number;
  timezone: string;
}

export const DEFAULT_FEE_SCHEDULE: FeeScheduleConfig = {
  dayStartHour: 8,
  nightStartHour: 20,
  timezone: 'Asia/Karachi',
};

export interface ComputedSlotFee {
  feeAmount: number | null;
  feeCurrency: string;
  feeBand: FeeBand;
}

@Injectable()
export class AppointmentsService {
  constructor(
    private readonly appointmentsRepository: AppointmentsRepository,
    @Optional() private readonly auditService?: AuditService,
    @Optional() private readonly payments?: PaymentsService,
  ) {}

  /**
   * Computes consultation fee and band from the practitioner role, slot start time, and fee schedule.
   * Default night band = 20:00-08:00 Asia/Karachi (hours >= 20 or < 8); else day band.
   */
  computeSlotFee(
    role: {
      feeAmount?: Prisma.Decimal | number | null;
      feeNightAmount?: Prisma.Decimal | number | null;
      feeCurrency?: string | null;
    },
    startTime: Date,
    schedule: FeeScheduleConfig = DEFAULT_FEE_SCHEDULE,
  ): ComputedSlotFee {
    const formatter =
      schedule.timezone === 'Asia/Karachi'
        ? KARACHI_HOUR_FORMATTER
        : new Intl.DateTimeFormat('en-GB', {
            timeZone: schedule.timezone || 'Asia/Karachi',
            hour: '2-digit',
            hourCycle: 'h23',
          });
    const hourStr = formatter.format(startTime);
    const hour = Number.parseInt(hourStr, 10);
    const isNight =
      schedule.nightStartHour > schedule.dayStartHour
        ? hour >= schedule.nightStartHour || hour < schedule.dayStartHour
        : hour >= schedule.nightStartHour && hour < schedule.dayStartHour;
    const feeBand = isNight ? FeeBand.night : FeeBand.day;

    const dayAmount =
      role.feeAmount !== null && role.feeAmount !== undefined ? Number(role.feeAmount) : null;
    const nightAmount =
      role.feeNightAmount !== null && role.feeNightAmount !== undefined
        ? Number(role.feeNightAmount)
        : null;

    const feeAmount = feeBand === FeeBand.night ? (nightAmount ?? dayAmount) : dayAmount;
    const feeCurrency = role.feeCurrency || 'PKR';

    return { feeAmount, feeCurrency, feeBand };
  }

  /**
   * Half-open interval overlap check: [startA, endA) overlaps [startB, endB) iff startA < endB && endA > startB.
   * Adjacent intervals (endA === startB) do NOT overlap.
   */
  static intervalsOverlap(startA: Date, endA: Date, startB: Date, endB: Date): boolean {
    return startA.getTime() < endB.getTime() && endA.getTime() > startB.getTime();
  }

  private async recordAuditInTx(tx: Prisma.TransactionClient, params: CreateAuditLogParams) {
    if (!this.auditService) return;
    if (typeof this.auditService.logInTransaction === 'function') {
      await this.auditService.logInTransaction(tx, params);
    } else if (typeof this.auditService.log === 'function') {
      await this.auditService.log(params);
    }
  }

  private async requireApprovedPractitioner(user: AuthenticatedUser) {
    const practitioner = await this.appointmentsRepository.findPractitionerByUserId(user.id);
    if (!practitioner) {
      throw new ForbiddenException({
        errorCode: 'PRACTITIONER_NOT_APPROVED',
        message: 'Practitioner profile not found or not approved',
      });
    }
    if (practitioner.verificationStatus !== ApprovalStatus.approved) {
      throw new ForbiddenException({
        errorCode: 'PRACTITIONER_NOT_APPROVED',
        message: 'Only approved practitioners can manage slots or appointments',
      });
    }
    if (practitioner.user?.status !== UserStatus.active) {
      throw new ForbiddenException({
        errorCode: 'FORBIDDEN',
        message: 'Practitioner user account is not active',
      });
    }
    return practitioner;
  }

  private async requireActivePatient(user: AuthenticatedUser) {
    const patient = await this.appointmentsRepository.findPatientByUserId(user.id, {
      userId: user.id,
      ...(user.patientId ? { patientId: user.patientId } : {}),
      systemContext: !user.patientId,
    });
    if (!patient) {
      throw new ForbiddenException({
        errorCode: 'FORBIDDEN',
        message: 'Active patient profile is required',
      });
    }
    return patient;
  }

  private normalizeRequestedSlots(dto: CreateSlotsDto): CreateSlotItemDto[] {
    const hasBatch = Array.isArray(dto.slots) && dto.slots.length > 0;
    const hasSingle = dto.startTime !== undefined || dto.endTime !== undefined;

    if (hasBatch && hasSingle) {
      throw new BadRequestException({
        errorCode: 'BAD_REQUEST',
        message: 'Provide either slots[] or single startTime/endTime fields, not both',
      });
    }

    if (hasBatch) {
      return dto.slots!;
    }

    if (!dto.startTime || !dto.endTime) {
      throw new BadRequestException({
        errorCode: 'BAD_REQUEST',
        message: 'Provide either slots[] or both startTime and endTime',
      });
    }

    return [
      {
        startTime: dto.startTime,
        endTime: dto.endTime,
        slotType: dto.slotType,
        meetingLink: dto.meetingLink,
        organizationId: dto.organizationId,
      },
    ];
  }

  private formatSlot(slot: any, feeInfo?: ComputedSlotFee) {
    return {
      id: slot.id,
      organizationId: slot.organizationId,
      organizationName: slot.organization?.name ?? null,
      organizationCity: slot.organization?.city ?? null,
      practitionerRoleId: slot.practitionerRoleId,
      startTime: slot.startTime,
      endTime: slot.endTime,
      slotType: slot.slotType,
      ...(slot.meetingLink !== undefined ? { meetingLink: slot.meetingLink } : {}),
      isBooked: slot.isBooked,
      ...(feeInfo
        ? {
            feeAmount: feeInfo.feeAmount,
            feeCurrency: feeInfo.feeCurrency,
            feeBand: feeInfo.feeBand,
          }
        : {}),
      createdAt: slot.createdAt,
    };
  }

  private formatAppointment(
    appointment: any,
    patientSummary?: { id: string; givenName: string; familyName: string; gender: string } | null,
    includePaymentHold = false,
  ) {
    return {
      id: appointment.id,
      organizationId: appointment.organizationId,
      organizationName: appointment.organization?.name ?? null,
      organizationCity: appointment.organization?.city ?? null,
      patientId: appointment.patientId,
      ...(patientSummary ? { patient: patientSummary } : {}),
      practitionerRoleId: appointment.practitionerRoleId,
      practitioner: appointment.practitionerRole?.practitioner
        ? {
            id: appointment.practitionerRole.practitioner.id,
            givenName: appointment.practitionerRole.practitioner.givenName,
            familyName: appointment.practitionerRole.practitioner.familyName,
            category: appointment.practitionerRole.practitioner.category,
            qualification: appointment.practitionerRole.practitioner.qualification ?? null,
          }
        : null,
      slotId: appointment.slotId,
      status: appointment.status,
      appointmentType: appointment.appointmentType,
      reason: appointment.reason,
      startTime: appointment.startTime,
      endTime: appointment.endTime,
      meetingLink: appointment.status === AppointmentStatus.pending_payment ||
        (appointment.status === AppointmentStatus.cancelled && appointment.paymentStatus)
        ? null : appointment.jitsiLink ?? null,
      ...(appointment.paymentStatus ? { paymentStatus: appointment.paymentStatus } : {}),
      ...(includePaymentHold && appointment.paymentHoldUntil ? { paymentHoldUntil: appointment.paymentHoldUntil } : {}),
      feeAmount:
        appointment.feeAmount !== null && appointment.feeAmount !== undefined
          ? Number(appointment.feeAmount)
          : null,
      feeCurrency: appointment.feeCurrency || 'PKR',
      feeBand: appointment.feeBand ?? null,
      cancelledByUserId: appointment.cancelledByUserId ?? null,
      cancelReason: appointment.cancelReason ?? null,
      cancelledAt: appointment.cancelledAt ?? null,
      completedAt: appointment.completedAt ?? null,
      encounterId: appointment.encounters?.[0]?.id ?? null,
      createdAt: appointment.createdAt,
      updatedAt: appointment.updatedAt,
    };
  }

  // ============================================================================
  // UC-13: Doctor Slot Management
  // ============================================================================

  async createMySlots(user: AuthenticatedUser, dto: CreateSlotsDto, ipAddress?: string) {
    const practitioner = await this.requireApprovedPractitioner(user);
    const activeRoles = practitioner.roles.filter(
      (r) => r.isActive && r.organization?.status === OrganizationStatus.verified,
    );
    if (activeRoles.length === 0) {
      throw new ForbiddenException({
        errorCode: 'FORBIDDEN',
        message: 'No active verified practitioner role is available for scheduling',
      });
    }

    const rawItems = this.normalizeRequestedSlots(dto);
    const now = new Date();

    const parsedSlots = rawItems.map((item) => {
      const startTime = new Date(item.startTime);
      const endTime = new Date(item.endTime);

      if (Number.isNaN(startTime.getTime()) || Number.isNaN(endTime.getTime())) {
        throw new BadRequestException({
          errorCode: 'BAD_REQUEST',
          message: 'Slot startTime and endTime must be valid ISO 8601 dates',
        });
      }
      if (startTime.getTime() <= now.getTime()) {
        throw new BadRequestException({
          errorCode: 'BAD_REQUEST',
          message: 'Availability slots cannot be created in the past',
        });
      }
      if (endTime.getTime() <= startTime.getTime()) {
        throw new BadRequestException({
          errorCode: 'BAD_REQUEST',
          message: 'Slot endTime must be strictly after startTime',
        });
      }

      const slotType = item.slotType ?? AppointmentType.in_person;
      if (slotType !== AppointmentType.online && item.meetingLink) {
        throw new BadRequestException({
          errorCode: 'BAD_REQUEST',
          message: 'Meeting link can only be attached to online slots',
        });
      }

      const targetRole = item.organizationId
        ? activeRoles.find((r) => r.organizationId === item.organizationId)
        : activeRoles[0];
      if (!targetRole) {
        throw new ForbiddenException({
          errorCode: 'FORBIDDEN',
          message: 'Practitioner does not hold an active verified role in the requested organization',
        });
      }

      return {
        startTime,
        endTime,
        slotType,
        meetingLink: slotType === AppointmentType.online ? item.meetingLink?.trim() || null : null,
        role: targetRole,
      };
    });

    // Reject overlaps within the submitted batch (adjacent allowed)
    const sorted = [...parsedSlots].sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
    for (let i = 1; i < sorted.length; i++) {
      if (
        AppointmentsService.intervalsOverlap(
          sorted[i - 1].startTime,
          sorted[i - 1].endTime,
          sorted[i].startTime,
          sorted[i].endTime,
        )
      ) {
        throw new ConflictException({
          errorCode: 'SLOT_OVERLAP',
          message: 'Submitted slots overlap with each other',
        });
      }
    }

    const allDoctorRoleIds = practitioner.roles.map((r) => r.id);

    const feeSchedule =
      (await this.appointmentsRepository.getFeeSchedule?.()) ?? DEFAULT_FEE_SCHEDULE;
    const created = await this.appointmentsRepository.withContext(
      { userId: user.id, practitionerId: practitioner.id },
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${practitioner.id}))`;

        const existing = await this.appointmentsRepository.findOverlappingSlotsInTx(
          tx,
          allDoctorRoleIds,
          parsedSlots.map((s) => ({ startTime: s.startTime, endTime: s.endTime })),
        );

        for (const candidate of parsedSlots) {
          const conflict = existing.find((ex) =>
            AppointmentsService.intervalsOverlap(
              candidate.startTime,
              candidate.endTime,
              ex.startTime,
              ex.endTime,
            ),
          );
          if (conflict) {
            throw new ConflictException({
              errorCode: 'SLOT_OVERLAP',
              message: 'Requested slot overlaps with an existing availability slot',
            });
          }
        }

        const inserted: any[] = [];
        for (const candidate of parsedSlots) {
          const row = await tx.availabilitySlot.create({
            data: {
              organizationId: candidate.role.organizationId,
              practitionerRoleId: candidate.role.id,
              startTime: candidate.startTime,
              endTime: candidate.endTime,
              slotType: candidate.slotType,
              meetingLink: candidate.meetingLink,
              isBooked: false,
            },
            include: {
              organization: { select: { id: true, name: true, city: true } },
            },
          });
          inserted.push(
            this.formatSlot(row, this.computeSlotFee(candidate.role, row.startTime, feeSchedule)),
          );
        }

        await this.recordAuditInTx(tx, {
          actorUserId: user.id,
          organizationId: parsedSlots[0].role.organizationId,
          actionCode: 'SLOTS_CREATED',
          resourceType: 'AvailabilitySlot',
          resourceId: inserted[0]?.id ?? null,
          ipAddress,
          metadata: {
            practitionerId: practitioner.id,
            count: inserted.length,
            slotIds: inserted.map((s) => s.id),
          },
        });

        return inserted;
      },
    );

    return { items: created, count: created.length };
  }

  async listMySlots(user: AuthenticatedUser, query: QuerySlotsDto) {
    const practitioner = await this.requireApprovedPractitioner(user);
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(200, Math.max(1, query.limit ?? 50));
    const skip = (page - 1) * limit;

    const from = query.from ? new Date(query.from) : undefined;
    const to = query.to ? new Date(query.to) : undefined;
    if (from && to && from.getTime() > to.getTime()) {
      throw new BadRequestException({
        errorCode: 'BAD_REQUEST',
        message: 'Query parameter "from" must be on or before "to"',
      });
    }

    const roleIds = practitioner.roles.map((r) => r.id);
    if (roleIds.length === 0) {
      return {
        items: [],
        meta: { page, limit, total: 0, totalPages: 0 },
      };
    }

    const { total, items } = await this.appointmentsRepository.findDoctorSlots(
      roleIds,
      { from, to, skip, take: limit },
      { userId: user.id, practitionerId: practitioner.id },
    );

    const feeSchedule =
      (await this.appointmentsRepository.getFeeSchedule?.()) ?? DEFAULT_FEE_SCHEDULE;
    return {
      items: items.map((slot) =>
        this.formatSlot(slot, this.computeSlotFee(slot.practitionerRole, slot.startTime, feeSchedule)),
      ),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async deleteMySlot(user: AuthenticatedUser, slotId: string, ipAddress?: string) {
    const practitioner = await this.requireApprovedPractitioner(user);
    const slot = await this.appointmentsRepository.findSlotByIdSystem(slotId);

    if (!slot) {
      throw new NotFoundException({
        errorCode: 'NOT_FOUND',
        message: 'Availability slot not found',
      });
    }
    if (slot.practitionerRole.practitionerId !== practitioner.id) {
      throw new ForbiddenException({
        errorCode: 'FORBIDDEN',
        message: 'You cannot delete another doctor’s availability slot',
      });
    }

    return this.appointmentsRepository.withContext(
      {
        userId: user.id,
        practitionerId: practitioner.id,
        organizationId: slot.organizationId,
      },
      async (tx) => {
        const current = await tx.availabilitySlot.findUnique({ where: { id: slotId } });
        if (!current) {
          throw new NotFoundException({
            errorCode: 'NOT_FOUND',
            message: 'Availability slot not found',
          });
        }
        if (current.isBooked) {
          throw new ConflictException({
            errorCode: 'SLOT_ALREADY_BOOKED',
            message: 'Booked slots cannot be deleted; cancel the appointment first',
          });
        }

        const activeAppointment = await tx.appointment.findFirst({
          where: {
            slotId,
            status: {
              in: [
                AppointmentStatus.pending,
                AppointmentStatus.pending_payment,
                AppointmentStatus.booked,
                AppointmentStatus.arrived,
              ],
            },
          },
          select: { id: true },
        });
        if (activeAppointment) {
          throw new ConflictException({
            errorCode: 'SLOT_ALREADY_BOOKED',
            message: 'Booked slots cannot be deleted; cancel the appointment first',
          });
        }

        // Preserve historical cancelled/completed appointments while releasing the FK reference
        await tx.appointment.updateMany({
          where: { slotId },
          data: { slotId: null },
        });

        await tx.availabilitySlot.delete({ where: { id: slotId } });

        await this.recordAuditInTx(tx, {
          actorUserId: user.id,
          organizationId: slot.organizationId,
          actionCode: 'SLOT_DELETED',
          resourceType: 'AvailabilitySlot',
          resourceId: slotId,
          ipAddress,
          metadata: { practitionerId: practitioner.id, startTime: slot.startTime.toISOString() },
        });

        return { deleted: true, id: slotId };
      },
    );
  }

  // ============================================================================
  // UC-14: Patient / Public Directory Views Free Slots with Fee & Band
  // ============================================================================

  async listPublicDoctorSlots(practitionerId: string, query: QuerySlotsDto) {
    const practitioner =
      await this.appointmentsRepository.findApprovedDirectoryPractitionerById(practitionerId);
    if (!practitioner || practitioner.roles.length === 0) {
      throw new NotFoundException({
        errorCode: 'NOT_FOUND',
        message: 'Approved practitioner not found',
      });
    }

    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(200, Math.max(1, query.limit ?? 50));
    const skip = (page - 1) * limit;

    const now = new Date();
    const requestedFrom = query.from ? new Date(query.from) : undefined;
    const to = query.to ? new Date(query.to) : undefined;
    if (requestedFrom && to && requestedFrom.getTime() > to.getTime()) {
      throw new BadRequestException({
        errorCode: 'BAD_REQUEST',
        message: 'Query parameter "from" must be on or before "to"',
      });
    }

    const effectiveFrom =
      requestedFrom && requestedFrom.getTime() > now.getTime() ? requestedFrom : now;

    const roleIds = practitioner.roles.map((r) => r.id);
    const { total, items } = await this.appointmentsRepository.findPublicFreeSlots(roleIds, {
      from: effectiveFrom,
      to,
      skip,
      take: limit,
    });

    const feeSchedule =
      (await this.appointmentsRepository.getFeeSchedule?.()) ?? DEFAULT_FEE_SCHEDULE;
    return {
      items: items.map((slot) => {
        const fee = this.computeSlotFee(slot.practitionerRole, slot.startTime, feeSchedule);
        const formatted = this.formatSlot(slot, fee);
        // Never leak online meeting link before booking
        delete (formatted as any).meetingLink;
        return formatted;
      }),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // ============================================================================
  // UC-15: Atomic Patient Booking
  // ============================================================================

  async bookAppointment(user: AuthenticatedUser, dto: CreateAppointmentDto, ipAddress?: string) {
    const patient = await this.requireActivePatient(user);
    const reason = dto.reason.trim();
    if (!reason) {
      throw new BadRequestException({
        errorCode: 'BAD_REQUEST',
        message: 'Appointment reason is required',
      });
    }

    const slot = await this.appointmentsRepository.findSlotByIdSystem(dto.slotId);
    if (!slot) {
      throw new NotFoundException({
        errorCode: 'NOT_FOUND',
        message: 'Availability slot not found',
      });
    }

    const role = slot.practitionerRole;
    const practitioner = role?.practitioner;
    if (
      !practitioner ||
      practitioner.verificationStatus !== ApprovalStatus.approved ||
      practitioner.user?.status !== UserStatus.active
    ) {
      throw new ForbiddenException({
        errorCode: 'PRACTITIONER_NOT_APPROVED',
        message: 'Practitioner is not approved or active',
      });
    }
    if (!role.isActive || slot.organization?.status !== OrganizationStatus.verified) {
      throw new BadRequestException({
        errorCode: 'BAD_REQUEST',
        message: 'Selected practitioner role or clinic is not currently eligible for bookings',
      });
    }

    if (slot.startTime.getTime() <= Date.now()) {
      throw new BadRequestException({
        errorCode: 'BAD_REQUEST',
        message: 'Cannot book a slot in the past',
      });
    }

    const feeSchedule =
      (await this.appointmentsRepository.getFeeSchedule?.()) ?? DEFAULT_FEE_SCHEDULE;
    const fee = this.computeSlotFee(role, slot.startTime, feeSchedule);
    const paymentMethod = dto.paymentMethod ? await this.payments!.bookingPayment(dto.paymentMethod) : undefined;
    const isHeld = paymentMethod === 'online_test';
    const amountMinor = paymentMethod ? this.payments!.amountMinor(fee.feeAmount, fee.feeCurrency) : undefined;

    try {
      return await this.appointmentsRepository.withContext(
        { userId: user.id, patientId: patient.id },
        async (tx) => {
          if (isHeld) {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${patient.id}::text, 442104))`;
            const activeHolds = await tx.appointment.count({ where: {
              patientId: patient.id, status: AppointmentStatus.pending_payment, paymentHoldUntil: { gt: new Date() },
            } });
            if (activeHolds >= 3) {
              throw new HttpException('Finish or cancel an existing payment hold before booking again.', HttpStatus.TOO_MANY_REQUESTS);
            }
          }
          const claimed = await tx.availabilitySlot.updateMany({
            where: {
              id: slot.id, isBooked: false,
              ...(isHeld ? { startTime: { gt: new Date() } } : {}),
            },
            data: { isBooked: true },
          });

          if (claimed.count === 0) {
            throw new ConflictException({
              errorCode: 'SLOT_ALREADY_BOOKED',
              message: 'This time slot has already been booked',
            });
          }

          const created = await tx.appointment.create({
            data: {
              organizationId: slot.organizationId,
              patientId: patient.id,
              practitionerRoleId: slot.practitionerRoleId,
              slotId: slot.id,
              status: isHeld ? AppointmentStatus.pending_payment : AppointmentStatus.booked,
              ...(paymentMethod ? { paymentStatus: 'pending' as const } : {}),
              ...(isHeld ? { paymentHoldUntil: this.payments!.holdUntil(slot.startTime) } : {}),
              appointmentType: slot.slotType,
              reason,
              startTime: slot.startTime,
              endTime: slot.endTime,
              jitsiLink: slot.slotType === AppointmentType.online ? slot.meetingLink : null,
              feeAmount: fee.feeAmount,
              feeCurrency: fee.feeCurrency,
              feeBand: fee.feeBand,
              sourceSystem: 'healthdastaan-appointments',
            },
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
          });

          if (paymentMethod === 'pay_at_clinic') {
            await this.payments!.createClinicPayment(tx, created, amountMinor!, user.id);
          }

          await this.recordAuditInTx(tx, {
            actorUserId: user.id,
            patientId: patient.id,
            organizationId: slot.organizationId,
            actionCode: isHeld ? 'APPOINTMENT_PAYMENT_HELD' : 'APPOINTMENT_BOOKED',
            resourceType: 'Appointment',
            resourceId: created.id,
            ipAddress,
            metadata: {
              slotId: slot.id,
              practitionerRoleId: slot.practitionerRoleId,
              feeBand: fee.feeBand,
              feeAmount: fee.feeAmount,
              feeCurrency: fee.feeCurrency,
            },
          });

          return this.formatAppointment(created, null, true);
        },
      );
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new ConflictException({
          errorCode: 'SLOT_ALREADY_BOOKED',
          message: 'This time slot has already been booked',
        });
      }
      throw err;
    }
  }

  // ============================================================================
  // UC-16: View Own Appointments (Patient & Doctor)
  // ============================================================================

  async listPatientAppointments(user: AuthenticatedUser, query: QueryPatientAppointmentsDto) {
    const patient = await this.requireActivePatient(user);
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const skip = (page - 1) * limit;

    const from = query.from ? new Date(query.from) : undefined;
    const to = query.to ? new Date(query.to) : undefined;
    if (from && to && from.getTime() > to.getTime()) {
      throw new BadRequestException({
        errorCode: 'BAD_REQUEST',
        message: 'Query parameter "from" must be on or before "to"',
      });
    }

    const { total, items } = await this.appointmentsRepository.findPatientAppointments(
      patient.id,
      { from, to, status: query.status, skip, take: limit },
      { userId: user.id, patientId: patient.id },
    );

    return {
      items: items.map((a) => this.formatAppointment(a, null, true)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async listDoctorAppointments(user: AuthenticatedUser, query: QueryDoctorAppointmentsDto) {
    const practitioner = await this.requireApprovedPractitioner(user);
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const skip = (page - 1) * limit;

    const from = query.from ? new Date(query.from) : undefined;
    const to = query.to ? new Date(query.to) : undefined;
    if (from && to && from.getTime() > to.getTime()) {
      throw new BadRequestException({
        errorCode: 'BAD_REQUEST',
        message: 'Query parameter "from" must be on or before "to"',
      });
    }

    const ctx = { userId: user.id, practitionerId: practitioner.id };
    const { total, items } = await this.appointmentsRepository.findDoctorAppointments(
      practitioner.id,
      { from, to, status: query.status, skip, take: limit },
      ctx,
    );

    const uniquePatientIds = [...new Set(items.map((a) => a.patientId))];
    const patients = await this.appointmentsRepository.findMinimalPatientsByIds(uniquePatientIds, {
      ...ctx,
      authorizedPatientIds: uniquePatientIds,
    });
    const patientMap = new Map(patients.map((p) => [p.id, p]));

    return {
      items: items.map((a) => this.formatAppointment(a, patientMap.get(a.patientId) ?? null)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  // ============================================================================
  // UC-17: Cancel Appointment (Patient or Assigned Doctor, Before Start)
  // ============================================================================

  async cancelAppointment(
    user: AuthenticatedUser,
    appointmentId: string,
    dto: CancelAppointmentDto,
    ipAddress?: string,
  ) {
    const reason = dto.reason.trim();
    if (reason.length < 3) {
      throw new BadRequestException({
        errorCode: 'BAD_REQUEST',
        message: 'Cancellation reason must be at least 3 characters',
      });
    }

    const appointment = await this.appointmentsRepository.findAppointmentByIdSystem(appointmentId);
    if (!appointment) {
      throw new NotFoundException({
        errorCode: 'NOT_FOUND',
        message: 'Appointment not found',
      });
    }

    const isPatientMatch = Boolean(user.patientId && appointment.patientId === user.patientId);
    const isDoctorMatch = Boolean(
      user.practitionerId && appointment.practitionerRole?.practitionerId === user.practitionerId,
    );

    const isOrgFrontDesk = await this.isOrgSchedulerForOrg(user.id, appointment.organizationId);

    const activeRole = user.activeRole || user.role;
    let actingAsDoctor = false;
    if (activeRole === 'practitioner') {
      if (!isDoctorMatch && !isOrgFrontDesk) {
        throw new ForbiddenException({
          errorCode: 'FORBIDDEN',
          message: 'You are not assigned to this appointment',
        });
      }
      if (isDoctorMatch) {
        await this.requireApprovedPractitioner(user);
        actingAsDoctor = true;
      }
    } else if (activeRole === 'patient') {
      if (!isPatientMatch) {
        throw new ForbiddenException({
          errorCode: 'FORBIDDEN',
          message: 'You do not own this appointment',
        });
      }
    } else if (isDoctorMatch) {
      await this.requireApprovedPractitioner(user);
      actingAsDoctor = true;
    } else if (!isPatientMatch && !isOrgFrontDesk) {
      throw new ForbiddenException({
        errorCode: 'FORBIDDEN',
        message: 'You are not authorized to cancel this appointment',
      });
    }

    const now = new Date();
    if (
      !CANCELLABLE_STATUSES.has(appointment.status) ||
      now.getTime() >= appointment.startTime.getTime()
    ) {
      throw new BadRequestException({
        errorCode: 'APPOINTMENT_NOT_CANCELLABLE',
        message: 'Appointment can only be cancelled before its scheduled start time while active',
      });
    }

    const ctx = actingAsDoctor
      ? {
          userId: user.id,
          practitionerId: appointment.practitionerRole.practitionerId,
          organizationId: appointment.organizationId,
        }
      : {
          userId: user.id,
          patientId: appointment.patientId,
        };

    const hasPayment = Boolean(appointment.paymentStatus && this.payments);
    const paymentContext = hasPayment ? { ...ctx, systemContext: true } : ctx;
    return this.appointmentsRepository.withContext(paymentContext, async (tx) => {
      if (hasPayment) {
        await tx.$queryRaw`SELECT id FROM appointments WHERE id = ${appointment.id}::uuid FOR UPDATE`;
      }
      const cancelledAt = new Date();
      const updatedCount = await tx.appointment.updateMany({
        where: {
          id: appointment.id,
          status: { in: [...CANCELLABLE_STATUSES] },
          ...(hasPayment ? { startTime: { gt: cancelledAt } } : {}),
        },
        data: {
          status: AppointmentStatus.cancelled,
          cancelledByUserId: user.id,
          cancelReason: reason,
          cancelledAt,
          ...(hasPayment ? { paymentHoldUntil: null } : {}),
        },
      });

      if (updatedCount.count === 0) {
        throw new BadRequestException({
          errorCode: 'APPOINTMENT_NOT_CANCELLABLE',
          message: 'Appointment is no longer cancellable',
        });
      }

      if (hasPayment) await this.payments!.cancelInTransaction(tx, appointment.id, user.id);

      if (appointment.slotId) {
        await tx.availabilitySlot.updateMany({
          where: { id: appointment.slotId },
          data: { isBooked: false },
        });
      }

      await this.recordAuditInTx(tx, {
        actorUserId: user.id,
        patientId: appointment.patientId,
        organizationId: appointment.organizationId,
        actionCode: 'APPOINTMENT_CANCELLED',
        resourceType: 'Appointment',
        resourceId: appointment.id,
        ipAddress,
        metadata: {
          cancelledByRole: actingAsDoctor ? 'practitioner' : 'patient',
          reason,
          slotId: appointment.slotId,
        },
      });

      const refreshed = await tx.appointment.findUniqueOrThrow({
        where: { id: appointment.id },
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
      });

      return this.formatAppointment(refreshed);
    });
  }

  // ============================================================================
  // UC-18: Assigned Doctor Completes Appointment (Creates Encounter + Queues FHIR)
  // ============================================================================

  async completeAppointment(
    user: AuthenticatedUser,
    appointmentId: string,
    dto: CompleteAppointmentDto,
    ipAddress?: string,
  ) {
    const appointment = await this.appointmentsRepository.findAppointmentByIdSystem(appointmentId);

    if (!appointment) {
      throw new NotFoundException({
        errorCode: 'NOT_FOUND',
        message: 'Appointment not found',
      });
    }

    let practitioner: { id: string; availabilityStatus: string } | null = null;
    if (user.role === 'practitioner') {
      const p = await this.requireApprovedPractitioner(user);
      if (appointment.practitionerRole?.practitionerId !== p.id) {
        throw new ForbiddenException({
          errorCode: 'FORBIDDEN',
          message: 'Only the assigned doctor can complete this appointment',
        });
      }
      practitioner = p;
    } else {
      const membership = await this.resolveOrgSchedulerMembership(user.id, appointment.organizationId);
      if (!['owner', 'admin', 'front_desk'].includes(membership.staffRole)) {
        throw new ForbiddenException({
          errorCode: 'FORBIDDEN',
          message: 'Only the assigned doctor or clinic staff can complete this appointment',
        });
      }
    }

    const now = new Date();
    if (
      !COMPLETABLE_STATUSES.has(appointment.status) ||
      now.getTime() < appointment.startTime.getTime()
    ) {
      throw new BadRequestException({
        errorCode: 'APPOINTMENT_NOT_COMPLETABLE',
        message:
          'Appointment can only be completed after its scheduled start time while booked or arrived',
      });
    }

    const notes = dto.notes?.trim();
    const encounterReason = notes
      ? appointment.reason
        ? `${appointment.reason} — ${notes}`
        : notes
      : appointment.reason;

    const encounterClass =
      appointment.appointmentType === AppointmentType.online
        ? EncounterClass.virtual
        : EncounterClass.ambulatory;

    return this.appointmentsRepository.withContext(
      {
        userId: user.id,
        practitionerId: practitioner?.id ?? appointment.practitionerRole?.practitionerId,
        organizationId: appointment.organizationId,
        systemContext: !practitioner,
      },
      async (tx) => {
        const updatedCount = await tx.appointment.updateMany({
          where: {
            id: appointment.id,
            status: { in: [...COMPLETABLE_STATUSES] },
          },
          data: {
            status: AppointmentStatus.fulfilled,
            completedAt: now,
          },
        });

        if (updatedCount.count === 0) {
          throw new BadRequestException({
            errorCode: 'APPOINTMENT_NOT_COMPLETABLE',
            message: 'Appointment is no longer completable',
          });
        }

        const encounter = await tx.encounter.create({
          data: {
            organizationId: appointment.organizationId,
            patientId: appointment.patientId,
            appointmentId: appointment.id,
            practitionerRoleId: appointment.practitionerRoleId,
            status: EncounterStatus.finished,
            encounterClass,
            reason: encounterReason || null,
            periodStart: appointment.startTime,
            periodEnd: now,
            sourceSystem: 'healthdastaan-appointments',
          },
        });

        await queueFhirSyncInTx(tx, {
          patientId: appointment.patientId,
          organizationId: appointment.organizationId,
          resourceType: 'Encounter',
          resourceId: encounter.id,
          action: 'upsert',
        });

        if (practitioner && practitioner.availabilityStatus === 'busy') {
          const nextStatus = dto.nextAvailabilityStatus ?? 'offline';
          await tx.practitioner.update({
            where: { id: practitioner.id },
            data: {
              availabilityStatus: nextStatus,
              availabilityChangedAt: now,
              offlineReason: nextStatus === 'offline' ? 'manual' : null,
              ...(nextStatus === 'online' ? { lastHeartbeatAt: now } : {}),
            },
          });
        }

        await this.recordAuditInTx(tx, {
          actorUserId: user.id,
          patientId: appointment.patientId,
          organizationId: appointment.organizationId,
          actionCode: 'APPOINTMENT_COMPLETED',
          resourceType: 'Appointment',
          resourceId: appointment.id,
          ipAddress,
          metadata: {
            encounterId: encounter.id,
            encounterClass,
            practitionerId: practitioner?.id ?? appointment.practitionerRole?.practitionerId,
          },
        });

        const refreshed = await tx.appointment.findUniqueOrThrow({
          where: { id: appointment.id },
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
        });

        return {
          ...this.formatAppointment(refreshed),
          encounter: {
            id: encounter.id,
            status: encounter.status,
            encounterClass: encounter.encounterClass,
            reason: encounter.reason,
            periodStart: encounter.periodStart,
            periodEnd: encounter.periodEnd,
          },
        };
      },
    );
  }

  // ============================================================================
  // Clinic / Front-Desk Scheduling, Booking & Rescheduling (G3)
  // ============================================================================

  private async resolveOrgSchedulerMembership(userId: string, organizationId?: string) {
    const memberships = await this.appointmentsRepository['prisma'].organizationMember.findMany({
      where: {
        userId,
        status: 'active',
        ...(organizationId ? { organizationId } : {}),
        staffRole: { in: ['owner', 'admin', 'front_desk', 'practitioner'] },
      },
      include: { organization: true },
      orderBy: { createdAt: 'asc' },
    });
    const verified = memberships.find((m: any) => m.organization?.status === 'verified');
    if (!verified) {
      throw new ForbiddenException('Active verified clinic or organization membership required');
    }
    return verified;
  }

  private async isOrgSchedulerForOrg(userId: string, organizationId: string): Promise<boolean> {
    const prisma = this.appointmentsRepository?.['prisma'];
    if (!prisma?.organizationMember?.findFirst) return false;
    const m = await prisma.organizationMember.findFirst({
      where: {
        userId,
        organizationId,
        status: 'active',
        staffRole: { in: ['owner', 'admin', 'front_desk'] },
        organization: { status: 'verified' },
      },
    });
    return Boolean(m);
  }

  async listOrgSlots(user: AuthenticatedUser, query: QueryOrgAppointmentsDto) {
    const membership = await this.resolveOrgSchedulerMembership(user.id, query.organizationId);
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const skip = (page - 1) * limit;
    const where = {
      organizationId: membership.organizationId,
      startTime: { gt: new Date() },
    };
    const [total, slots] = await Promise.all([
      this.appointmentsRepository['prisma'].availabilitySlot.count({ where }),
      this.appointmentsRepository['prisma'].availabilitySlot.findMany({
        where,
        orderBy: [{ startTime: 'asc' }, { id: 'desc' }],
        skip,
        take: limit,
        include: {
          organization: { select: { id: true, name: true, city: true } },
          practitionerRole: {
            select: {
              id: true,
              specialtyCode: true,
              feeAmount: true,
              feeNightAmount: true,
              feeCurrency: true,
              practitioner: {
                select: { id: true, givenName: true, familyName: true, category: true },
              },
            },
          },
        },
      }),
    ]);
    return {
      data: slots,
      meta: { page, limit, total, totalPages: total === 0 ? 0 : Math.ceil(total / limit) },
    };
  }

  async listOrgAppointments(user: AuthenticatedUser, query: QueryOrgAppointmentsDto) {
    const membership = await this.resolveOrgSchedulerMembership(user.id, query.organizationId);
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const skip = (page - 1) * limit;
    const where: any = {
      organizationId: membership.organizationId,
      ...(query.status ? { status: query.status } : {}),
    };
    return this.appointmentsRepository.withContext(
      { userId: user.id, organizationId: membership.organizationId, systemContext: true },
      async (tx) => {
        const [total, rows] = await Promise.all([
          tx.appointment.count({ where }),
          tx.appointment.findMany({
            where,
            orderBy: [{ startTime: 'desc' }, { id: 'desc' }],
            skip,
            take: limit,
            include: {
              organization: { select: { id: true, name: true, city: true } },
              patient: { select: { id: true, givenName: true, familyName: true, user: { select: { phone: true } } } },
              practitionerRole: {
                select: {
                  id: true,
                  specialtyCode: true,
                  practitioner: { select: { id: true, givenName: true, familyName: true, category: true } },
                },
              },
            },
          }),
        ]);
        const data = rows.map((r: any) => ({
          id: r.id,
          organizationId: r.organizationId,
          organizationName: r.organization?.name,
          organizationCity: r.organization?.city,
          patientId: r.patientId,
          patientName: r.patient ? `${r.patient.givenName} ${r.patient.familyName}`.trim() : 'Patient',
          patientPhone: r.patient?.user?.phone ?? null,
          practitionerName: r.practitionerRole?.practitioner
            ? `${r.practitionerRole.practitioner.givenName} ${r.practitionerRole.practitioner.familyName}`.trim()
            : 'Doctor',
          slotId: r.slotId,
          departmentId: r.departmentId,
          serviceId: r.serviceId,
          bookedByUserId: r.bookedByUserId,
          status: r.status,
          appointmentType: r.appointmentType,
          reason: r.reason,
          startTime: r.startTime,
          endTime: r.endTime,
          feeAmount: r.feeAmount ? Number(r.feeAmount) : null,
          feeCurrency: r.feeCurrency,
          feeBand: r.feeBand,
          paymentStatus: r.paymentStatus,
        }));
        return {
          data,
          meta: { page, limit, total, totalPages: total === 0 ? 0 : Math.ceil(total / limit) },
        };
      },
    );
  }

  async bookClinicAppointment(
    user: AuthenticatedUser,
    dto: FrontDeskBookAppointmentDto,
    ipAddress?: string,
  ) {
    const membership = await this.resolveOrgSchedulerMembership(user.id, dto.organizationId);
    if (!['owner', 'admin', 'front_desk'].includes(membership.staffRole)) {
      throw new ForbiddenException('Front desk, admin, or owner role required to book clinic appointments');
    }

    const slot = await this.appointmentsRepository.withContext({ systemContext: true }, (tx) =>
      tx.availabilitySlot.findUnique({
        where: { id: dto.slotId },
        include: {
          practitionerRole: { include: { practitioner: true } },
          organization: true,
        },
      }),
    );
    if (!slot || slot.organizationId !== membership.organizationId) {
      throw new NotFoundException('Slot not found in this organization');
    }
    if (slot.startTime.getTime() <= Date.now()) {
      throw new BadRequestException('Cannot book a slot in the past');
    }

    let patient = null as any;
    if (dto.patientId) {
      patient = await this.appointmentsRepository.withContext({ systemContext: true }, (tx) =>
        tx.patient.findUnique({ where: { id: dto.patientId } }),
      );
    } else if (dto.patientEmail) {
      const targetUser = await this.appointmentsRepository.withContext({ systemContext: true }, (tx) =>
        tx.user.findUnique({
          where: { email: dto.patientEmail!.toLowerCase().trim() },
          include: { patient: true },
        }),
      );
      patient = targetUser?.patient ?? null;
    }
    if (!patient) {
      throw new NotFoundException('Patient record not found for booking');
    }

    const feeSchedule =
      (await this.appointmentsRepository.getFeeSchedule?.()) ?? DEFAULT_FEE_SCHEDULE;
    const fee = this.computeSlotFee(slot.practitionerRole, slot.startTime, feeSchedule);

    return this.appointmentsRepository.withContext(
      { userId: user.id, patientId: patient.id, organizationId: membership.organizationId, systemContext: true },
      async (tx) => {
        const claimed = await tx.availabilitySlot.updateMany({
          where: { id: slot.id, isBooked: false },
          data: { isBooked: true },
        });
        if (claimed.count === 0) {
          throw new ConflictException({
            errorCode: 'SLOT_ALREADY_BOOKED',
            message: 'This time slot has already been booked',
          });
        }
        const created = await tx.appointment.create({
          data: {
            organizationId: slot.organizationId,
            patientId: patient.id,
            practitionerRoleId: slot.practitionerRoleId,
            slotId: slot.id,
            departmentId: slot.departmentId,
            serviceId: dto.serviceId ?? slot.serviceId ?? null,
            bookedByUserId: user.id,
            status: AppointmentStatus.booked,
            appointmentType: slot.slotType,
            reason: dto.reason?.trim() || null,
            startTime: slot.startTime,
            endTime: slot.endTime,
            jitsiLink: slot.slotType === AppointmentType.online ? slot.meetingLink : null,
            feeAmount: fee.feeAmount,
            feeCurrency: fee.feeCurrency,
            feeBand: fee.feeBand,
            paymentStatus: 'pending',
            sourceSystem: 'healthdastaan-front-desk',
          },
          include: {
            organization: { select: { id: true, name: true, city: true } },
            practitionerRole: {
              select: {
                id: true,
                specialtyCode: true,
                practitioner: { select: { id: true, givenName: true, familyName: true, category: true, qualification: true } },
              },
            },
            encounters: { select: { id: true, status: true, encounterClass: true } },
          },
        });
        await this.recordAuditInTx(tx, {
          actorUserId: user.id,
          patientId: patient.id,
          organizationId: slot.organizationId,
          actionCode: 'APPOINTMENT_BOOKED_BY_FRONT_DESK',
          resourceType: 'Appointment',
          resourceId: created.id,
          ipAddress,
          metadata: { slotId: slot.id, bookedByUserId: user.id },
        });
        return this.formatAppointment(created);
      },
    );
  }

  async rescheduleAppointment(
    user: AuthenticatedUser,
    appointmentId: string,
    dto: RescheduleAppointmentDto,
    ipAddress?: string,
  ) {
    const appointment = await this.appointmentsRepository.findAppointmentByIdSystem(appointmentId);
    if (!appointment) {
      throw new NotFoundException('Appointment not found');
    }
    const isPatientMatch = Boolean(user.patientId && appointment.patientId === user.patientId);
    const isDoctorMatch = Boolean(
      user.practitionerId && appointment.practitionerRole?.practitionerId === user.practitionerId,
    );
    const isOrgFrontDesk = await this.isOrgSchedulerForOrg(user.id, appointment.organizationId);
    if (!isPatientMatch && !isDoctorMatch && !isOrgFrontDesk) {
      throw new ForbiddenException('Not authorized to reschedule this appointment');
    }
    if (!CANCELLABLE_STATUSES.has(appointment.status)) {
      throw new BadRequestException('Only active booked appointments can be rescheduled');
    }

    const newSlot = await this.appointmentsRepository.withContext({ systemContext: true }, (tx) =>
      tx.availabilitySlot.findUnique({
        where: { id: dto.newSlotId },
        include: { practitionerRole: true },
      }),
    );
    if (!newSlot || newSlot.organizationId !== appointment.organizationId) {
      throw new NotFoundException('New slot not found in this clinic');
    }
    if (newSlot.startTime.getTime() <= Date.now()) {
      throw new BadRequestException('New slot must be in the future');
    }

    const feeSchedule =
      (await this.appointmentsRepository.getFeeSchedule?.()) ?? DEFAULT_FEE_SCHEDULE;
    const fee = this.computeSlotFee(newSlot.practitionerRole, newSlot.startTime, feeSchedule);

    return this.appointmentsRepository.withContext(
      { userId: user.id, patientId: appointment.patientId, organizationId: appointment.organizationId, systemContext: true },
      async (tx) => {
        const claimed = await tx.availabilitySlot.updateMany({
          where: { id: newSlot.id, isBooked: false },
          data: { isBooked: true },
        });
        if (claimed.count === 0) {
          throw new ConflictException({
            errorCode: 'SLOT_ALREADY_BOOKED',
            message: 'The selected new slot is already booked',
          });
        }
        if (appointment.slotId) {
          await tx.availabilitySlot.updateMany({
            where: { id: appointment.slotId },
            data: { isBooked: false },
          });
        }
        const updated = await tx.appointment.update({
          where: { id: appointment.id },
          data: {
            slotId: newSlot.id,
            practitionerRoleId: newSlot.practitionerRoleId,
            startTime: newSlot.startTime,
            endTime: newSlot.endTime,
            appointmentType: newSlot.slotType,
            jitsiLink: newSlot.slotType === AppointmentType.online ? newSlot.meetingLink : null,
            feeAmount: fee.feeAmount,
            feeBand: fee.feeBand,
            reason: dto.reason?.trim() || appointment.reason,
          },
          include: {
            organization: { select: { id: true, name: true, city: true } },
            practitionerRole: {
              select: {
                id: true,
                specialtyCode: true,
                practitioner: { select: { id: true, givenName: true, familyName: true, category: true, qualification: true } },
              },
            },
            encounters: { select: { id: true, status: true, encounterClass: true } },
          },
        });
        await this.recordAuditInTx(tx, {
          actorUserId: user.id,
          patientId: appointment.patientId,
          organizationId: appointment.organizationId,
          actionCode: 'APPOINTMENT_RESCHEDULED',
          resourceType: 'Appointment',
          resourceId: appointment.id,
          ipAddress,
          metadata: { previousSlotId: appointment.slotId, newSlotId: newSlot.id },
        });
        return this.formatAppointment(updated);
      },
    );
  }

  async arriveAppointment(
    user: AuthenticatedUser,
    appointmentId: string,
    ipAddress?: string,
  ) {
    const appointment = await this.appointmentsRepository.findAppointmentByIdSystem(appointmentId);
    if (!appointment) {
      throw new NotFoundException({ errorCode: 'NOT_FOUND', message: 'Appointment not found' });
    }
    const membership = await this.resolveOrgSchedulerMembership(user.id, appointment.organizationId);
    if (!['owner', 'admin', 'front_desk'].includes(membership.staffRole)) {
      throw new ForbiddenException({
        errorCode: 'FORBIDDEN',
        message: 'Only clinic staff or front desk can mark a patient as arrived',
      });
    }
    if (appointment.status !== AppointmentStatus.booked) {
      throw new BadRequestException({
        errorCode: 'APPOINTMENT_NOT_ARRIVABLE',
        message: 'Only booked appointments can be marked as arrived',
      });
    }
    return this.appointmentsRepository.withContext(
      { userId: user.id, organizationId: appointment.organizationId, systemContext: true },
      async (tx) => {
        const updated = await tx.appointment.update({
          where: { id: appointment.id },
          data: { status: AppointmentStatus.arrived },
          include: {
            organization: { select: { id: true, name: true, city: true } },
            practitionerRole: {
              select: {
                id: true,
                specialtyCode: true,
                practitioner: { select: { id: true, givenName: true, familyName: true, category: true, qualification: true } },
              },
            },
            encounters: { select: { id: true, status: true, encounterClass: true } },
          },
        });
        await this.recordAuditInTx(tx, {
          actorUserId: user.id,
          patientId: appointment.patientId,
          organizationId: appointment.organizationId,
          actionCode: 'APPOINTMENT_ARRIVED',
          resourceType: 'Appointment',
          resourceId: appointment.id,
          ipAddress,
        });
        return this.formatAppointment(updated);
      },
    );
  }

  async noShowAppointment(
    user: AuthenticatedUser,
    appointmentId: string,
    ipAddress?: string,
  ) {
    const appointment = await this.appointmentsRepository.findAppointmentByIdSystem(appointmentId);
    if (!appointment) {
      throw new NotFoundException({ errorCode: 'NOT_FOUND', message: 'Appointment not found' });
    }
    if (user.role === 'practitioner') {
      const practitioner = await this.requireApprovedPractitioner(user);
      if (appointment.practitionerRole?.practitionerId !== practitioner.id) {
        throw new ForbiddenException({
          errorCode: 'FORBIDDEN',
          message: 'Only the assigned doctor can mark this appointment as no-show',
        });
      }
    } else {
      const membership = await this.resolveOrgSchedulerMembership(user.id, appointment.organizationId);
      if (!['owner', 'admin', 'front_desk'].includes(membership.staffRole)) {
        throw new ForbiddenException({
          errorCode: 'FORBIDDEN',
          message: 'Only clinic staff or the assigned doctor can mark an appointment as no-show',
        });
      }
    }
    if (!COMPLETABLE_STATUSES.has(appointment.status)) {
      throw new BadRequestException({
        errorCode: 'APPOINTMENT_NOT_NOSHOWABLE',
        message: 'Only booked or arrived appointments can be marked as no-show',
      });
    }
    return this.appointmentsRepository.withContext(
      { userId: user.id, organizationId: appointment.organizationId, systemContext: true },
      async (tx) => {
        const updated = await tx.appointment.update({
          where: { id: appointment.id },
          data: { status: AppointmentStatus.noshow },
          include: {
            organization: { select: { id: true, name: true, city: true } },
            practitionerRole: {
              select: {
                id: true,
                specialtyCode: true,
                practitioner: { select: { id: true, givenName: true, familyName: true, category: true, qualification: true } },
              },
            },
            encounters: { select: { id: true, status: true, encounterClass: true } },
          },
        });
        await this.recordAuditInTx(tx, {
          actorUserId: user.id,
          patientId: appointment.patientId,
          organizationId: appointment.organizationId,
          actionCode: 'APPOINTMENT_NO_SHOW',
          resourceType: 'Appointment',
          resourceId: appointment.id,
          ipAddress,
        });
        return this.formatAppointment(updated);
      },
    );
  }

  async createOrgSlots(
    user: AuthenticatedUser,
    dto: CreateSlotsDto & { practitionerRoleId?: string; practitionerId?: string },
    ipAddress?: string,
  ) {
    const membership = await this.resolveOrgSchedulerMembership(user.id, dto.organizationId);
    if (!['owner', 'admin', 'front_desk'].includes(membership.staffRole)) {
      throw new ForbiddenException({
        errorCode: 'FORBIDDEN',
        message: 'Only clinic front desk or admins can create clinic slots',
      });
    }
    const roles = await this.appointmentsRepository['prisma'].practitionerRole.findMany({
      where: {
        organizationId: membership.organizationId,
        isActive: true,
        ...(dto.practitionerRoleId ? { id: dto.practitionerRoleId } : {}),
        ...(dto.practitionerId ? { practitionerId: dto.practitionerId } : {}),
      },
      include: { practitioner: true, organization: true },
    });
    const targetRole = roles[0];
    if (!targetRole) {
      throw new ForbiddenException({
        errorCode: 'FORBIDDEN',
        message: 'No active practitioner role found in this clinic for slot creation',
      });
    }
    const rawItems = this.normalizeRequestedSlots(dto);
    const now = new Date();
    const parsedSlots = rawItems.map((item) => {
      const startTime = new Date(item.startTime);
      const endTime = new Date(item.endTime);
      if (Number.isNaN(startTime.getTime()) || Number.isNaN(endTime.getTime())) {
        throw new BadRequestException({ errorCode: 'BAD_REQUEST', message: 'Slot startTime and endTime must be valid ISO 8601 dates' });
      }
      if (startTime.getTime() <= now.getTime()) {
        throw new BadRequestException({ errorCode: 'BAD_REQUEST', message: 'Availability slots cannot be created in the past' });
      }
      if (endTime.getTime() <= startTime.getTime()) {
        throw new BadRequestException({ errorCode: 'BAD_REQUEST', message: 'Slot endTime must be strictly after startTime' });
      }
      const slotType = item.slotType ?? AppointmentType.in_person;
      if (slotType !== AppointmentType.online && item.meetingLink) {
        throw new BadRequestException({ errorCode: 'BAD_REQUEST', message: 'Meeting link can only be attached to online slots' });
      }
      return {
        startTime,
        endTime,
        slotType,
        meetingLink: slotType === AppointmentType.online ? item.meetingLink?.trim() || null : null,
      };
    });
    const sorted = [...parsedSlots].sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
    for (let i = 1; i < sorted.length; i++) {
      if (AppointmentsService.intervalsOverlap(sorted[i - 1].startTime, sorted[i - 1].endTime, sorted[i].startTime, sorted[i].endTime)) {
        throw new ConflictException({ errorCode: 'SLOT_OVERLAP', message: 'Submitted availability slots overlap with each other' });
      }
    }

    return this.appointmentsRepository.withContext(
      { userId: user.id, organizationId: membership.organizationId, systemContext: true },
      async (tx) => {
        const created: any[] = [];
        for (const s of sorted) {
          const existingOverlap = await tx.availabilitySlot.findFirst({
            where: {
              practitionerRoleId: targetRole.id,
              startTime: { lt: s.endTime },
              endTime: { gt: s.startTime },
            },
          });
          if (existingOverlap) {
            throw new ConflictException({ errorCode: 'SLOT_OVERLAP', message: 'Slot overlaps with an existing availability slot' });
          }
          const slot = await tx.availabilitySlot.create({
            data: {
              practitionerRoleId: targetRole.id,
              organizationId: membership.organizationId,
              startTime: s.startTime,
              endTime: s.endTime,
              slotType: s.slotType,
              meetingLink: s.meetingLink,
              isBooked: false,
            },
          });
          created.push(slot);
        }
        await this.recordAuditInTx(tx, {
          actorUserId: user.id,
          organizationId: membership.organizationId,
          actionCode: 'SLOTS_CREATED_BY_STAFF',
          resourceType: 'AvailabilitySlot',
          resourceId: created[0]?.id,
          ipAddress,
          metadata: { count: created.length, practitionerRoleId: targetRole.id },
        });
        return { slots: created, count: created.length };
      },
    );
  }

  async deleteOrgSlot(user: AuthenticatedUser, slotId: string, ipAddress?: string) {
    const slot = await this.appointmentsRepository.findSlotByIdSystem(slotId);
    if (!slot) {
      throw new NotFoundException({ errorCode: 'NOT_FOUND', message: 'Availability slot not found' });
    }
    const membership = await this.resolveOrgSchedulerMembership(user.id, slot.organizationId);
    if (!['owner', 'admin', 'front_desk'].includes(membership.staffRole)) {
      throw new ForbiddenException({
        errorCode: 'FORBIDDEN',
        message: 'Only clinic front desk or admins can withdraw clinic slots',
      });
    }
    if (slot.organizationId !== membership.organizationId) {
      throw new ForbiddenException({
        errorCode: 'FORBIDDEN',
        message: 'You cannot withdraw slots belonging to another clinic',
      });
    }
    return this.appointmentsRepository.withContext(
      { userId: user.id, organizationId: membership.organizationId, systemContext: true },
      async (tx) => {
        const current = await tx.availabilitySlot.findUnique({ where: { id: slotId } });
        if (!current) {
          throw new NotFoundException({ errorCode: 'NOT_FOUND', message: 'Availability slot not found' });
        }
        if (current.isBooked) {
          throw new ConflictException({
            errorCode: 'SLOT_ALREADY_BOOKED',
            message: 'Booked slots cannot be withdrawn; cancel the appointment first',
          });
        }
        const activeAppointment = await tx.appointment.findFirst({
          where: {
            slotId,
            status: { in: [AppointmentStatus.booked, AppointmentStatus.arrived, AppointmentStatus.pending_payment] },
          },
        });
        if (activeAppointment) {
          throw new ConflictException({
            errorCode: 'SLOT_ALREADY_BOOKED',
            message: 'Booked slots cannot be withdrawn; cancel the appointment first',
          });
        }
        await tx.availabilitySlot.delete({ where: { id: slotId } });
        await this.recordAuditInTx(tx, {
          actorUserId: user.id,
          organizationId: membership.organizationId,
          actionCode: 'SLOT_DELETED_BY_STAFF',
          resourceType: 'AvailabilitySlot',
          resourceId: slotId,
          ipAddress,
        });
        return { deleted: true, id: slotId };
      },
    );
  }
}
