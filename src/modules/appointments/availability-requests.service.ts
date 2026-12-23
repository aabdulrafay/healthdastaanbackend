import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import {
  ApprovalStatus,
  AppointmentStatus,
  AppointmentType,
  OrganizationStatus,
  PaymentStatus,
  Prisma,
  UserStatus,
} from '@prisma/client';
import { randomUUID } from 'crypto';
import {
  buildCursorPage,
  buildCursorWhere,
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
} from 'src/common/dto/pagination.dto';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { PrismaService } from 'src/database/prisma.service';
import { AuditService } from '../audit/audit.service';
import { FeatureFlagsService } from '../feature-flags';
import { AppointmentsRepository } from './appointments.repository';
import { AppointmentsService, DEFAULT_FEE_SCHEDULE } from './appointments.service';
import {
  CreateAppointmentRequestDto,
  CreateConsultationRequestDto,
  DeclineRequestDto,
  ProposeAppointmentTimeDto,
  QueryAvailablePractitionersDto,
  UpdateAvailabilityDto,
} from './dto';

const HEARTBEAT_TIMEOUT_MS = 10 * 60 * 1000;
const BUSY_TIMEOUT_MS = 30 * 60 * 1000;
const INSTANT_REQUEST_TTL_MS = 60 * 1000;
const SLOT_DURATION_MS = 30 * 60 * 1000;
const MIN_TIME_REQUEST_LEAD_MS = 2 * 60 * 60 * 1000;
const TIME_REQUEST_MAX_TTL_MS = 24 * 60 * 60 * 1000;
const TIME_REQUEST_BEFORE_START_MS = 60 * 60 * 1000;

const ACTIVE_APPOINTMENT_STATUSES: AppointmentStatus[] = [
  AppointmentStatus.booked,
  AppointmentStatus.arrived,
  AppointmentStatus.pending_payment,
];

