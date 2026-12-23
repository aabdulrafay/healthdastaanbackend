import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from 'src/database/prisma.service';
import { ROLES_KEY } from 'src/common/decorators/roles.decorator';
import { ReferenceAdminController } from './reference-admin.controller';
import { ReferenceService } from './reference.service';

describe('ReferenceService capability administration', () => {
  let service: ReferenceService;
  let tx: any;
  let auditService: jest.Mocked<AuditService>;

  beforeEach(() => {
    tx = {
      practitionerCategoryReference: {
        findUnique: jest.fn().mockResolvedValue({
          code: 'clinical_psychologist',
          canPrescribeMedicines: false,
          canOrderLabTests: false,
          canRecordDiagnoses: true,
          canWriteClinicalNotes: true,
        }),
        update: jest.fn().mockImplementation(({ data }) =>
          Promise.resolve({
            code: 'clinical_psychologist',
            canPrescribeMedicines: false,
            canOrderLabTests: false,
            canRecordDiagnoses: true,
            canWriteClinicalNotes: true,
            ...data,
          }),
        ),
      },
    };
    auditService = {
      logInTransaction: jest.fn().mockResolvedValue(undefined),
    } as unknown as jest.Mocked<AuditService>;
    service = new ReferenceService(
      { withContext: jest.fn((_ctx, callback) => callback(tx)) } as unknown as PrismaService,
      auditService,
    );
  });

  it('only exposes capability and status updates to super administrators', () => {
    const reflector = new Reflector();
    expect(
      reflector.get<string[]>(ROLES_KEY, ReferenceAdminController.prototype.updateCapabilities),
    ).toEqual(['super_admin']);
    expect(
      reflector.get<string[]>(ROLES_KEY, ReferenceAdminController.prototype.updateCategoryStatus),
    ).toEqual(['super_admin']);
    expect(
      reflector.get<string[]>(ROLES_KEY, ReferenceAdminController.prototype.listAllPractitionerCategories),
    ).toContain('verification_admin');
  });

  it('lists only active categories publicly and all categories for admin', async () => {
    tx.practitionerCategoryReference.findMany = jest.fn().mockResolvedValue([]);
    await service.listPractitionerCategories();
    expect(tx.practitionerCategoryReference.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { active: true } }),
    );

    tx.practitionerCategoryReference.findMany.mockClear();
    await service.listAllPractitionerCategories();
    const adminCall = tx.practitionerCategoryReference.findMany.mock.calls[0][0];
    expect(adminCall.where).toBeUndefined();
  });

  it('requires a reason to change category active status and audits the change', async () => {
    tx.practitionerCategoryReference.findUnique.mockResolvedValue({
      code: 'medical_doctor',
      active: false,
    });
    await expect(
      service.updateCategoryStatus('medical_doctor', 'admin-1', { active: true, reason: '  ' }),
    ).rejects.toBeInstanceOf(BadRequestException);

    await service.updateCategoryStatus(
      'medical_doctor',
      'admin-1',
      { active: true, reason: 'Opening general physicians after launch' },
      '127.0.0.1',
    );
    expect(tx.practitionerCategoryReference.update).toHaveBeenCalledWith({
      where: { code: 'medical_doctor' },
      data: { active: true },
    });
    expect(auditService.logInTransaction).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        actorUserId: 'admin-1',
        actionCode: 'PRACTITIONER_CATEGORY_STATUS_UPDATED',
        resourceId: 'medical_doctor',
        metadata: expect.objectContaining({
          reason: 'Opening general physicians after launch',
          before: { active: false },
          after: { active: true },
        }),
      }),
    );
  });

  it('requires a reason and at least one capability flag', async () => {
    await expect(
      service.updateCapabilities('clinical_psychologist', 'admin-1', { reason: '  ' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.updateCapabilities('clinical_psychologist', 'admin-1', {
        reason: 'Reviewed by clinical lead',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(tx.practitionerCategoryReference.update).not.toHaveBeenCalled();
  });

  it('records before and after capability values with the reviewer identity', async () => {
    await service.updateCapabilities('clinical_psychologist', 'admin-1', {
      reason: 'Reviewed by clinical lead',
      canPrescribeMedicines: false,
      canRecordDiagnoses: true,
    }, '127.0.0.1');

    expect(auditService.logInTransaction).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        actorUserId: 'admin-1',
        actionCode: 'PRACTITIONER_CAPABILITIES_UPDATED',
        resourceId: 'clinical_psychologist',
        metadata: expect.objectContaining({
          reason: 'Reviewed by clinical lead',
          before: expect.objectContaining({ canPrescribeMedicines: false }),
          after: expect.objectContaining({ canPrescribeMedicines: false }),
        }),
      }),
    );
  });

  it('denies updates to an unknown category', async () => {
    tx.practitionerCategoryReference.findUnique.mockResolvedValue(null);
    await expect(
      service.updateCapabilities('unknown', 'admin-1', {
        reason: 'Reviewed by clinical lead',
        canRecordDiagnoses: true,
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
