import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ProfileChangeRequestStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { PrismaService } from 'src/database/prisma.service';
import { ProfileChangesService } from './profile-changes.service';
import { CreateProfileChangeRequestDto } from './dto/create-profile-change-request.dto';
import { decryptSecret } from 'src/common/utils/cnic-crypto.util';

describe('ProfileChangesService', () => {
  const key = '12345678901234567890123456789012';
  const user: AuthenticatedUser = {
    id: '00000000-0000-4000-8000-000000000001',
    roles: ['patient'],
    activeRole: 'patient',
    status: 'active',
  };
  let service: ProfileChangesService;
  let tx: any;
  let auditService: jest.Mocked<AuditService>;

  beforeEach(() => {
    tx = {
      patient: { findUnique: jest.fn().mockResolvedValue({ id: 'patient-1' }) },
      profileChangeRequest: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({ id: 'request-1', ...data, status: 'pending', createdAt: new Date() }),
        ),
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      patientIdentifier: { findFirst: jest.fn(), update: jest.fn() },
      organizationMember: { findFirst: jest.fn() },
      documentReference: { findFirst: jest.fn() },
      practitionerCredential: { findFirst: jest.fn() },
      practitioner: { findUnique: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
      organization: { findUnique: jest.fn(), update: jest.fn() },
      $executeRaw: jest.fn(),
    };
    const prisma = {
      withContext: jest.fn((_context, callback) => callback(tx)),
    } as unknown as PrismaService;
    auditService = {
      logInTransaction: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<AuditService>;
    const configService = {
      get: jest.fn((name: string) =>
        name === 'app.security.cnicEncryptionKey' ? key : 'test_hmac_secret_that_is_long_enough',
      ),
    } as unknown as ConfigService;
    service = new ProfileChangesService(prisma, auditService, configService);
  });

  it('encrypts identity values before persistence and audits without including the value', async () => {
    const dto: CreateProfileChangeRequestDto = {
      field: 'identity_number',
      newValue: { idType: 'cnic', value: '12345-1234567-1' },
      reason: 'Correcting a registration error',
    };

    await service.create(user, dto, '127.0.0.1');
    const saved = tx.profileChangeRequest.create.mock.calls[0][0].data;
    expect(saved.newValue).toBeNull();
    expect(JSON.parse(decryptSecret(saved.newValueEncrypted, key))).toEqual(dto.newValue);
    expect(auditService.logInTransaction).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        actionCode: 'FIELD_CHANGE_REQUESTED',
        metadata: { role: 'patient', field: 'identity_number' },
      }),
    );
    expect(JSON.stringify(auditService.logInTransaction.mock.calls)).not.toContain('1234567');
  });

  it('rejects a sixth change request in 24 hours before creating a row', async () => {
    tx.profileChangeRequest.count.mockResolvedValue(5);
    await expect(service.create(user, {
      field: 'identity_number', newValue: { idType: 'cnic', value: '12345-1234567-1' },
      reason: 'Synthetic profile correction',
    })).rejects.toMatchObject({ status: 429 });
    expect(tx.$executeRaw).toHaveBeenCalled();
    expect(tx.profileChangeRequest.create).not.toHaveBeenCalled();
  });

  it('rejects a practitioner-only field from a patient role', async () => {
    await expect(
      service.create(user, {
        field: 'registration_number',
        newValue: '12345-P',
        reason: 'Correction requested',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.profileChangeRequest.create).not.toHaveBeenCalled();
  });

  it('cancels only the caller’s pending request and records the transition', async () => {
    tx.profileChangeRequest.findUniqueOrThrow.mockResolvedValue({
      patientId: 'patient-1',
      organizationId: null,
      field: 'sex',
      role: 'patient',
    });

    await expect(service.cancel(user, 'request-1')).resolves.toEqual({
      id: 'request-1',
      status: ProfileChangeRequestStatus.cancelled,
    });
    expect(tx.profileChangeRequest.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          id: 'request-1',
          userId: user.id,
          status: ProfileChangeRequestStatus.pending,
        },
      }),
    );
    expect(auditService.logInTransaction).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ actionCode: 'FIELD_CHANGE_CANCELLED' }),
    );
  });

  it('denies review to a patient', async () => {
    await expect(service.review(user, 'request-1', true, 'Checked evidence')).rejects.toMatchObject({
      status: 403,
    });
    expect(tx.profileChangeRequest.findUnique).not.toHaveBeenCalled();
  });

  it('rejects approval when the new identity is verified on a different patient', async () => {
    const reviewer = { ...user, id: 'reviewer-1', roles: ['verification_admin'] };
    tx.profileChangeRequest.findUnique.mockResolvedValue({
      id: 'request-1',
      userId: user.id,
      patientId: 'patient-1',
      role: 'patient',
      field: 'identity_number',
      status: 'pending',
      newValue: JSON.stringify({ idType: 'cnic', value: '1234512345671' }),
    });
    tx.patientIdentifier.findFirst.mockResolvedValue({ id: 'duplicate-1' });
    await expect(service.review(reviewer, 'request-1', true, 'Checked evidence')).rejects.toMatchObject({
      response: expect.objectContaining({ errorCode: 'IDENTIFIER_ALREADY_REGISTERED' }),
    });
    expect(tx.patientIdentifier.update).not.toHaveBeenCalled();
    expect(auditService.logInTransaction).not.toHaveBeenCalled();
  });

  it('moves changed registration details to pending review and clears previous PMDC evidence', async () => {
    const reviewer = { ...user, id: 'reviewer-1', roles: ['super_admin'] };
    tx.profileChangeRequest.findUnique.mockResolvedValue({
      id: 'request-1',
      userId: user.id,
      practitionerId: 'practitioner-1',
      role: 'practitioner',
      field: 'registration_number',
      status: 'pending',
      newValue: JSON.stringify('12345-P'),
    });
    tx.practitioner.findUnique.mockResolvedValue({
      registrationAuthority: 'PMDC',
      registrationNumber: '11111-P',
    });
    await expect(service.review(reviewer, 'request-1', true, 'Checked evidence')).resolves.toMatchObject({
      status: ProfileChangeRequestStatus.approved,
    });
    expect(tx.practitioner.update).toHaveBeenCalledWith({
      where: { id: 'practitioner-1' },
      data: expect.objectContaining({
        registrationNumber: '12345-P',
        verificationStatus: 'pending',
        pmdcRegisterCheckedByUserId: null,
        pmdcRegisterCheckedAt: null,
      }),
    });
    expect(auditService.logInTransaction).toHaveBeenCalledWith(
      tx, expect.objectContaining({ actionCode: 'FIELD_CHANGE_APPROVED' }),
    );
  });
});
