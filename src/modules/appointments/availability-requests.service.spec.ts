import { BadRequestException, ConflictException } from '@nestjs/common';
import { AppointmentStatus, AppointmentType, ApprovalStatus, FeeBand, PaymentStatus, UserStatus } from '@prisma/client';
import { AvailabilityRequestsService } from './availability-requests.service';

describe('AvailabilityRequestsService (G4 & G6)', () => {
  const userDoctor = { id: 'user-doc-1', activeRole: 'practitioner' } as any;
  const userPatient = { id: 'user-pat-1', activeRole: 'patient' } as any;

  const makeService = () => {
    const mockTx: any = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      practitioner: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue({
          id: 'prac-1',
          availabilityStatus: 'online',
          lastHeartbeatAt: new Date(),
          availabilityChangedAt: new Date(),
          offlineReason: null,
        }),
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
      },
      patient: {
        findUnique: jest.fn().mockResolvedValue({ id: 'pat-1', userId: 'user-pat-1' }),
      },
      consultationRequest: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      appointmentRequest: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      appointment: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
      },
      availabilitySlot: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };

    const prisma: any = {
      withContext: jest.fn((_ctx, fn) => fn(mockTx)),
      practitioner: mockTx.practitioner,
    };

    const appointmentsRepository: any = {
      getFeeSchedule: jest.fn().mockResolvedValue({
        dayStartHour: 8,
        nightStartHour: 20,
        timezone: 'Asia/Karachi',
      }),
      findPractitionerByUserId: jest.fn().mockResolvedValue({
        id: 'prac-1',
        userId: 'user-doc-1',
        verificationStatus: ApprovalStatus.approved,
        availabilityStatus: 'online',
        user: { id: 'user-doc-1', status: UserStatus.active },
      }),
    };

    const appointmentsService: any = {
      computeSlotFee: jest.fn().mockReturnValue({
        feeAmount: 2500,
        feeCurrency: 'PKR',
        feeBand: FeeBand.day,
      }),
    };

    const auditService: any = { log: jest.fn() };
    const featureFlagsService: any = { isFeatureEnabled: jest.fn().mockResolvedValue(true) };

    const service = new AvailabilityRequestsService(
      prisma,
      appointmentsRepository,
      appointmentsService,
      auditService,
      featureFlagsService,
    );

    return { service, mockTx, prisma, appointmentsRepository, featureFlagsService };
  };

  it('rejects instant request when patient already has an open request', async () => {
    const { service, mockTx } = makeService();
    mockTx.consultationRequest.findFirst.mockResolvedValue({ id: 'req-open' });

    await expect(
      service.createConsultationRequest(userPatient, {
        practitionerId: 'prac-1',
        appointmentType: AppointmentType.online,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('rejects instant request when doctor is offline', async () => {
    const { service, mockTx } = makeService();
    mockTx.practitioner.findFirst.mockResolvedValue({
      id: 'prac-1',
      availabilityStatus: 'offline',
      roles: [{ id: 'role-1', serviceMode: 'both' }],
    });

    await expect(
      service.createConsultationRequest(userPatient, {
        practitionerId: 'prac-1',
        appointmentType: AppointmentType.online,
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('accepts instant request atomically, generates Jitsi link, sets pay_at_clinic, and auto-declines others', async () => {
    const { service, mockTx } = makeService();
    const future = new Date(Date.now() + 45_000);
    mockTx.consultationRequest.findUnique.mockResolvedValue({
      id: 'req-1',
      patientId: 'pat-1',
      practitionerId: 'prac-1',
      practitionerRoleId: 'role-1',
      appointmentType: AppointmentType.online,
      reason: 'Anxiety follow-up',
      feeAmount: 2500,
      feeCurrency: 'PKR',
      feeBand: FeeBand.day,
      status: 'requested',
      expiresAt: future,
      practitionerRole: { organizationId: 'org-1' },
    });
    mockTx.appointment.create.mockResolvedValue({
      id: 'appt-1',
      status: AppointmentStatus.booked,
      paymentStatus: PaymentStatus.pending,
      jitsiLink: 'https://meet.jit.si/healthdastaan-test',
      feeAmount: 2500,
    });
    mockTx.consultationRequest.update.mockResolvedValue({
      id: 'req-1',
      status: 'accepted',
      appointmentId: 'appt-1',
      feeAmount: 2500,
    });

    const result = await service.acceptDoctorConsultationRequest(userDoctor, 'req-1');

    expect(mockTx.$executeRaw).toHaveBeenCalled();
    expect(mockTx.appointment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          paymentStatus: PaymentStatus.pending,
          jitsiLink: expect.stringMatching(/^https:\/\/meet\.jit\.si\/healthdastaan-/),
        }),
      }),
    );
    expect(mockTx.consultationRequest.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'declined',
          declineReason: 'Doctor is now busy',
        }),
      }),
    );
    expect(mockTx.practitioner.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ availabilityStatus: 'busy' }),
      }),
    );
    expect(result.request.status).toBe('accepted');
  });

  it('rejects slotless appointment time request less than 2 hours in the future', async () => {
    const { service } = makeService();
    const tooSoon = new Date(Date.now() + 60 * 60 * 1000).toISOString();

    await expect(
      service.createAppointmentRequest(userPatient, {
        practitionerId: 'prac-1',
        requestedStartTime: tooSoon,
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('computes expiry as min(created+24h, requestedStart-1h) and creates pending_doctor request', async () => {
    const { service, mockTx } = makeService();
    mockTx.practitioner.findFirst.mockResolvedValue({
      id: 'prac-1',
      roles: [{ id: 'role-1', serviceMode: 'both' }],
    });
    mockTx.appointmentRequest.create.mockImplementation(({ data }: any) =>
      Promise.resolve({ id: 'tr-1', ...data }),
    );

    const startIn4h = new Date(Date.now() + 4 * 60 * 60 * 1000);
    const created = await service.createAppointmentRequest(userPatient, {
      practitionerId: 'prac-1',
      requestedStartTime: startIn4h.toISOString(),
      appointmentType: AppointmentType.online,
    });

    expect(created.status).toBe('pending_doctor');
    const diffToStart = startIn4h.getTime() - new Date(created.expiresAt).getTime();
    expect(Math.abs(diffToStart - 60 * 60 * 1000)).toBeLessThan(5000);
  });

  it('applies lazy offline transition for stale heartbeat and stale busy state', async () => {
    const { service, mockTx } = makeService();
    mockTx.practitioner.findUnique.mockResolvedValue({ availabilityStatus: 'busy' });
    mockTx.consultationRequest.findFirst.mockResolvedValue({
      appointment: {
        id: 'appt-old',
        status: AppointmentStatus.booked,
        endTime: new Date(Date.now() - 45 * 60 * 1000),
      },
    });

    await service.applyLazyOfflineForPractitioner('prac-1');

    expect(mockTx.practitioner.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          availabilityStatus: 'offline',
          offlineReason: 'heartbeat_timeout',
        }),
      }),
    );
    expect(mockTx.practitioner.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          availabilityStatus: 'offline',
          offlineReason: 'busy_timeout',
        }),
      }),
    );
  });
});