@Injectable()
export class AvailabilityRequestsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly appointmentsRepository: AppointmentsRepository,
    private readonly appointmentsService: AppointmentsService,
    @Optional() private readonly auditService?: AuditService,
    @Optional() private readonly featureFlagsService?: FeatureFlagsService,
  ) {}

  private buildJitsiLink(): string {
    return `https://meet.jit.si/healthdastaan-${randomUUID()}`;
  }

  private async requirePatient(user: AuthenticatedUser) {
    const patient = await this.prisma.withContext(
      { userId: user.id },
      (tx) => tx.patient.findUnique({ where: { userId: user.id } }),
    );
    if (!patient) {
      throw new ForbiddenException({
        errorCode: 'FORBIDDEN',
        message: 'Patient profile is required',
      });
    }
    return patient;
  }

  private async requireApprovedPractitioner(user: AuthenticatedUser) {
    const practitioner = await this.appointmentsRepository.findPractitionerByUserId(user.id);
    if (
      !practitioner ||
      practitioner.verificationStatus !== ApprovalStatus.approved ||
      practitioner.user?.status !== UserStatus.active
    ) {
      throw new ForbiddenException({
        errorCode: 'PRACTITIONER_NOT_APPROVED',
        message: 'Approved practitioner account required',
      });
    }
    return practitioner;
  }

  /**
   * Lazily transitions stale online/busy practitioners to offline without a background cron.
   */
  async applyLazyOfflineForPractitioner(practitionerId: string, now = new Date()) {
    const hbCutoff = new Date(now.getTime() - HEARTBEAT_TIMEOUT_MS);
    const busyCutoff = new Date(now.getTime() - BUSY_TIMEOUT_MS);

    await this.prisma.withContext({ systemContext: true }, async (tx) => {
      await tx.practitioner.updateMany({
        where: {
          id: practitionerId,
          availabilityStatus: 'online',
          OR: [
            { lastHeartbeatAt: { lt: hbCutoff } },
            { lastHeartbeatAt: null, availabilityChangedAt: { lt: hbCutoff } },
          ],
        },
        data: {
          availabilityStatus: 'offline',
          offlineReason: 'heartbeat_timeout',
          availabilityChangedAt: now,
        },
      });

      const prac = await tx.practitioner.findUnique({
        where: { id: practitionerId },
        select: { availabilityStatus: true },
      });
      if (prac?.availabilityStatus === 'busy') {
        const latestInstant = await tx.consultationRequest.findFirst({
          where: {
            practitionerId,
            status: 'accepted',
            appointmentId: { not: null },
          },
          orderBy: { respondedAt: 'desc' },
          include: {
            appointment: { select: { id: true, status: true, endTime: true } },
          },
        });
        const appt = latestInstant?.appointment;
        if (
          appt &&
          ACTIVE_APPOINTMENT_STATUSES.includes(appt.status) &&
          appt.endTime.getTime() < busyCutoff.getTime()
        ) {
          await tx.practitioner.updateMany({
            where: { id: practitionerId, availabilityStatus: 'busy' },
            data: {
              availabilityStatus: 'offline',
              offlineReason: 'busy_timeout',
              availabilityChangedAt: now,
            },
          });
        }
      }
    });
  }

  async applyLazyOfflineSweep(now = new Date()) {
    const hbCutoff = new Date(now.getTime() - HEARTBEAT_TIMEOUT_MS);
    const busyCutoff = new Date(now.getTime() - BUSY_TIMEOUT_MS);

    await this.prisma.withContext({ systemContext: true }, async (tx) => {
      await tx.practitioner.updateMany({
        where: {
          availabilityStatus: 'online',
          OR: [
            { lastHeartbeatAt: { lt: hbCutoff } },
            { lastHeartbeatAt: null, availabilityChangedAt: { lt: hbCutoff } },
          ],
        },
        data: {
          availabilityStatus: 'offline',
          offlineReason: 'heartbeat_timeout',
          availabilityChangedAt: now,
        },
      });

      const staleBusy = await tx.practitioner.findMany({
        where: { availabilityStatus: 'busy' },
        select: { id: true },
      });
      for (const p of staleBusy) {
        const latestInstant = await tx.consultationRequest.findFirst({
          where: { practitionerId: p.id, status: 'accepted', appointmentId: { not: null } },
          orderBy: { respondedAt: 'desc' },
          include: { appointment: { select: { status: true, endTime: true } } },
        });
        if (
          latestInstant?.appointment &&
          ACTIVE_APPOINTMENT_STATUSES.includes(latestInstant.appointment.status) &&
          latestInstant.appointment.endTime.getTime() < busyCutoff.getTime()
        ) {
          await tx.practitioner.updateMany({
            where: { id: p.id, availabilityStatus: 'busy' },
            data: {
              availabilityStatus: 'offline',
              offlineReason: 'busy_timeout',
              availabilityChangedAt: now,
            },
          });
        }
      }
    });
  }

  async expireStaleRequests(now = new Date()) {
    await this.prisma.withContext({ systemContext: true }, async (tx) => {
      await tx.consultationRequest.updateMany({
        where: { status: 'requested', expiresAt: { lte: now } },
        data: { status: 'expired' },
      });
      await tx.appointmentRequest.updateMany({
        where: { status: { in: ['pending_doctor', 'proposed_by_doctor'] }, expiresAt: { lte: now } },
        data: { status: 'expired' },
      });
    });
  }

  async getMyAvailability(user: AuthenticatedUser) {
    const practitioner = await this.requireApprovedPractitioner(user);
    await this.applyLazyOfflineForPractitioner(practitioner.id);
    const updated = await this.prisma.practitioner.findUniqueOrThrow({
      where: { id: practitioner.id },
      select: {
        id: true,
        availabilityStatus: true,
        lastHeartbeatAt: true,
        availabilityChangedAt: true,
        offlineReason: true,
      },
    });
    const instantEnabled = this.featureFlagsService
      ? await this.featureFlagsService.isFeatureEnabled('instant_consultation')
      : true;
    return {
      status: updated.availabilityStatus,
      lastHeartbeatAt: updated.lastHeartbeatAt,
      availabilityChangedAt: updated.availabilityChangedAt,
      offlineReason: updated.offlineReason,
      instantConsultationEnabled: instantEnabled,
    };
  }

  async updateMyAvailability(user: AuthenticatedUser, dto: UpdateAvailabilityDto, ipAddress?: string) {
    const practitioner = await this.requireApprovedPractitioner(user);
    if (dto.status === 'online' && this.featureFlagsService) {
      const enabled = await this.featureFlagsService.isFeatureEnabled('instant_consultation');
      if (!enabled) {
        throw new ForbiddenException({
          errorCode: 'FEATURE_DISABLED',
          message: 'Instant consultation is currently disabled',
        });
      }
    }
    const now = new Date();
    const updated = await this.prisma.withContext(
      { userId: user.id, practitionerId: practitioner.id },
      (tx) =>
        tx.practitioner.update({
          where: { id: practitioner.id },
          data: {
            availabilityStatus: dto.status,
            availabilityChangedAt: now,
            lastHeartbeatAt: dto.status === 'online' ? now : practitioner.lastHeartbeatAt,
            offlineReason: dto.status === 'offline' ? 'manual' : null,
          },
          select: {
            id: true,
            availabilityStatus: true,
            lastHeartbeatAt: true,
            availabilityChangedAt: true,
            offlineReason: true,
          },
        }),
    );

    void this.auditService?.log({
      actorUserId: user.id,
      actionCode: 'PRACTITIONER_AVAILABILITY_CHANGED',
      resourceType: 'Practitioner',
      resourceId: practitioner.id,
      ipAddress,
      metadata: { status: dto.status },
    });

    return {
      status: updated.availabilityStatus,
      lastHeartbeatAt: updated.lastHeartbeatAt,
      availabilityChangedAt: updated.availabilityChangedAt,
      offlineReason: updated.offlineReason,
    };
  }

  async heartbeat(user: AuthenticatedUser) {
    const practitioner = await this.requireApprovedPractitioner(user);
    await this.applyLazyOfflineForPractitioner(practitioner.id);
    const now = new Date();
    const current = await this.prisma.practitioner.findUniqueOrThrow({
      where: { id: practitioner.id },
      select: {
        availabilityStatus: true,
        lastHeartbeatAt: true,
        availabilityChangedAt: true,
        offlineReason: true,
      },
    });
    if (current.availabilityStatus === 'online' || current.availabilityStatus === 'busy') {
      const updated = await this.prisma.withContext(
        { userId: user.id, practitionerId: practitioner.id },
        (tx) =>
          tx.practitioner.update({
            where: { id: practitioner.id },
            data: { lastHeartbeatAt: now },
            select: {
              availabilityStatus: true,
              lastHeartbeatAt: true,
              availabilityChangedAt: true,
              offlineReason: true,
            },
          }),
      );
      return {
        status: updated.availabilityStatus,
        lastHeartbeatAt: updated.lastHeartbeatAt,
        availabilityChangedAt: updated.availabilityChangedAt,
        offlineReason: updated.offlineReason,
      };
    }
    return {
      status: current.availabilityStatus,
      lastHeartbeatAt: current.lastHeartbeatAt,
      availabilityChangedAt: current.availabilityChangedAt,
      offlineReason: current.offlineReason,
    };
  }

  async listAvailableNow(query: QueryAvailablePractitionersDto) {
    const now = new Date();
    await this.applyLazyOfflineSweep(now);
    const feeSchedule =
      (await this.appointmentsRepository.getFeeSchedule?.()) ?? DEFAULT_FEE_SCHEDULE;

    const search = query.q?.trim().toLowerCase();
    const practitioners = await this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.practitioner.findMany({
        where: {
          availabilityStatus: 'online',
          verificationStatus: ApprovalStatus.approved,
          user: { status: UserStatus.active },
          ...(query.category ? { categoryReferenceCode: query.category } : {}),
        },
        include: {
          categoryReference: { select: { code: true, display: true } },
          specializations: { include: { specialization: { select: { code: true, display: true } } } },
          roles: {
            where: { isActive: true, organization: { status: OrganizationStatus.verified } },
            include: {
              organization: { select: { id: true, name: true, city: true } },
              ratings: { select: { score: true } },
            },
            orderBy: { createdAt: 'asc' },
          },
        },
        orderBy: { availabilityChangedAt: 'desc' },
      }),
    );

    const windowEnd = new Date(now.getTime() + SLOT_DURATION_MS);
    const items: Record<string, unknown>[] = [];

    for (const prac of practitioners) {
      const role = prac.roles.find((r) => {
        if (!query.serviceMode) return true;
        return r.serviceMode === 'both' || r.serviceMode === query.serviceMode;
      });
      if (!role) continue;

      if (search) {
        const fullName = `${prac.givenName} ${prac.familyName}`.toLowerCase();
        const catDisplay = (prac.categoryReference?.display ?? prac.category).toLowerCase();
        if (!fullName.includes(search) && !catDisplay.includes(search)) continue;
      }

      const conflict = await this.prisma.withContext({ systemContext: true }, (tx) =>
        tx.appointment.findFirst({
          where: {
            practitionerRole: { practitionerId: prac.id },
            status: { in: ACTIVE_APPOINTMENT_STATUSES },
            startTime: { lt: windowEnd },
            endTime: { gt: now },
          },
          select: { id: true },
        }),
      );
      if (conflict) continue;

      const fee = this.appointmentsService.computeSlotFee(role, now, feeSchedule);
      const allRatings = prac.roles.flatMap((r) => r.ratings.map((x) => x.score));
      const ratingAverage =
        allRatings.length > 0
          ? Number((allRatings.reduce((a, b) => a + b, 0) / allRatings.length).toFixed(1))
          : null;

      items.push({
        practitionerId: prac.id,
        practitionerRoleId: role.id,
        givenName: prac.givenName,
        familyName: prac.familyName,
        category: prac.categoryReference?.display ?? prac.category,
        categoryCode: prac.categoryReference?.code ?? prac.category,
        specializations: prac.specializations.map((s) => s.specialization.display),
        languages: role.languages,
        serviceMode: role.serviceMode,
        organizationName: role.organization.name,
        currentFee: fee.feeAmount,
        feeBand: fee.feeBand,
        feeCurrency: fee.feeCurrency,
        dayFee: role.feeAmount !== null ? Number(role.feeAmount) : null,
        nightFee: role.feeNightAmount !== null ? Number(role.feeNightAmount) : null,
        availabilityStatus: 'online',
        ratingAverage,
        ratingCount: allRatings.length,
      });
    }

    const page = Math.max(1, (query as { page?: number }).page ?? 1);
    const rawLimit = (query as { limit?: number }).limit ?? DEFAULT_PAGE_LIMIT;
    const limit = Math.min(MAX_PAGE_LIMIT, Math.max(1, rawLimit));
    const total = items.length;
    const skip = (page - 1) * limit;
    const paged = items.slice(skip, skip + limit);
    return {
      data: paged,
      items: paged,
      total,
      meta: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  // ============================================================================
  // G4: Instant Consultation Requests
  // ============================================================================

  async createConsultationRequest(
    user: AuthenticatedUser,
    dto: CreateConsultationRequestDto,
    ipAddress?: string,
  ) {
    const patient = await this.requirePatient(user);
    const now = new Date();
    await this.expireStaleRequests(now);
    await this.applyLazyOfflineForPractitioner(dto.practitionerId, now);

    const openExisting = await this.prisma.withContext(
      { userId: user.id, patientId: patient.id },
      (tx) =>
        tx.consultationRequest.findFirst({
          where: {
            patientId: patient.id,
            status: 'requested',
            expiresAt: { gt: now },
          },
          select: { id: true },
        }),
    );
    if (openExisting) {
      throw new ConflictException({
        errorCode: 'INSTANT_REQUEST_ALREADY_OPEN',
        message: 'You already have an active instant consultation request.',
      });
    }

    const practitioner = await this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.practitioner.findFirst({
        where: {
          id: dto.practitionerId,
          verificationStatus: ApprovalStatus.approved,
          user: { status: UserStatus.active },
        },
        include: {
          roles: {
            where: { isActive: true, organization: { status: OrganizationStatus.verified } },
            orderBy: { createdAt: 'asc' },
          },
        },
      }),
    );

    if (!practitioner || practitioner.availabilityStatus !== 'online') {
      throw new ConflictException({
        errorCode: 'PRACTITIONER_NOT_ONLINE',
        message: 'This doctor is currently offline or busy.',
      });
    }

    const appointmentType = dto.appointmentType ?? AppointmentType.online;
    const role = practitioner.roles.find(
      (r) => r.serviceMode === 'both' || r.serviceMode === appointmentType,
    );
    if (!role) {
      throw new BadRequestException({
        errorCode: 'BAD_REQUEST',
        message: 'Doctor does not offer the selected consultation type.',
      });
    }

    const feeSchedule =
      (await this.appointmentsRepository.getFeeSchedule?.()) ?? DEFAULT_FEE_SCHEDULE;
    const fee = this.appointmentsService.computeSlotFee(role, now, feeSchedule);
    const expiresAt = new Date(now.getTime() + INSTANT_REQUEST_TTL_MS);

    const created = await this.prisma.withContext(
      { userId: user.id, patientId: patient.id },
      (tx) =>
        tx.consultationRequest.create({
          data: {
            patientId: patient.id,
            practitionerId: practitioner.id,
            practitionerRoleId: role.id,
            appointmentType,
            reason: dto.reason?.trim() || null,
            feeAmount: new Prisma.Decimal(fee.feeAmount ?? 0),
            feeCurrency: fee.feeCurrency,
            feeBand: fee.feeBand,
            status: 'requested',
            expiresAt,
          },
        }),
    );

    void this.auditService?.log({
      actorUserId: user.id,
      patientId: patient.id,
      actionCode: 'CONSULTATION_REQUEST_CREATED',
      resourceType: 'ConsultationRequest',
      resourceId: created.id,
      ipAddress,
      metadata: { practitionerId: practitioner.id, appointmentType },
    });

    return {
      ...created,
      feeAmount: Number(created.feeAmount),
    };
  }

  async listPatientConsultationRequests(
    user: AuthenticatedUser,
    query?: { cursor?: string; limit?: number },
  ) {
    const patient = await this.requirePatient(user);
    await this.expireStaleRequests();
    const limit = Math.min(MAX_PAGE_LIMIT, Math.max(1, query?.limit ?? DEFAULT_PAGE_LIMIT));
    const cursorWhere = buildCursorWhere(query?.cursor, 'createdAt');
    const items = await this.prisma.withContext(
      { userId: user.id, patientId: patient.id },
      (tx) =>
        tx.consultationRequest.findMany({
          where: cursorWhere
            ? { AND: [{ patientId: patient.id }, cursorWhere] }
            : { patientId: patient.id },
          include: {
            practitioner: { select: { id: true, givenName: true, familyName: true, category: true } },
            appointment: { select: { id: true, status: true, startTime: true, jitsiLink: true } },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: limit + 1,
        }),
    );
    const paged = buildCursorPage(
      items.map((item) => ({ ...item, feeAmount: Number(item.feeAmount) })),
      limit,
      (row) => row.createdAt,
    );
    return { ...paged, items: paged.data };
  }

  async cancelPatientConsultationRequest(user: AuthenticatedUser, id: string) {
    const patient = await this.requirePatient(user);
    await this.expireStaleRequests();
    const updated = await this.prisma.withContext(
      { userId: user.id, patientId: patient.id },
      async (tx) => {
        const existing = await tx.consultationRequest.findUnique({ where: { id } });
        if (!existing || existing.patientId !== patient.id) {
          throw new NotFoundException({ errorCode: 'NOT_FOUND', message: 'Request not found' });
        }
        if (existing.status !== 'requested') {
          throw new ConflictException({
            errorCode: 'REQUEST_NOT_ACTIONABLE',
            message: 'This request can no longer be cancelled.',
          });
        }
        return tx.consultationRequest.update({
          where: { id },
          data: { status: 'cancelled', respondedAt: new Date() },
        });
      },
    );
    return { ...updated, feeAmount: Number(updated.feeAmount) };
  }

  async listDoctorConsultationRequests(
    user: AuthenticatedUser,
    query?: { cursor?: string; limit?: number },
  ) {
    const practitioner = await this.requireApprovedPractitioner(user);
    await this.expireStaleRequests();
    const limit = Math.min(MAX_PAGE_LIMIT, Math.max(1, query?.limit ?? DEFAULT_PAGE_LIMIT));
    const cursorWhere = buildCursorWhere(query?.cursor, 'createdAt');
    const items = await this.prisma.withContext(
      { userId: user.id, practitionerId: practitioner.id },
      (tx) =>
        tx.consultationRequest.findMany({
          where: cursorWhere
            ? { AND: [{ practitionerId: practitioner.id }, cursorWhere] }
            : { practitionerId: practitioner.id },
          include: {
            patient: { select: { id: true, givenName: true, familyName: true } },
            appointment: { select: { id: true, status: true, startTime: true, jitsiLink: true } },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: limit + 1,
        }),
    );
    const paged = buildCursorPage(
      items.map((item) => ({ ...item, feeAmount: Number(item.feeAmount) })),
      limit,
      (row) => row.createdAt,
    );
    return { ...paged, items: paged.data };
  }

  async acceptDoctorConsultationRequest(
    user: AuthenticatedUser,
    id: string,
    ipAddress?: string,
  ) {
    const practitioner = await this.requireApprovedPractitioner(user);
    const now = new Date();
    const endTime = new Date(now.getTime() + SLOT_DURATION_MS);

    return this.prisma.withContext({ systemContext: true }, async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${practitioner.id}::text, 442105))`;

      await tx.consultationRequest.updateMany({
        where: { practitionerId: practitioner.id, status: 'requested', expiresAt: { lte: now } },
        data: { status: 'expired' },
      });

      const reqRow = await tx.consultationRequest.findUnique({
        where: { id },
        include: { practitionerRole: true },
      });
      if (!reqRow || reqRow.practitionerId !== practitioner.id) {
        throw new NotFoundException({ errorCode: 'NOT_FOUND', message: 'Request not found' });
      }
      if (reqRow.status === 'expired' || reqRow.expiresAt.getTime() <= now.getTime()) {
        throw new ConflictException({
          errorCode: 'REQUEST_EXPIRED',
          message: 'This request has expired.',
        });
      }
      if (reqRow.status !== 'requested') {
        throw new ConflictException({
          errorCode: 'REQUEST_NOT_ACTIONABLE',
          message: 'This request can no longer be accepted.',
        });
      }

      const overlap = await tx.appointment.findFirst({
        where: {
          practitionerRole: { practitionerId: practitioner.id },
          status: { in: ACTIVE_APPOINTMENT_STATUSES },
          startTime: { lt: endTime },
          endTime: { gt: now },
        },
        select: { id: true },
      });
      if (overlap) {
        throw new ConflictException({
          errorCode: 'TIME_REQUEST_CONFLICT',
          message: 'You already have an active appointment overlapping right now.',
        });
      }

      const jitsiLink =
        reqRow.appointmentType === AppointmentType.online ? this.buildJitsiLink() : null;

      const appointment = await tx.appointment.create({
        data: {
          organizationId: reqRow.practitionerRole.organizationId,
          patientId: reqRow.patientId,
          practitionerRoleId: reqRow.practitionerRoleId,
          status: AppointmentStatus.booked,
          appointmentType: reqRow.appointmentType,
          reason: reqRow.reason ?? 'Instant consultation',
          startTime: now,
          endTime,
          jitsiLink,
          feeAmount: reqRow.feeAmount,
          feeCurrency: reqRow.feeCurrency,
          feeBand: reqRow.feeBand,
          paymentStatus: PaymentStatus.pending,
          sourceSystem: 'healthdastaan-instant',
        },
      });

      const accepted = await tx.consultationRequest.update({
        where: { id: reqRow.id },
        data: {
          status: 'accepted',
          respondedAt: now,
          appointmentId: appointment.id,
        },
      });

      await tx.consultationRequest.updateMany({
        where: {
          practitionerId: practitioner.id,
          status: 'requested',
          id: { not: reqRow.id },
        },
        data: {
          status: 'declined',
          declineReason: 'Doctor is now busy',
          respondedAt: now,
        },
      });

      await tx.practitioner.update({
        where: { id: practitioner.id },
        data: {
          availabilityStatus: 'busy',
          availabilityChangedAt: now,
          offlineReason: null,
        },
      });

      void this.auditService?.log({
        actorUserId: user.id,
        patientId: reqRow.patientId,
        organizationId: reqRow.practitionerRole.organizationId,
        actionCode: 'CONSULTATION_REQUEST_ACCEPTED',
        resourceType: 'ConsultationRequest',
        resourceId: reqRow.id,
        ipAddress,
        metadata: { appointmentId: appointment.id },
      });

      return {
        request: { ...accepted, feeAmount: Number(accepted.feeAmount) },
        appointment: { ...appointment, feeAmount: Number(appointment.feeAmount) },
      };
    });
  }

  async declineDoctorConsultationRequest(
    user: AuthenticatedUser,
    id: string,
    dto: DeclineRequestDto,
  ) {
    const practitioner = await this.requireApprovedPractitioner(user);
    await this.expireStaleRequests();
    const updated = await this.prisma.withContext(
      { userId: user.id, practitionerId: practitioner.id },
      async (tx) => {
        const existing = await tx.consultationRequest.findUnique({ where: { id } });
        if (!existing || existing.practitionerId !== practitioner.id) {
          throw new NotFoundException({ errorCode: 'NOT_FOUND', message: 'Request not found' });
        }
        if (existing.status !== 'requested') {
          throw new ConflictException({
            errorCode: 'REQUEST_NOT_ACTIONABLE',
            message: 'This request can no longer be declined.',
          });
        }
        return tx.consultationRequest.update({
          where: { id },
          data: {
            status: 'declined',
            declineReason: dto.reason?.trim() || null,
            respondedAt: new Date(),
          },
        });
      },
    );
    return { ...updated, feeAmount: Number(updated.feeAmount) };
  }

  // ============================================================================
  // G6: Slotless Appointment Time Requests
  // ============================================================================

  private async ensureNoTimeConflict(
    tx: Prisma.TransactionClient,
    practitionerId: string,
    startTime: Date,
    endTime: Date,
  ) {
    const apptOverlap = await tx.appointment.findFirst({
      where: {
        practitionerRole: { practitionerId },
        status: { in: ACTIVE_APPOINTMENT_STATUSES },
        startTime: { lt: endTime },
        endTime: { gt: startTime },
      },
      select: { id: true },
    });
    if (apptOverlap) {
      throw new ConflictException({
        errorCode: 'TIME_REQUEST_CONFLICT',
        message: 'This time conflicts with an existing appointment.',
      });
    }

    const slotOverlap = await tx.availabilitySlot.findFirst({
      where: {
        practitionerRole: { practitionerId },
        isBooked: true,
        startTime: { lt: endTime },
        endTime: { gt: startTime },
      },
      select: { id: true },
    });
    if (slotOverlap) {
      throw new ConflictException({
        errorCode: 'TIME_REQUEST_CONFLICT',
        message: 'This time conflicts with a booked slot.',
      });
    }
  }

  private computeTimeRequestExpiry(now: Date, startTime: Date): Date {
    const maxBy24h = now.getTime() + TIME_REQUEST_MAX_TTL_MS;
    const maxByStart = startTime.getTime() - TIME_REQUEST_BEFORE_START_MS;
    return new Date(Math.min(maxBy24h, maxByStart));
  }

  async createAppointmentRequest(
    user: AuthenticatedUser,
    dto: CreateAppointmentRequestDto,
    ipAddress?: string,
  ) {
    const patient = await this.requirePatient(user);
    const now = new Date();
    const requestedStart = new Date(dto.requestedStartTime);
    if (
      Number.isNaN(requestedStart.getTime()) ||
      requestedStart.getTime() < now.getTime() + MIN_TIME_REQUEST_LEAD_MS
    ) {
      throw new BadRequestException({
        errorCode: 'TIME_REQUEST_TOO_SOON',
        message: 'Requested time must be at least 2 hours in the future.',
      });
    }
    const requestedEnd = new Date(requestedStart.getTime() + SLOT_DURATION_MS);

    const practitioner = await this.prisma.withContext({ systemContext: true }, (tx) =>
      tx.practitioner.findFirst({
        where: {
          id: dto.practitionerId,
          verificationStatus: ApprovalStatus.approved,
          user: { status: UserStatus.active },
        },
        include: {
          roles: {
            where: { isActive: true, organization: { status: OrganizationStatus.verified } },
            orderBy: { createdAt: 'asc' },
          },
        },
      }),
    );
    if (!practitioner) {
      throw new NotFoundException({ errorCode: 'NOT_FOUND', message: 'Practitioner not found' });
    }

    const appointmentType = dto.appointmentType ?? AppointmentType.online;
    const role = practitioner.roles.find(
      (r) => r.serviceMode === 'both' || r.serviceMode === appointmentType,
    );
    if (!role) {
      throw new BadRequestException({
        errorCode: 'BAD_REQUEST',
        message: 'Doctor does not offer the selected consultation type.',
      });
    }

    await this.prisma.withContext({ systemContext: true }, (tx) =>
      this.ensureNoTimeConflict(tx, practitioner.id, requestedStart, requestedEnd),
    );

    const feeSchedule =
      (await this.appointmentsRepository.getFeeSchedule?.()) ?? DEFAULT_FEE_SCHEDULE;
    const fee = this.appointmentsService.computeSlotFee(role, requestedStart, feeSchedule);
    const expiresAt = this.computeTimeRequestExpiry(now, requestedStart);

    const created = await this.prisma.withContext(
      { userId: user.id, patientId: patient.id },
      (tx) =>
        tx.appointmentRequest.create({
          data: {
            patientId: patient.id,
            practitionerId: practitioner.id,
            practitionerRoleId: role.id,
            appointmentType,
            requestedStartTime: requestedStart,
            requestedEndTime: requestedEnd,
            reason: dto.reason?.trim() || null,
            feeAmount: new Prisma.Decimal(fee.feeAmount ?? 0),
            feeCurrency: fee.feeCurrency,
            feeBand: fee.feeBand,
            status: 'pending_doctor',
            expiresAt,
          },
        }),
    );

    void this.auditService?.log({
      actorUserId: user.id,
      patientId: patient.id,
      actionCode: 'APPOINTMENT_REQUEST_CREATED',
      resourceType: 'AppointmentRequest',
      resourceId: created.id,
      ipAddress,
      metadata: { practitionerId: practitioner.id, requestedStartTime: requestedStart.toISOString() },
    });

    return { ...created, feeAmount: Number(created.feeAmount) };
  }

  async listPatientAppointmentRequests(
    user: AuthenticatedUser,
    query?: { cursor?: string; limit?: number },
  ) {
    const patient = await this.requirePatient(user);
    await this.expireStaleRequests();
    const limit = Math.min(MAX_PAGE_LIMIT, Math.max(1, query?.limit ?? DEFAULT_PAGE_LIMIT));
    const cursorWhere = buildCursorWhere(query?.cursor, 'createdAt');
    const items = await this.prisma.withContext(
      { userId: user.id, patientId: patient.id },
      (tx) =>
        tx.appointmentRequest.findMany({
          where: cursorWhere
            ? { AND: [{ patientId: patient.id }, cursorWhere] }
            : { patientId: patient.id },
          include: {
            practitioner: { select: { id: true, givenName: true, familyName: true, category: true } },
            appointment: { select: { id: true, status: true, startTime: true, jitsiLink: true } },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: limit + 1,
        }),
    );
    const paged = buildCursorPage(
      items.map((item) => ({ ...item, feeAmount: Number(item.feeAmount) })),
      limit,
      (row) => row.createdAt,
    );
    return { ...paged, items: paged.data };
  }

  async listDoctorAppointmentRequests(
    user: AuthenticatedUser,
    query?: { cursor?: string; limit?: number },
  ) {
    const practitioner = await this.requireApprovedPractitioner(user);
    await this.expireStaleRequests();
    const limit = Math.min(MAX_PAGE_LIMIT, Math.max(1, query?.limit ?? DEFAULT_PAGE_LIMIT));
    const cursorWhere = buildCursorWhere(query?.cursor, 'createdAt');
    const items = await this.prisma.withContext(
      { userId: user.id, practitionerId: practitioner.id },
      (tx) =>
        tx.appointmentRequest.findMany({
          where: cursorWhere
            ? { AND: [{ practitionerId: practitioner.id }, cursorWhere] }
            : { practitionerId: practitioner.id },
          include: {
            patient: { select: { id: true, givenName: true, familyName: true } },
            appointment: { select: { id: true, status: true, startTime: true, jitsiLink: true } },
          },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          take: limit + 1,
        }),
    );
    const paged = buildCursorPage(
      items.map((item) => ({ ...item, feeAmount: Number(item.feeAmount) })),
      limit,
      (row) => row.createdAt,
    );
    return { ...paged, items: paged.data };
  }

  async confirmDoctorAppointmentRequest(
    user: AuthenticatedUser,
    id: string,
    ipAddress?: string,
  ) {
    const practitioner = await this.requireApprovedPractitioner(user);
    const now = new Date();

    return this.prisma.withContext({ systemContext: true }, async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${practitioner.id}::text, 442106))`;
      await tx.appointmentRequest.updateMany({
        where: {
          practitionerId: practitioner.id,
          status: { in: ['pending_doctor', 'proposed_by_doctor'] },
          expiresAt: { lte: now },
        },
        data: { status: 'expired' },
      });

      const reqRow = await tx.appointmentRequest.findUnique({
        where: { id },
        include: { practitionerRole: true },
      });
      if (!reqRow || reqRow.practitionerId !== practitioner.id) {
        throw new NotFoundException({ errorCode: 'NOT_FOUND', message: 'Request not found' });
      }
      if (reqRow.status === 'expired' || reqRow.expiresAt.getTime() <= now.getTime()) {
        throw new ConflictException({
          errorCode: 'REQUEST_EXPIRED',
          message: 'This request has expired.',
        });
      }
      if (reqRow.status !== 'pending_doctor') {
        throw new ConflictException({
          errorCode: 'REQUEST_NOT_ACTIONABLE',
          message: 'This request is not awaiting doctor confirmation.',
        });
      }

      await this.ensureNoTimeConflict(
        tx,
        practitioner.id,
        reqRow.requestedStartTime,
        reqRow.requestedEndTime,
      );

      const jitsiLink =
        reqRow.appointmentType === AppointmentType.online ? this.buildJitsiLink() : null;

      const appointment = await tx.appointment.create({
        data: {
          organizationId: reqRow.practitionerRole.organizationId,
          patientId: reqRow.patientId,
          practitionerRoleId: reqRow.practitionerRoleId,
          status: AppointmentStatus.booked,
          appointmentType: reqRow.appointmentType,
          reason: reqRow.reason ?? 'Requested appointment',
          startTime: reqRow.requestedStartTime,
          endTime: reqRow.requestedEndTime,
          jitsiLink,
          feeAmount: reqRow.feeAmount,
          feeCurrency: reqRow.feeCurrency,
          feeBand: reqRow.feeBand,
          paymentStatus: PaymentStatus.pending,
          sourceSystem: 'healthdastaan-time-request',
        },
      });

      const confirmed = await tx.appointmentRequest.update({
        where: { id: reqRow.id },
        data: {
          status: 'confirmed',
          respondedAt: now,
          appointmentId: appointment.id,
        },
      });

      void this.auditService?.log({
        actorUserId: user.id,
        patientId: reqRow.patientId,
        organizationId: reqRow.practitionerRole.organizationId,
        actionCode: 'APPOINTMENT_REQUEST_CONFIRMED',
        resourceType: 'AppointmentRequest',
        resourceId: reqRow.id,
        ipAddress,
        metadata: { appointmentId: appointment.id },
      });

      return {
        request: { ...confirmed, feeAmount: Number(confirmed.feeAmount) },
        appointment: { ...appointment, feeAmount: Number(appointment.feeAmount) },
      };
    });
  }

  async proposeDoctorAppointmentTime(
    user: AuthenticatedUser,
    id: string,
    dto: ProposeAppointmentTimeDto,
  ) {
    const practitioner = await this.requireApprovedPractitioner(user);
    const now = new Date();
    const proposedStart = new Date(dto.proposedStartTime);
    if (
      Number.isNaN(proposedStart.getTime()) ||
      proposedStart.getTime() < now.getTime() + MIN_TIME_REQUEST_LEAD_MS
    ) {
      throw new BadRequestException({
        errorCode: 'TIME_REQUEST_TOO_SOON',
        message: 'Proposed time must be at least 2 hours in the future.',
      });
    }
    const proposedEnd = new Date(proposedStart.getTime() + SLOT_DURATION_MS);
    const feeSchedule =
      (await this.appointmentsRepository.getFeeSchedule?.()) ?? DEFAULT_FEE_SCHEDULE;

    return this.prisma.withContext({ systemContext: true }, async (tx) => {
      const existing = await tx.appointmentRequest.findUnique({
        where: { id },
        include: { practitionerRole: true },
      });
      if (!existing || existing.practitionerId !== practitioner.id) {
        throw new NotFoundException({ errorCode: 'NOT_FOUND', message: 'Request not found' });
      }
      if (existing.status !== 'pending_doctor' || existing.expiresAt.getTime() <= now.getTime()) {
        throw new ConflictException({
          errorCode: 'REQUEST_NOT_ACTIONABLE',
          message: 'This request can no longer be updated.',
        });
      }

      await this.ensureNoTimeConflict(tx, practitioner.id, proposedStart, proposedEnd);
      const fee = this.appointmentsService.computeSlotFee(
        existing.practitionerRole,
        proposedStart,
        feeSchedule,
      );
      const expiresAt = this.computeTimeRequestExpiry(now, proposedStart);

      const updated = await tx.appointmentRequest.update({
        where: { id },
        data: {
          proposedStartTime: proposedStart,
          proposedEndTime: proposedEnd,
          declineReason: dto.reason?.trim() || null,
          feeAmount: new Prisma.Decimal(fee.feeAmount ?? 0),
          feeCurrency: fee.feeCurrency,
          feeBand: fee.feeBand,
          status: 'proposed_by_doctor',
          expiresAt,
          respondedAt: now,
        },
      });
      return { ...updated, feeAmount: Number(updated.feeAmount) };
    });
  }

  async declineDoctorAppointmentRequest(
    user: AuthenticatedUser,
    id: string,
    dto: DeclineRequestDto,
  ) {
    const practitioner = await this.requireApprovedPractitioner(user);
    await this.expireStaleRequests();
    const updated = await this.prisma.withContext(
      { userId: user.id, practitionerId: practitioner.id },
      async (tx) => {
        const existing = await tx.appointmentRequest.findUnique({ where: { id } });
        if (!existing || existing.practitionerId !== practitioner.id) {
          throw new NotFoundException({ errorCode: 'NOT_FOUND', message: 'Request not found' });
        }
        if (existing.status !== 'pending_doctor') {
          throw new ConflictException({
            errorCode: 'REQUEST_NOT_ACTIONABLE',
            message: 'This request can no longer be declined.',
          });
        }
        return tx.appointmentRequest.update({
          where: { id },
          data: {
            status: 'declined',
            declineReason: dto.reason?.trim() || null,
            respondedAt: new Date(),
          },
        });
      },
    );
    return { ...updated, feeAmount: Number(updated.feeAmount) };
  }

  async acceptProposedAppointmentTime(
    user: AuthenticatedUser,
    id: string,
    ipAddress?: string,
  ) {
    const patient = await this.requirePatient(user);
    const now = new Date();

    return this.prisma.withContext({ systemContext: true }, async (tx) => {
      const reqRow = await tx.appointmentRequest.findUnique({
        where: { id },
        include: { practitionerRole: true },
      });
      if (!reqRow || reqRow.patientId !== patient.id) {
        throw new NotFoundException({ errorCode: 'NOT_FOUND', message: 'Request not found' });
      }
      if (reqRow.status !== 'proposed_by_doctor' || !reqRow.proposedStartTime || !reqRow.proposedEndTime) {
        throw new ConflictException({
          errorCode: 'REQUEST_NOT_ACTIONABLE',
          message: 'No proposed time is awaiting your confirmation.',
        });
      }
      if (reqRow.expiresAt.getTime() <= now.getTime()) {
        await tx.appointmentRequest.update({ where: { id }, data: { status: 'expired' } });
        throw new ConflictException({
          errorCode: 'REQUEST_EXPIRED',
          message: 'This proposal has expired.',
        });
      }

      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${reqRow.practitionerId}::text, 442106))`;
      await this.ensureNoTimeConflict(
        tx,
        reqRow.practitionerId,
        reqRow.proposedStartTime,
        reqRow.proposedEndTime,
      );

      const jitsiLink =
        reqRow.appointmentType === AppointmentType.online ? this.buildJitsiLink() : null;

      const appointment = await tx.appointment.create({
        data: {
          organizationId: reqRow.practitionerRole.organizationId,
          patientId: reqRow.patientId,
          practitionerRoleId: reqRow.practitionerRoleId,
          status: AppointmentStatus.booked,
          appointmentType: reqRow.appointmentType,
          reason: reqRow.reason ?? 'Requested appointment',
          startTime: reqRow.proposedStartTime,
          endTime: reqRow.proposedEndTime,
          jitsiLink,
          feeAmount: reqRow.feeAmount,
          feeCurrency: reqRow.feeCurrency,
          feeBand: reqRow.feeBand,
          paymentStatus: PaymentStatus.pending,
          sourceSystem: 'healthdastaan-time-request',
        },
      });

      const confirmed = await tx.appointmentRequest.update({
        where: { id: reqRow.id },
        data: {
          status: 'confirmed',
          respondedAt: now,
          appointmentId: appointment.id,
        },
      });

      void this.auditService?.log({
        actorUserId: user.id,
        patientId: patient.id,
        organizationId: reqRow.practitionerRole.organizationId,
        actionCode: 'APPOINTMENT_REQUEST_PROPOSAL_ACCEPTED',
        resourceType: 'AppointmentRequest',
        resourceId: reqRow.id,
        ipAddress,
        metadata: { appointmentId: appointment.id },
      });

      return {
        request: { ...confirmed, feeAmount: Number(confirmed.feeAmount) },
        appointment: { ...appointment, feeAmount: Number(appointment.feeAmount) },
      };
    });
  }

  async declineProposedAppointmentTime(user: AuthenticatedUser, id: string) {
    const patient = await this.requirePatient(user);
    const updated = await this.prisma.withContext(
      { userId: user.id, patientId: patient.id },
      async (tx) => {
        const existing = await tx.appointmentRequest.findUnique({ where: { id } });
        if (!existing || existing.patientId !== patient.id) {
          throw new NotFoundException({ errorCode: 'NOT_FOUND', message: 'Request not found' });
        }
        if (existing.status !== 'proposed_by_doctor') {
          throw new ConflictException({
            errorCode: 'REQUEST_NOT_ACTIONABLE',
            message: 'No proposed time to decline.',
          });
        }
        return tx.appointmentRequest.update({
          where: { id },
          data: { status: 'declined', respondedAt: new Date() },
        });
      },
    );
    return { ...updated, feeAmount: Number(updated.feeAmount) };
  }

  async cancelPatientAppointmentRequest(user: AuthenticatedUser, id: string) {
    const patient = await this.requirePatient(user);
    const updated = await this.prisma.withContext(
      { userId: user.id, patientId: patient.id },
      async (tx) => {
        const existing = await tx.appointmentRequest.findUnique({ where: { id } });
        if (!existing || existing.patientId !== patient.id) {
          throw new NotFoundException({ errorCode: 'NOT_FOUND', message: 'Request not found' });
        }
        if (!['pending_doctor', 'proposed_by_doctor'].includes(existing.status)) {
          throw new ConflictException({
            errorCode: 'REQUEST_NOT_ACTIONABLE',
            message: 'This request can no longer be cancelled.',
          });
        }
        return tx.appointmentRequest.update({
          where: { id },
          data: { status: 'cancelled', respondedAt: new Date() },
        });
      },
    );
    return { ...updated, feeAmount: Number(updated.feeAmount) };
  }
}
