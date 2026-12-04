import { Test, TestingModule } from '@nestjs/testing';
import { FhirService } from './fhir.service';
import { PhrRepository } from '../phr/phr.repository';
import { FhirRepository } from './fhir.repository';
import { HapiFhirClient } from './hapi-fhir.client';
import { ConsentService } from '../consent/consent.service';
import { ConsentRepository } from '../consent/consent.repository';
import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Gender, ObservationStatus, EncounterStatus, EncounterClass } from '@prisma/client';

describe('FhirService', () => {
  let service: FhirService;
  let mockPhrRepo: any;
  let mockFhirRepo: any;
  let mockHapiClient: any;
  let mockConsentService: any;
  let mockConsentRepo: any;

  beforeEach(async () => {
    mockPhrRepo = {
      findPatientByUserId: jest.fn(),
      findPatientById: jest.fn(),
      findEncounters: jest.fn().mockResolvedValue({ items: [] }),
      findObservations: jest.fn().mockResolvedValue({ items: [] }),
      findConditions: jest.fn().mockResolvedValue({ items: [] }),
      findAllergies: jest.fn().mockResolvedValue({ items: [] }),
      findMedicationStatements: jest.fn().mockResolvedValue({ items: [] }),
      findMedicationRequests: jest.fn().mockResolvedValue({ items: [] }),
      findDocumentReferences: jest.fn().mockResolvedValue({ items: [] }),
      findEncounterById: jest.fn(),
      findObservationById: jest.fn(),
      findConditionById: jest.fn(),
      findAllergyById: jest.fn(),
      findMedicationStatementById: jest.fn(),
      findMedicationRequestById: jest.fn(),
      findDocumentReferenceById: jest.fn(),
    };

    mockFhirRepo = {
      saveResource: jest.fn(),
      findLatestResource: jest.fn(),
    };

    mockHapiClient = {
      putResource: jest.fn(),
      getResource: jest.fn(),
      checkHealth: jest.fn(),
    };

    mockConsentService = {
      hasActiveConsent: jest.fn(),
    };

    mockConsentRepo = {
      findPractitionerByUserId: jest.fn().mockResolvedValue(null),
      findUserOrganizationMemberships: jest.fn().mockResolvedValue([]),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FhirService,
        { provide: PhrRepository, useValue: mockPhrRepo },
        { provide: FhirRepository, useValue: mockFhirRepo },
        { provide: HapiFhirClient, useValue: mockHapiClient },
        { provide: ConsentService, useValue: mockConsentService },
        { provide: ConsentRepository, useValue: mockConsentRepo },
      ],
    }).compile();

    service = module.get<FhirService>(FhirService);
  });

  describe('Consent & Access Gating', () => {
    it('should grant access immediately if caller is the patient themselves', async () => {
      const patientUser = { id: 'user-1', patientId: 'patient-123', roles: ['patient'] } as any;

      await expect(
        service.verifyClinicalAccess(patientUser, 'patient-123'),
      ).resolves.toBeUndefined();

      expect(mockConsentService.hasActiveConsent).not.toHaveBeenCalled();
    });

    it('should throw ForbiddenException if practitioner has NO active consent for patient', async () => {
      mockConsentRepo.findPractitionerByUserId.mockResolvedValue({
        id: 'doc-1',
        verificationStatus: 'approved',
      });
      const doctorUser = {
        id: 'doctor-user-1',
        practitionerId: 'doc-1',
        practitionerVerificationStatus: 'approved',
        roles: ['practitioner'],
      } as any;
      mockPhrRepo.findPatientByUserId.mockResolvedValue(null);
      mockConsentService.hasActiveConsent.mockResolvedValue(false);

      await expect(service.verifyClinicalAccess(doctorUser, 'patient-target')).rejects.toThrow(
        ForbiddenException,
      );

      expect(mockConsentService.hasActiveConsent).toHaveBeenCalled();
    });

    it('should grant access if practitioner has active consent', async () => {
      const doctorUser = {
        id: 'doctor-user-1',
        practitionerId: 'doc-1',
        practitionerVerificationStatus: 'approved',
        roles: ['practitioner'],
      } as any;
      mockPhrRepo.findPatientByUserId.mockResolvedValue(null);
      mockConsentService.hasActiveConsent.mockResolvedValue(true);

      await expect(
        service.verifyClinicalAccess(doctorUser, 'patient-target'),
      ).resolves.toBeUndefined();
    });
  });

  describe('exportPatientFhirBundle', () => {
    it('should export consented patient data as a valid FHIR Bundle', async () => {
      const patientUser = { id: 'u-1', patientId: 'p-1', roles: ['patient'] } as any;

      mockPhrRepo.findPatientById.mockResolvedValue({
        id: 'p-1',
        givenName: 'Ali',
        familyName: 'Raza',
        gender: Gender.male,
      });

      mockPhrRepo.findEncounters.mockResolvedValue({
        items: [
          {
            id: 'enc-1',
            patientId: 'p-1',
            organizationId: 'org-1',
            status: EncounterStatus.finished,
            encounterClass: EncounterClass.ambulatory,
            periodStart: new Date(),
          },
        ],
      });

      mockPhrRepo.findObservations.mockResolvedValue({
        items: [
          {
            id: 'obs-1',
            patientId: 'p-1',
            status: ObservationStatus.final,
            category: 'vital_signs',
            code: '8867-4',
            valueNumeric: 72,
            effectiveTime: new Date(),
          },
        ],
      });

      mockPhrRepo.findPatientByUserId.mockResolvedValue({ id: 'p-1' });
      mockPhrRepo.findConditions.mockResolvedValue({ items: [] });
      mockPhrRepo.findDocumentReferences.mockResolvedValue({ items: [] });

      const bundle = await service.exportPatientFhirBundle(patientUser, 'p-1');

      expect(bundle.resourceType).toBe('Bundle');
      expect(bundle.type).toBe('collection');
      expect(bundle.total).toBe(3); // 1 patient + 1 encounter + 1 observation
      expect(bundle.entry?.some((e) => e.resource?.resourceType === 'Patient')).toBe(true);
      expect(bundle.entry?.some((e) => e.resource?.resourceType === 'Encounter')).toBe(true);
      expect(bundle.entry?.some((e) => e.resource?.resourceType === 'Observation')).toBe(true);
    });

    it('should throw NotFoundException if patient does not exist', async () => {
      const patientUser = { id: 'u-1', patientId: 'p-nonexistent', roles: ['patient'] } as any;
      mockPhrRepo.findPatientByUserId.mockResolvedValue({ id: 'p-nonexistent' });
      mockPhrRepo.findPatientById.mockResolvedValue(null);

      await expect(service.exportPatientFhirBundle(patientUser, 'p-nonexistent')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('syncPatientToHapiFhir', () => {
    it('should send each resource to HAPI FHIR and record local audit', async () => {
      const patientUser = { id: 'u-1', patientId: 'p-1', roles: ['patient'] } as any;
      mockPhrRepo.findPatientByUserId.mockResolvedValue({ id: 'p-1' });

      mockPhrRepo.findPatientById.mockResolvedValue({
        id: 'p-1',
        givenName: 'Tariq',
        familyName: 'Aziz',
        gender: Gender.male,
      });
      mockPhrRepo.findEncounters.mockResolvedValue({ items: [] });
      mockPhrRepo.findObservations.mockResolvedValue({ items: [] });
      mockPhrRepo.findPatientByUserId.mockResolvedValue({ id: 'p-1' });
      mockPhrRepo.findConditions.mockResolvedValue({ items: [] });
      mockPhrRepo.findDocumentReferences.mockResolvedValue({ items: [] });

      mockHapiClient.putResource.mockResolvedValue({ resourceType: 'Patient', id: 'p-1' });
      mockFhirRepo.saveResource.mockResolvedValue({ id: 'audit-1' });

      const result = await service.syncPatientToHapiFhir(patientUser, 'p-1', 'org-1');

      expect(result.syncedCount).toBe(1);
      expect(result.errors).toHaveLength(0);
      expect(mockHapiClient.putResource).toHaveBeenCalledWith(
        expect.objectContaining({ resourceType: 'Patient', id: 'p-1' }),
      );
      expect(mockFhirRepo.saveResource).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: 'org-1',
          resourceType: 'Patient',
          resourceId: 'p-1',
          patientId: 'p-1',
        }),
      );
    });
  });
});
