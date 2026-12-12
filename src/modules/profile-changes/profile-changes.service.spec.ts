import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ProfileChangeRequestStatus } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { PrismaService } from 'src/database/prisma.service';
import { SYSTEM_ORGANIZATION_ID } from 'src/database/constants';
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
  const practitionerUser = { ...user, roles: ['practitioner'], activeRole: 'practitioner' };
  const reviewer = { ...user, id: 'reviewer-1', roles: ['verification_admin'] };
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
      practitioner: { findUnique: jest.fn(), findUniqueOrThrow: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
      practitionerCategoryQualification: { findMany: jest.fn() },
      practitionerQualification: {
        findMany: jest.fn(), deleteMany: jest.fn(), create: jest.fn(), update: jest.fn(),
      },
      organization: { findUnique: jest.fn(), update: jest.fn() },
      appointment: { update: jest.fn(), updateMany: jest.fn(), deleteMany: jest.fn() },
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

  it.each(['invalid', '', null])('returns PMDC_NUMBER_INVALID at submission and approval for %p', async (newValue) => {
    const practitioner = { id: 'practitioner-1', registrationAuthority: 'PMDC', registrationNumber: '1111-P' };
    tx.practitioner.findUnique.mockResolvedValue(practitioner);
    tx.practitioner.findUniqueOrThrow.mockResolvedValue(practitioner);
    const expected = { response: { errorCode: 'PMDC_NUMBER_INVALID', field: 'registration_number' } };
    await expect(service.create(practitionerUser, {
      field: 'registration_number', newValue, reason: 'Correcting the registration',
    })).rejects.toMatchObject(expected);
    expect(tx.profileChangeRequest.create).not.toHaveBeenCalled();

    tx.profileChangeRequest.findUnique.mockResolvedValue({
      id: 'request-1', userId: practitionerUser.id, practitionerId: practitioner.id,
      role: 'practitioner', field: 'registration_number', status: 'pending', newValue: JSON.stringify(newValue),
    });
    await expect(service.review(reviewer, 'request-1', true, 'Registry reviewed')).rejects.toMatchObject(expected);
    expect(tx.practitioner.update).not.toHaveBeenCalled();
    expect(auditService.logInTransaction).not.toHaveBeenCalled();
  });

  describe('qualification change approval', () => {
    const practitionerId = 'practitioner-1';
    const retained = { qualificationCode: 'retained', qualificationYear: 2010 };
    const corrected = { qualificationCode: 'corrected', qualificationYear: 2011 };

    beforeEach(() => {
      tx.practitioner.findUnique.mockResolvedValue({
        id: practitionerId, categoryReferenceCode: 'approved-category',
        dateOfBirth: new Date('1980-01-01T00:00:00Z'),
        qualifications: [retained, corrected, { qualificationCode: 'removed', qualificationYear: 2005 }],
      });
      tx.practitionerQualification.findMany.mockResolvedValue([
        retained, corrected, { qualificationCode: 'removed', qualificationYear: 2005 },
      ]);
      tx.practitionerCategoryQualification.findMany.mockResolvedValue(
        ['retained', 'corrected', 'added'].map((qualificationCode) => ({ qualificationCode })),
      );
    });

    it('preserves the prior snapshot and retained years, updates supplied years and leaves appointments unchanged', async () => {
      const newValue = ['retained',
        { qualificationCode: 'corrected', qualificationYear: 2012 },
        { qualificationCode: 'added', qualificationYear: 2015 }];
      await service.create(practitionerUser, { field: 'qualifications', newValue, reason: 'Record a qualification' });
      const saved = tx.profileChangeRequest.create.mock.calls[0][0].data;
      const previousValueEncrypted = saved.previousValueEncrypted;
      expect(JSON.parse(decryptSecret(previousValueEncrypted, key))).toEqual([
        retained, corrected, { qualificationCode: 'removed', qualificationYear: 2005 },
      ]);
      tx.profileChangeRequest.findUnique.mockResolvedValue({ ...saved, id: 'request-1', status: 'pending' });

      await expect(service.review(reviewer, 'request-1', true, 'Qualifications verified')).resolves.toMatchObject({
        status: 'approved',
      });
      expect(tx.practitionerQualification.deleteMany).toHaveBeenCalledWith({
        where: { practitionerId, qualificationCode: { notIn: ['retained', 'corrected', 'added'] } },
      });
      expect(tx.practitionerQualification.update).toHaveBeenCalledTimes(1);
      expect(tx.practitionerQualification.update).toHaveBeenCalledWith({
        where: { practitionerId_qualificationCode: { practitionerId, qualificationCode: 'corrected' } },
        data: { qualificationYear: 2012 },
      });
      expect(tx.practitionerQualification.create).toHaveBeenCalledTimes(1);
      expect(tx.practitionerQualification.create).toHaveBeenCalledWith({
        data: { practitionerId, qualificationCode: 'added', qualificationYear: 2015 },
      });
      expect(tx.profileChangeRequest.updateMany.mock.calls[0][0].data).not.toHaveProperty('previousValueEncrypted');
      expect(tx.practitioner.update).toHaveBeenCalledWith({
        where: { id: practitionerId }, data: { verificationStatus: 'pending' },
      });
      for (const write of Object.values(tx.appointment)) expect(write).not.toHaveBeenCalled();
      expect(auditService.logInTransaction).toHaveBeenLastCalledWith(tx, expect.objectContaining({
        actionCode: 'FIELD_CHANGE_APPROVED', actorUserId: reviewer.id, resourceId: 'request-1',
      }));
    });

    it.each([1995, new Date().getUTCFullYear() + 1, 2012.5])(
      'rejects qualification year %s before writing qualification rows',
      async (qualificationYear) => {
        tx.profileChangeRequest.findUnique.mockResolvedValue({
          id: 'request-1', practitionerId, role: 'practitioner', field: 'qualifications', status: 'pending',
          newValue: JSON.stringify(['retained', 'corrected', { qualificationCode: 'added', qualificationYear }]),
        });
        await expect(service.review(reviewer, 'request-1', true, 'Checked qualifications')).rejects.toMatchObject({
          response: { errorCode: 'QUALIFICATION_YEAR_INVALID', field: 'qualificationYear' },
        });
        expect(tx.practitionerQualification.deleteMany).not.toHaveBeenCalled();
        expect(tx.practitionerQualification.create).not.toHaveBeenCalled();
        expect(auditService.logInTransaction).not.toHaveBeenCalled();
      },
    );
  });

  it('audits a rejected request without altering the saved snapshot, identity or FHIR queue', async () => {
    tx.profileChangeRequest.findUnique.mockResolvedValue({
      id: 'request-1', patientId: 'patient-1', role: 'patient', field: 'identity_number', status: 'pending',
      previousValueEncrypted: 'synthetic-snapshot',
    });
    await expect(service.review(reviewer, 'request-1', false, ' Evidence was insufficient ')).resolves.toMatchObject({
      status: 'rejected', note: 'Evidence was insufficient',
    });
    expect(tx.profileChangeRequest.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'request-1', status: 'pending' },
      data: expect.objectContaining({ reviewedByUserId: reviewer.id, note: 'Evidence was insufficient' }),
    }));
    expect(tx.profileChangeRequest.updateMany.mock.calls[0][0].data).not.toHaveProperty('previousValueEncrypted');
    expect(tx.patientIdentifier.update).not.toHaveBeenCalled();
    expect(tx.$executeRaw).not.toHaveBeenCalled();
    expect(auditService.logInTransaction).toHaveBeenCalledWith(tx, expect.objectContaining({
      actionCode: 'FIELD_CHANGE_REJECTED', actorUserId: reviewer.id, resourceId: 'request-1',
    }));
  });

  it('updates the MPI lookup and queues the Patient FHIR upsert on approved identity changes', async () => {
    tx.profileChangeRequest.findUnique.mockResolvedValue({
      id: 'request-1', patientId: 'patient-1', role: 'patient', field: 'identity_number', status: 'pending',
      newValue: JSON.stringify({ idType: 'cnic', value: '1234512345671' }),
    });
    tx.patientIdentifier.findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: 'identity-1' });

    await expect(service.review(reviewer, 'request-1', true, 'Identity verified')).resolves.toMatchObject({
      status: 'approved',
    });
    const updated = tx.patientIdentifier.update.mock.calls[0][0];
    expect(updated).toMatchObject({
      where: { id: 'identity-1' },
      data: { lookupHash: expect.any(String), issuingCountry: 'PK', verifiedStatus: 'unverified' },
    });
    expect(updated.data.value).not.toBe('1234512345671');
    expect(tx.patientIdentifier.findFirst).toHaveBeenNthCalledWith(1, expect.objectContaining({
      where: expect.objectContaining({
        patientId: { not: 'patient-1' }, OR: [{ lookupHash: updated.data.lookupHash }, { value: updated.data.lookupHash }],
      }),
    }));
    expect(tx.$executeRaw).toHaveBeenCalledWith(
      expect.arrayContaining([expect.stringContaining('INSERT INTO "fhir_sync_outbox"')]),
      'patient-1', SYSTEM_ORGANIZATION_ID, 'Patient', 'patient-1', 'upsert',
    );
    expect(auditService.logInTransaction).toHaveBeenCalledWith(tx, expect.objectContaining({
      actionCode: 'FIELD_CHANGE_APPROVED', patientId: 'patient-1',
    }));
  });
});
