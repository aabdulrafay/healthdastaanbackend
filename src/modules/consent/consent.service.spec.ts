import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ConsentService } from './consent.service';
import { ConsentRepository } from './consent.repository';
import { AuditService } from '../audit/audit.service';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import {
  ConsentStatus,
  ConsentAccessType,
  ConsentGranteeType,
  ConsentDataType,
  ConsentPurpose,
  AuditOutcome,
  OrganizationStatus,
} from '@prisma/client';

describe('ConsentService (Unit Tests)', () => {
  let service: ConsentService;
  let repository: jest.Mocked<ConsentRepository>;
  let auditService: jest.Mocked<AuditService>;

  const mockUser: AuthenticatedUser = {
    id: 'user-patient-1',
    roles: ['patient'],
    status: 'active',
    patientId: 'patient-1',
  };

  const mockPractitionerUser: AuthenticatedUser = {
    id: 'user-doctor-1',
    roles: ['practitioner'],
    status: 'active',
    practitionerId: 'practitioner-1',
    practitionerVerificationStatus: 'approved',
  };

  beforeEach(async () => {
    const mockRepo = {
      withTransaction: jest.fn().mockImplementation((_ctx, fn) => {
        const tx = {
          $executeRaw: jest.fn(),
          consent: {
            findUnique: jest.fn().mockResolvedValue({ status: ConsentStatus.active }),
          },
        };
        return fn(tx);
      }),
      createConsent: jest.fn(),
      createConsentInTransaction: jest.fn(),
      findConsentById: jest.fn(),
      findConsentByIdUnscoped: jest.fn().mockResolvedValue(null),
      updateConsent: jest.fn(),
      updateConsentInTransaction: jest.fn(),
      deletePatientEmbeddingsByConsentId: jest.fn(),
      findMyConsents: jest.fn(),
      findReceivedConsents: jest.fn(),
      findActiveConsentMatch: jest.fn(),
      findAuthorizedPatientIds: jest.fn(),
      findPatientByUserId: jest.fn(),
      findPractitionerByUserId: jest.fn(),
      findPractitionerById: jest.fn(),
      findOrganizationById: jest.fn(),
      findPractitionersByIds: jest.fn().mockResolvedValue([]),
      findOrganizationsByIds: jest.fn().mockResolvedValue([]),
      findUserOrganizationMemberships: jest.fn(),
      findPatientAccessLogs: jest.fn(),
    };

    const mockAudit = {
      log: jest.fn().mockResolvedValue({ id: 'audit-log-1' }),
      logInTransaction: jest.fn().mockResolvedValue({ id: 'audit-log-1' }),
      findAuditLogs: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ConsentService,
        { provide: ConsentRepository, useValue: mockRepo },
        { provide: AuditService, useValue: mockAudit },
      ],
    }).compile();

    service = module.get<ConsentService>(ConsentService);
    repository = module.get(ConsentRepository);
    auditService = module.get(AuditService);
  });

  describe('grantConsent', () => {
    const validFutureEnd = new Date(Date.now() + 86400000 * 30).toISOString();

    it('should successfully grant consent to an approved practitioner and log audit event', async () => {
      repository.findPractitionerById.mockResolvedValue({
        id: 'practitioner-1',
        givenName: 'Ali',
        familyName: 'Raza',
        registrationNumber: 'PMC-12345',
        verificationStatus: 'approved',
      } as any);

      const createdConsent = {
        id: 'consent-1',
        patientId: 'patient-1',
        granteeType: ConsentGranteeType.practitioner,
        granteeId: 'practitioner-1',
        dataType: ConsentDataType.all,
        purpose: ConsentPurpose.treatment,
        status: ConsentStatus.active,
        periodStart: new Date(),
        periodEnd: new Date(validFutureEnd),
        grantedAt: new Date(),
        createdAt: new Date(),
        updatedAt: new Date(),
        withdrawnAt: null,
        withdrawnReason: null,
      };

      repository.createConsentInTransaction.mockResolvedValue(createdConsent as any);

      const result = await service.grantConsent(mockUser, {
        granteeType: ConsentGranteeType.practitioner,
        granteeId: 'practitioner-1',
        dataType: ConsentDataType.all,
        purpose: ConsentPurpose.treatment,
        periodEnd: validFutureEnd,
      });

      expect(result).toEqual(createdConsent);
      expect(repository.findPractitionerById).toHaveBeenCalledWith('practitioner-1');
      expect(repository.createConsentInTransaction).toHaveBeenCalled();
      expect(auditService.logInTransaction).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          actionCode: 'consent.grant',
          outcome: AuditOutcome.granted,
          patientId: 'patient-1',
        }),
      );
    });

    it('rejects an overlapping active grant inside the transaction', async () => {
      repository.findPractitionerById.mockResolvedValue({ verificationStatus: 'approved' } as any);
      repository.findActiveConsentMatch.mockResolvedValue({ id: 'existing-consent' } as any);

      await expect(service.grantConsent(mockUser, {
        granteeType: ConsentGranteeType.practitioner,
        granteeId: 'practitioner-1',
        dataType: ConsentDataType.all,
        purpose: ConsentPurpose.treatment,
        periodEnd: validFutureEnd,
      })).rejects.toMatchObject({ status: 409 });

      expect(repository.findActiveConsentMatch).toHaveBeenCalledWith(
        expect.objectContaining({ period: { start: expect.any(Date), end: new Date(validFutureEnd) } }),
        expect.objectContaining({ $executeRaw: expect.any(Function) }),
      );
      expect(repository.createConsentInTransaction).not.toHaveBeenCalled();
    });

    it('should successfully grant consent to an organization', async () => {
      repository.findOrganizationById.mockResolvedValue({
        id: 'org-1',
        name: 'National Hospital',
        typeCode: 'hospital',
        status: OrganizationStatus.verified,
      } as any);

      const createdConsent = {
        id: 'consent-2',
        patientId: 'patient-1',
        granteeType: ConsentGranteeType.organization,
        granteeId: 'org-1',
        dataType: ConsentDataType.vitals,
        purpose: ConsentPurpose.care_coordination,
        status: ConsentStatus.active,
        periodStart: new Date(),
        periodEnd: new Date(validFutureEnd),
      };

      repository.createConsentInTransaction.mockResolvedValue(createdConsent as any);

      const result = await service.grantConsent(mockUser, {
        granteeType: ConsentGranteeType.organization,
        granteeId: 'org-1',
        dataType: ConsentDataType.vitals,
        purpose: ConsentPurpose.care_coordination,
        periodEnd: validFutureEnd,
      });

      expect(result).toEqual(createdConsent);
      expect(repository.findOrganizationById).toHaveBeenCalledWith('org-1');
    });

    it('should reject grant if periodEnd is in the past', async () => {
      const pastEnd = new Date(Date.now() - 3600000).toISOString();

      await expect(
        service.grantConsent(mockUser, {
          granteeType: ConsentGranteeType.practitioner,
          granteeId: 'practitioner-1',
          dataType: ConsentDataType.all,
          purpose: ConsentPurpose.treatment,
          periodEnd: pastEnd,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject grant if periodEnd is earlier than periodStart', async () => {
      const start = new Date(Date.now() + 86400000 * 10).toISOString();
      const end = new Date(Date.now() + 86400000 * 5).toISOString();

      await expect(
        service.grantConsent(mockUser, {
          granteeType: ConsentGranteeType.practitioner,
          granteeId: 'practitioner-1',
          dataType: ConsentDataType.all,
          purpose: ConsentPurpose.treatment,
          periodStart: start,
          periodEnd: end,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject grant if target practitioner does not exist', async () => {
      repository.findPractitionerById.mockResolvedValue(null);

      await expect(
        service.grantConsent(mockUser, {
          granteeType: ConsentGranteeType.practitioner,
          granteeId: 'non-existent-doc',
          dataType: ConsentDataType.all,
          purpose: ConsentPurpose.treatment,
          periodEnd: validFutureEnd,
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('should reject grant if target organization does not exist', async () => {
      repository.findOrganizationById.mockResolvedValue(null);

      await expect(
        service.grantConsent(mockUser, {
          granteeType: ConsentGranteeType.organization,
          granteeId: 'non-existent-org',
          dataType: ConsentDataType.all,
          purpose: ConsentPurpose.treatment,
          periodEnd: validFutureEnd,
        }),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('withdrawConsent', () => {
    it('should withdraw active consent, trigger embedding purge, and record audit event', async () => {
      repository.findConsentById.mockResolvedValue({
        id: 'consent-1',
        patientId: 'patient-1',
        status: ConsentStatus.active,
      } as any);

      const withdrawnRecord = {
        id: 'consent-1',
        patientId: 'patient-1',
        status: ConsentStatus.withdrawn,
        withdrawnReason: 'Finished treatment',
      };

      repository.updateConsentInTransaction.mockResolvedValue(withdrawnRecord as any);
      repository.deletePatientEmbeddingsByConsentId.mockResolvedValue(3);

      const result = await service.withdrawConsent(mockUser, 'consent-1', {
        withdrawnReason: 'Finished treatment',
      });

      expect(result).toEqual(withdrawnRecord);
      expect(repository.deletePatientEmbeddingsByConsentId).toHaveBeenCalledWith(
        'consent-1',
        'patient-1',
        expect.any(Object),
      );
      expect(auditService.logInTransaction).toHaveBeenCalledWith(
        expect.anything(),
        expect.objectContaining({
          actionCode: 'CONSENT_WITHDRAWN',
          outcome: AuditOutcome.success,
        }),
      );
    });

    it('should throw NotFoundException if consent record does not exist', async () => {
      repository.findConsentById.mockResolvedValue(null);

      await expect(service.withdrawConsent(mockUser, 'missing-consent', {})).rejects.toThrow(
        NotFoundException,
      );
    });

    it('should throw ForbiddenException if consent belongs to a different patient', async () => {
      repository.findConsentById.mockResolvedValue({
        id: 'consent-1',
        patientId: 'different-patient',
        status: ConsentStatus.active,
      } as any);

      await expect(service.withdrawConsent(mockUser, 'consent-1', {})).rejects.toThrow(
        ForbiddenException,
      );
    });

    it('should throw BadRequestException if consent is already withdrawn', async () => {
      repository.findConsentById.mockResolvedValue({
        id: 'consent-1',
        patientId: 'patient-1',
        status: ConsentStatus.withdrawn,
      } as any);

      await expect(service.withdrawConsent(mockUser, 'consent-1', {})).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('listMyConsents', () => {
    it('should return paginated consents enriched with practitioner and org grantee details', async () => {
      repository.findMyConsents.mockResolvedValue({
        items: [
          {
            id: 'c-1',
            granteeType: ConsentGranteeType.practitioner,
            granteeId: 'practitioner-1',
            dataType: ConsentDataType.all,
            status: ConsentStatus.active,
          },
          {
            id: 'c-2',
            granteeType: ConsentGranteeType.organization,
            granteeId: 'org-1',
            dataType: ConsentDataType.labs,
            status: ConsentStatus.active,
          },
        ] as any,
        meta: { page: 1, limit: 20, total: 2, totalPages: 1 },
      });

      repository.findPractitionersByIds.mockResolvedValue([
        {
          id: 'practitioner-1',
          givenName: 'Tariq',
          familyName: 'Mahmood',
          registrationNumber: 'PMC-999',
          category: 'doctor',
        },
      ] as any);

      repository.findOrganizationsByIds.mockResolvedValue([
        {
          id: 'org-1',
          name: 'City Clinic',
          typeCode: 'clinic',
        },
      ] as any);

      const result = await service.listMyConsents(mockUser, { page: 1, limit: 20 });

      expect(result.items).toHaveLength(2);
      expect(result.items[0].grantee).toEqual({
        name: 'Dr. Tariq Mahmood',
        registrationNumber: 'PMC-999',
      });
      expect(result.items[1].grantee).toEqual({
        name: 'City Clinic',
        typeCode: 'clinic',
      });
      expect(result.meta.total).toBe(2);
    });
  });

  describe('listReceivedConsents', () => {
    it('should allow approved practitioner to view consents where they are the grantee', async () => {
      repository.findPractitionerByUserId.mockResolvedValue({
        id: 'practitioner-1',
        verificationStatus: 'approved',
      } as any);
      repository.findUserOrganizationMemberships.mockResolvedValue([]);
      repository.findReceivedConsents.mockResolvedValue({
        items: [{ id: 'c-1', patientId: 'patient-1' }] as any,
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });

      const result = await service.listReceivedConsents(mockPractitionerUser, {
        page: 1,
        limit: 20,
      });

      expect(repository.findReceivedConsents).toHaveBeenCalledWith(
        ConsentGranteeType.practitioner,
        ['practitioner-1'],
        expect.any(Object),
      );
      expect(result.items).toHaveLength(1);
    });

    it('should reject unapproved practitioner calling listReceivedConsents', async () => {
      repository.findPractitionerByUserId.mockResolvedValue({
        id: 'practitioner-pending',
        verificationStatus: 'pending',
      } as any);
      repository.findUserOrganizationMemberships.mockResolvedValue([]);

      await expect(
        service.listReceivedConsents(
          {
            id: 'user-pending-doc',
            roles: ['patient'],
            status: 'active',
          },
          { page: 1, limit: 20 },
        ),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should allow organization member to view facility received consents', async () => {
      const orgStaffUser: AuthenticatedUser = {
        id: 'user-staff-1',
        roles: ['doctor'],
        status: 'active',
      };

      repository.findPractitionerByUserId.mockResolvedValue(null);
      repository.findUserOrganizationMemberships.mockResolvedValue([
        { organizationId: 'org-1', staffRole: 'doctor' } as any,
      ]);

      repository.findReceivedConsents.mockResolvedValue({
        items: [{ id: 'c-org-1' }] as any,
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });

      const result = await service.listReceivedConsents(orgStaffUser, {
        organizationId: 'org-1',
      });

      expect(repository.findReceivedConsents).toHaveBeenCalledWith(
        ConsentGranteeType.organization,
        ['org-1'],
        expect.any(Object),
      );
      expect(result.items).toHaveLength(1);
    });

    it('should reject request if user queries organization they do not belong to', async () => {
      const orgStaffUser: AuthenticatedUser = {
        id: 'user-staff-1',
        roles: ['nurse'],
        status: 'active',
      };

      repository.findPractitionerByUserId.mockResolvedValue(null);
      repository.findUserOrganizationMemberships.mockResolvedValue([
        { organizationId: 'org-authorized' } as any,
      ]);

      await expect(
        service.listReceivedConsents(orgStaffUser, {
          organizationId: 'org-unauthorized',
        }),
      ).rejects.toThrow(ForbiddenException);
    });
  });

  describe('hasActiveConsent', () => {
    it('should return true and audit outcome granted when matching active consent exists', async () => {
      repository.findActiveConsentMatch.mockResolvedValue({
        id: 'consent-match-1',
        status: ConsentStatus.active,
      } as any);

      const result = await service.hasActiveConsent({
        patientId: 'patient-1',
        granteeType: ConsentGranteeType.practitioner,
        granteeId: 'practitioner-1',
        dataType: ConsentDataType.vitals,
        purpose: ConsentPurpose.treatment,
        actorUserId: 'doc-user-1',
      });

      expect(result).toBe(true);
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          actionCode: 'consent.check',
          outcome: AuditOutcome.granted,
        }),
      );
    });

    it('should return false and audit outcome denied when no matching consent exists', async () => {
      repository.findActiveConsentMatch.mockResolvedValue(null);

      const result = await service.hasActiveConsent({
        patientId: 'patient-1',
        granteeType: ConsentGranteeType.practitioner,
        granteeId: 'practitioner-1',
        dataType: ConsentDataType.mental_health,
        purpose: ConsentPurpose.treatment,
        actorUserId: 'doc-user-1',
      });

      expect(result).toBe(false);
      expect(auditService.log).toHaveBeenCalledWith(
        expect.objectContaining({
          actionCode: 'consent.check',
          outcome: AuditOutcome.denied,
        }),
      );
    });
  });

  describe('getAuthorizedPatientIds', () => {
    it('should return distinct patient IDs with active consent', async () => {
      repository.findAuthorizedPatientIds.mockResolvedValue(['patient-1', 'patient-2']);

      const result = await service.getAuthorizedPatientIds(
        ConsentGranteeType.organization,
        'org-1',
        ConsentDataType.vitals,
      );

      expect(result).toEqual(['patient-1', 'patient-2']);
      expect(repository.findAuthorizedPatientIds).toHaveBeenCalledWith({
        granteeType: ConsentGranteeType.organization,
        granteeId: 'org-1',
        dataType: ConsentDataType.vitals,
        purpose: undefined,
        accessType: ConsentAccessType.read,
      });
    });
  });

  describe('getPatientAccessLogs', () => {
    it('should return paginated audit logs for the authenticated patient', async () => {
      repository.findPatientAccessLogs.mockResolvedValue({
        items: [
          {
            id: 'log-1',
            actionCode: 'consent.grant',
            outcome: AuditOutcome.granted,
          },
        ] as any,
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });

      const result = await service.getPatientAccessLogs(mockUser, { page: 1, limit: 20 });

      expect(result.items).toHaveLength(1);
      expect(result.meta.total).toBe(1);
    });
  });
});
