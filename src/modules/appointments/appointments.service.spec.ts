import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import {
  ApprovalStatus,
  AppointmentStatus,
  AppointmentType,
  EncounterClass,
  EncounterStatus,
  FeeBand,
  OrganizationStatus,
  UserStatus,
} from '@prisma/client';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { AppointmentsRepository } from './appointments.repository';
import { AppointmentsService } from './appointments.service';

describe('AppointmentsService', () => {
  let service: AppointmentsService;
  let repository: jest.Mocked<AppointmentsRepository>;
  let auditService: { log: jest.Mock; logInTransaction: jest.Mock };
  let mockTx: any;

  const doctorUser: AuthenticatedUser = {
    id: '11111111-1111-4111-8111-111111111111',
    roles: ['practitioner'],
    role: 'practitioner',
    activeRole: 'practitioner',
    status: 'active',
    patientId: null,
    practitionerId: '22222222-2222-4222-8222-222222222222',
    organizationIds: ['33333333-3333-4333-8333-333333333333'],
  };

  const patientUser: AuthenticatedUser = {
    id: '44444444-4444-4444-8444-444444444444',
    roles: ['patient'],
    role: 'patient',
    activeRole: 'patient',
    status: 'active',
    patientId: '55555555-5555-4555-8555-555555555555',
    practitionerId: null,
    organizationIds: [],
  };

  const approvedPractitioner = {
    id: doctorUser.practitionerId!,
    userId: doctorUser.id,
    verificationStatus: ApprovalStatus.approved,
    user: { id: doctorUser.id, status: UserStatus.active },
    roles: [
      {
        id: '66666666-6666-4666-8666-666666666666',
        practitionerId: doctorUser.practitionerId!,
        organizationId: doctorUser.organizationIds![0],
        isActive: true,
        feeAmount: 1500,
        feeNightAmount: 2500,
        feeCurrency: 'PKR',
        organization: {
          id: doctorUser.organizationIds![0],
          name: 'Dr. Test Clinic',
          status: OrganizationStatus.verified,
          city: 'Islamabad',
        },
      },
    ],
  };

  beforeEach(() => {
    mockTx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      availabilitySlot: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        findUnique: jest.fn(),
        updateMany: jest.fn(),
        delete: jest.fn(),
      },
      appointment: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
        updateMany: jest.fn(),
        findUniqueOrThrow: jest.fn(),
      },
      encounter: {
        create: jest.fn(),
      },
    };

    repository = {
      withContext: jest.fn((_ctx, fn) => fn(mockTx)),
      findPractitionerByUserId: jest.fn(),
      findApprovedDirectoryPractitionerById: jest.fn(),
      findPatientByUserId: jest.fn(),
      findSlotByIdSystem: jest.fn(),
      findAppointmentByIdSystem: jest.fn(),
      findOverlappingSlotsInTx: jest.fn().mockResolvedValue([]),
      findDoctorSlots: jest.fn(),
      findPublicFreeSlots: jest.fn(),
      findDoctorAppointments: jest.fn(),
      findMinimalPatientsByIds: jest.fn(),
      findPatientAppointments: jest.fn(),
    } as unknown as jest.Mocked<AppointmentsRepository>;

    auditService = {
      log: jest.fn().mockResolvedValue(undefined),
      logInTransaction: jest.fn().mockResolvedValue(undefined),
    };

    service = new AppointmentsService(repository, auditService as any);
  });

  describe('computeSlotFee (Asia/Karachi day/night band)', () => {
    const role = { feeAmount: 1500, feeNightAmount: 2500, feeCurrency: 'PKR' };

    it('classifies 21:59 Asia/Karachi as day band and 22:00 Asia/Karachi as night band', () => {
      // Asia/Karachi is UTC+5: 21:59 PKT = 16:59 UTC; 22:00 PKT = 17:00 UTC
      const at2159Pkt = new Date('2026-12-10T16:59:00.000Z');
      const at2200Pkt = new Date('2026-12-10T17:00:00.000Z');

      expect(service.computeSlotFee(role, at2159Pkt)).toEqual({
        feeAmount: 1500,
        feeCurrency: 'PKR',
        feeBand: FeeBand.day,
      });
      expect(service.computeSlotFee(role, at2200Pkt)).toEqual({
        feeAmount: 2500,
        feeCurrency: 'PKR',
        feeBand: FeeBand.night,
      });
    });

    it('classifies 05:59 Asia/Karachi as night band and 06:00 Asia/Karachi as day band', () => {
      // Asia/Karachi is UTC+5: 05:59 PKT = 00:59 UTC; 06:00 PKT = 01:00 UTC
      const at0559Pkt = new Date('2026-12-10T00:59:00.000Z');
      const at0600Pkt = new Date('2026-12-10T01:00:00.000Z');

      expect(service.computeSlotFee(role, at0559Pkt)).toEqual({
        feeAmount: 2500,
        feeCurrency: 'PKR',
        feeBand: FeeBand.night,
      });
      expect(service.computeSlotFee(role, at0600Pkt)).toEqual({
        feeAmount: 1500,
        feeCurrency: 'PKR',
        feeBand: FeeBand.day,
      });
    });

    it('falls back to day feeAmount when feeNightAmount is null and preserves zero fees', () => {
      const dayOnlyRole = { feeAmount: 1200, feeNightAmount: null, feeCurrency: 'PKR' };
      expect(service.computeSlotFee(dayOnlyRole, new Date('2026-12-10T18:00:00.000Z'))).toEqual({
        feeAmount: 1200,
        feeCurrency: 'PKR',
        feeBand: FeeBand.night,
      });

      const zeroFeeRole = { feeAmount: 0, feeNightAmount: 0, feeCurrency: 'PKR' };
      expect(service.computeSlotFee(zeroFeeRole, new Date('2026-12-10T18:00:00.000Z'))).toEqual({
        feeAmount: 0,
        feeCurrency: 'PKR',
        feeBand: FeeBand.night,
      });
    });
  });

  describe('intervalsOverlap & slot creation rules', () => {
    it('allows adjacent slots and rejects partial/identical overlaps', () => {
      const s1 = new Date('2099-01-01T10:00:00Z');
      const e1 = new Date('2099-01-01T10:30:00Z');
      const s2Adj = new Date('2099-01-01T10:30:00Z');
      const e2Adj = new Date('2099-01-01T11:00:00Z');
      const s3Overlap = new Date('2099-01-01T10:15:00Z');
      const e3Overlap = new Date('2099-01-01T10:45:00Z');

      expect(AppointmentsService.intervalsOverlap(s1, e1, s2Adj, e2Adj)).toBe(false);
      expect(AppointmentsService.intervalsOverlap(s1, e1, s3Overlap, e3Overlap)).toBe(true);
      expect(AppointmentsService.intervalsOverlap(s1, e1, s1, e1)).toBe(true);
    });

    it('creates adjacent bulk slots and rejects batch overlap with SLOT_OVERLAP', async () => {
      repository.findPractitionerByUserId.mockResolvedValue(approvedPractitioner as any);

      let idSeq = 1;
      mockTx.availabilitySlot.create.mockImplementation(({ data }: any) => ({
        id: `slot-${idSeq++}`,
        ...data,
        organization: approvedPractitioner.roles[0].organization,
        createdAt: new Date(),
      }));

      const ok = await service.createMySlots(doctorUser, {
        slots: [
          {
            startTime: '2099-01-01T05:00:00.000Z',
            endTime: '2099-01-01T05:30:00.000Z',
            slotType: AppointmentType.in_person,
          },
          {
            startTime: '2099-01-01T05:30:00.000Z',
            endTime: '2099-01-01T06:00:00.000Z',
            slotType: AppointmentType.online,
            meetingLink: 'https://meet.jit.si/test-room',
          },
        ],
      });

      expect(ok.count).toBe(2);
      expect(auditService.logInTransaction).toHaveBeenCalledWith(
        mockTx,
        expect.objectContaining({ actionCode: 'SLOTS_CREATED' }),
      );

      await expect(
        service.createMySlots(doctorUser, {
          slots: [
            { startTime: '2099-01-01T05:00:00.000Z', endTime: '2099-01-01T05:30:00.000Z' },
            { startTime: '2099-01-01T05:15:00.000Z', endTime: '2099-01-01T05:45:00.000Z' },
          ],
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ errorCode: 'SLOT_OVERLAP' }),
      });
    });

    it('rejects overlap with an existing persisted slot with 409 SLOT_OVERLAP', async () => {
      repository.findPractitionerByUserId.mockResolvedValue(approvedPractitioner as any);
      repository.findOverlappingSlotsInTx.mockResolvedValueOnce([
        {
          id: 'existing-slot-1',
          startTime: new Date('2099-01-01T09:00:00.000Z'),
          endTime: new Date('2099-01-01T09:30:00.000Z'),
        } as any,
      ]);

      await expect(
        service.createMySlots(doctorUser, {
          startTime: '2099-01-01T09:15:00.000Z',
          endTime: '2099-01-01T09:45:00.000Z',
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ errorCode: 'SLOT_OVERLAP' }),
      });
    });

    it('rejects past slots, invalid time ranges, and pending practitioners', async () => {
      repository.findPractitionerByUserId.mockResolvedValueOnce({
        ...approvedPractitioner,
        verificationStatus: ApprovalStatus.pending,
      } as any);

      await expect(
        service.createMySlots(doctorUser, {
          startTime: '2099-01-01T10:00:00.000Z',
          endTime: '2099-01-01T10:30:00.000Z',
        }),
      ).rejects.toThrow(ForbiddenException);

      repository.findPractitionerByUserId.mockResolvedValue(approvedPractitioner as any);

      await expect(
        service.createMySlots(doctorUser, {
          startTime: '2020-01-01T10:00:00.000Z',
          endTime: '2020-01-01T10:30:00.000Z',
        }),
      ).rejects.toThrow(BadRequestException);

      await expect(
        service.createMySlots(doctorUser, {
          startTime: '2099-01-01T11:00:00.000Z',
          endTime: '2099-01-01T10:30:00.000Z',
        }),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('booking, cancellation, and completion lifecycle', () => {
    it('rejects double booking atomically with 409 SLOT_ALREADY_BOOKED', async () => {
      repository.findPatientByUserId.mockResolvedValue({
        id: patientUser.patientId!,
        userId: patientUser.id,
        givenName: 'Ali',
        familyName: 'Khan',
        gender: 'male',
      });
      repository.findSlotByIdSystem.mockResolvedValue({
        id: 'slot-1',
        organizationId: approvedPractitioner.roles[0].organizationId,
        practitionerRoleId: approvedPractitioner.roles[0].id,
        startTime: new Date('2099-01-01T17:00:00.000Z'), // 22:00 PKT (night)
        endTime: new Date('2099-01-01T17:30:00.000Z'),
        slotType: AppointmentType.online,
        meetingLink: 'https://meet.jit.si/night-room',
        isBooked: false,
        organization: approvedPractitioner.roles[0].organization,
        practitionerRole: {
          ...approvedPractitioner.roles[0],
          practitioner: {
            id: approvedPractitioner.id,
            verificationStatus: ApprovalStatus.approved,
            user: { id: doctorUser.id, status: UserStatus.active },
          },
        },
      } as any);

      mockTx.availabilitySlot.updateMany.mockResolvedValueOnce({ count: 0 });

      await expect(
        service.bookAppointment(patientUser, {
          slotId: 'slot-1',
          reason: 'Sleep assessment',
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ errorCode: 'SLOT_ALREADY_BOOKED' }),
      });
    });

    it('rejects deleting a booked slot with 409 SLOT_ALREADY_BOOKED', async () => {
      repository.findPractitionerByUserId.mockResolvedValue(approvedPractitioner as any);
      repository.findSlotByIdSystem.mockResolvedValue({
        id: 'slot-booked',
        organizationId: approvedPractitioner.roles[0].organizationId,
        practitionerRole: { practitionerId: approvedPractitioner.id },
      } as any);
      mockTx.availabilitySlot.findUnique.mockResolvedValueOnce({
        id: 'slot-booked',
        isBooked: true,
      });

      await expect(service.deleteMySlot(doctorUser, 'slot-booked')).rejects.toMatchObject({
        response: expect.objectContaining({ errorCode: 'SLOT_ALREADY_BOOKED' }),
      });
    });

    it('rejects cancelling after start time with 400 APPOINTMENT_NOT_CANCELLABLE', async () => {
      repository.findAppointmentByIdSystem.mockResolvedValue({
        id: 'appt-past',
        patientId: patientUser.patientId!,
        organizationId: approvedPractitioner.roles[0].organizationId,
        status: AppointmentStatus.booked,
        startTime: new Date('2020-01-01T10:00:00.000Z'),
        practitionerRole: { practitionerId: approvedPractitioner.id },
      } as any);

      await expect(
        service.cancelAppointment(patientUser, 'appt-past', { reason: 'Running late' }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ errorCode: 'APPOINTMENT_NOT_CANCELLABLE' }),
      });
    });

    it('rejects completing before start time and by another doctor', async () => {
      repository.findPractitionerByUserId.mockResolvedValue(approvedPractitioner as any);

      repository.findAppointmentByIdSystem.mockResolvedValueOnce({
        id: 'appt-other-doc',
        patientId: patientUser.patientId!,
        organizationId: approvedPractitioner.roles[0].organizationId,
        status: AppointmentStatus.booked,
        startTime: new Date('2020-01-01T10:00:00.000Z'),
        practitionerRole: { practitionerId: '99999999-9999-4999-8999-999999999999' },
      } as any);

      await expect(
        service.completeAppointment(doctorUser, 'appt-other-doc', {}),
      ).rejects.toThrow(ForbiddenException);

      repository.findAppointmentByIdSystem.mockResolvedValueOnce({
        id: 'appt-future',
        patientId: patientUser.patientId!,
        organizationId: approvedPractitioner.roles[0].organizationId,
        status: AppointmentStatus.booked,
        startTime: new Date('2099-01-01T10:00:00.000Z'),
        practitionerRole: { practitionerId: approvedPractitioner.id },
      } as any);

      await expect(
        service.completeAppointment(doctorUser, 'appt-future', {}),
      ).rejects.toMatchObject({
        response: expect.objectContaining({ errorCode: 'APPOINTMENT_NOT_COMPLETABLE' }),
      });
    });

    it('completes an online appointment after start, creates virtual Encounter, and queues FHIR outbox', async () => {
      repository.findPractitionerByUserId.mockResolvedValue(approvedPractitioner as any);
      repository.findAppointmentByIdSystem.mockResolvedValueOnce({
        id: 'appt-ready',
        patientId: patientUser.patientId!,
        organizationId: approvedPractitioner.roles[0].organizationId,
        practitionerRoleId: approvedPractitioner.roles[0].id,
        status: AppointmentStatus.booked,
        appointmentType: AppointmentType.online,
        reason: 'Follow-up consultation',
        startTime: new Date('2020-01-01T10:00:00.000Z'),
        endTime: new Date('2020-01-01T10:30:00.000Z'),
        practitionerRole: { practitionerId: approvedPractitioner.id },
      } as any);

      mockTx.appointment.updateMany.mockResolvedValueOnce({ count: 1 });
      mockTx.encounter.create.mockResolvedValueOnce({
        id: 'enc-created-1',
        status: EncounterStatus.finished,
        encounterClass: EncounterClass.virtual,
        reason: 'Follow-up consultation — Stable',
        periodStart: new Date('2020-01-01T10:00:00.000Z'),
        periodEnd: new Date(),
      });
      mockTx.appointment.findUniqueOrThrow.mockResolvedValueOnce({
        id: 'appt-ready',
        organizationId: approvedPractitioner.roles[0].organizationId,
        patientId: patientUser.patientId!,
        practitionerRoleId: approvedPractitioner.roles[0].id,
        slotId: 'slot-1',
        status: AppointmentStatus.fulfilled,
        appointmentType: AppointmentType.online,
        reason: 'Follow-up consultation',
        startTime: new Date('2020-01-01T10:00:00.000Z'),
        endTime: new Date('2020-01-01T10:30:00.000Z'),
        feeAmount: 2500,
        feeCurrency: 'PKR',
        feeBand: FeeBand.night,
        completedAt: new Date(),
        encounters: [{ id: 'enc-created-1', status: EncounterStatus.finished }],
      });

      const res = await service.completeAppointment(doctorUser, 'appt-ready', {
        notes: 'Stable',
      });

      expect(res.status).toBe(AppointmentStatus.fulfilled);
      expect(res.encounter.id).toBe('enc-created-1');
      expect(res.encounter.encounterClass).toBe(EncounterClass.virtual);
      expect(mockTx.encounter.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            appointmentId: 'appt-ready',
            status: EncounterStatus.finished,
            encounterClass: EncounterClass.virtual,
          }),
        }),
      );
      expect(mockTx.$executeRaw).toHaveBeenCalled();
      expect(auditService.logInTransaction).toHaveBeenCalledWith(
        mockTx,
        expect.objectContaining({ actionCode: 'APPOINTMENT_COMPLETED' }),
      );
    });
  });
});
