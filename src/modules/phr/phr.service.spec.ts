import {
  BadRequestException,
  ForbiddenException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Readable } from 'stream';
import * as storage from '../../common/utils/private-object-stream';
import { PhrService } from './phr.service';
import { PhrRepository } from './phr.repository';
import { ConfigService } from '@nestjs/config';
import { ConsentService } from '../consent/consent.service';
import { ConsentRepository } from '../consent/consent.repository';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { SYSTEM_ORGANIZATION_ID } from 'src/database/constants';
import { ConsentAccessType, DocumentStatus, DocumentType, IdentifierType } from '@prisma/client';
import { CorrectableRecordType, CorrectionDecision } from './dto/record-correction.dto';

describe('PhrService', () => {
  let service: PhrService;
  let phrRepository: jest.Mocked<PhrRepository>;
  let configService: jest.Mocked<ConfigService>;
  let consentService: jest.Mocked<ConsentService>;
  let consentRepository: jest.Mocked<ConsentRepository>;

  const mockUser: AuthenticatedUser = {
    id: 'user-uuid-1',
    roles: ['patient'],
    status: 'active',
    patientId: 'patient-uuid-1',
  };

  const mockUserWithoutPatientId: AuthenticatedUser = {
    id: 'user-uuid-2',
    roles: ['patient'],
    status: 'active',
    patientId: null,
  };

  beforeEach(() => {
    phrRepository = {
      findPatientByUserId: jest.fn(),
      findPatientById: jest.fn().mockResolvedValue({
        id: 'patient-uuid-1',
        userId: mockUser.id,
        dob: null,
      }),
      isPatientIdentityLocked: jest.fn().mockResolvedValue(false),
      updatePatient: jest.fn(),
      createPatientIdentifier: jest.fn(),
      updatePatientIdentifier: jest.fn(),
      findPatientIdentifiers: jest.fn().mockResolvedValue([]),
      findPatientIdentifierByLookupHash: jest.fn().mockResolvedValue(null),
      findOrganizationById: jest.fn(),
      createEncounter: jest.fn(),
      findEncounters: jest.fn(),
      findEncounterById: jest.fn(),
      updateEncounter: jest.fn(),
      createObservation: jest.fn(),
      findObservations: jest.fn(),
      findObservationById: jest.fn(),
      updateObservation: jest.fn(),
      createCondition: jest.fn(),
      findConditions: jest.fn(),
      findConditionById: jest.fn(),
      updateCondition: jest.fn(),
      createMedicationRequest: jest.fn(),
      findMedicationRequests: jest.fn(),
      findMedicationRequestById: jest.fn(),
      updateMedicationRequest: jest.fn(),
      createMedicationStatement: jest.fn(),
      findMedicationStatements: jest.fn(),
      findMedicationStatementById: jest.fn(),
      updateMedicationStatement: jest.fn(),
      createMedicationDoseLog: jest.fn(),
      findMedicationDoseLogs: jest.fn(),
      createAllergy: jest.fn(),
      findAllergies: jest.fn(),
      findAllergyById: jest.fn(),
      updateAllergy: jest.fn(),
      createAllergyIntolerance: jest.fn(),
      findAllergyIntolerances: jest.fn(),
      findAllergyIntoleranceById: jest.fn(),
      updateAllergyIntolerance: jest.fn(),
      createDocumentReference: jest.fn(),
      findDocumentReferences: jest.fn(),
      findDocumentReferenceById: jest.fn(),
      updateDocumentReference: jest.fn(),
      findRecordVersions: jest.fn(),
      createCorrectionRequest: jest.fn(),
      findAuthoredCorrection: jest.fn(),
      findCorrectionRequests: jest.fn(),
      declineCorrection: jest.fn(),
    } as any;

    configService = {
      get: jest.fn((key: string) => {
        if (key === 'CLOUDFLARE_R2_BUCKET' || key === 'storage.bucket') return 'test-bucket';
        if (key === 'CLOUDFLARE_R2_ACCOUNT_ID') return 'test-account';
        if (key === 'CLOUDFLARE_R2_ACCESS_KEY_ID') return 'test-access-key';
        if (key === 'CLOUDFLARE_R2_SECRET_ACCESS_KEY') return 'test-secret';
        if (key === 'app.security.cnicEncryptionKey') return '12345678901234567890123456789012';
        if (key === 'app.security.cnicHmacSecret') return 'test_cnic_secret_32_characters_long!';
        return null;
      }),
    } as any;

    consentService = {
      hasActiveConsent: jest.fn().mockResolvedValue(true),
      getAuthorizedPatientIds: jest.fn().mockResolvedValue([]),
    } as any;

    consentRepository = {
      findPractitionerByUserId: jest.fn().mockResolvedValue({
        id: 'practitioner-uuid-1',
        verificationStatus: 'approved',
      }),
      findUserOrganizationMemberships: jest.fn().mockResolvedValue([]),
    } as any;

    service = new PhrService(phrRepository, configService, consentService, consentRepository);
    if ((service as any).s3Client) {
      (service as any).s3Client = { send: jest.fn().mockResolvedValue({}) };
    }
  });

  describe('provider record corrections', () => {
    const author: AuthenticatedUser = {
      id: 'author-1',
      roles: ['practitioner'],
      status: 'active',
    };
    const record = {
      id: 'document-1',
      patientId: mockUser.patientId!,
      organizationId: 'org-1',
      uploadedByUserId: author.id,
      status: DocumentStatus.current,
      updatedAt: new Date('2026-12-09T12:00:00Z'),
    };
    const pending = {
      id: 'request-1',
      recordType: CorrectableRecordType.document_reference,
      recordId: record.id,
      patientId: record.patientId,
      requestedByUserId: mockUser.id,
      authorUserId: author.id,
      status: 'pending',
    };

    beforeEach(() => {
      phrRepository.findDocumentReferenceById.mockResolvedValue(record as any);
      phrRepository.findAuthoredCorrection.mockResolvedValue(pending as any);
    });

    it('routes a patient request to the recorded author and does not accept an author ID', async () => {
      await service.requestRecordCorrection(mockUser, CorrectableRecordType.document_reference, record.id, {
        reason: 'Please correct the report title.',
      });
      expect(phrRepository.createCorrectionRequest).toHaveBeenCalledWith(
        expect.objectContaining({ patientId: mockUser.patientId, userId: mockUser.id }),
        expect.objectContaining({ authorUserId: author.id, recordId: record.id }),
      );
    });

    it('rejects a request against a different patient even if a repository returns it', async () => {
      phrRepository.findDocumentReferenceById.mockResolvedValue({
        ...record, patientId: 'other-patient',
      } as any);
      await expect(service.requestRecordCorrection(mockUser, CorrectableRecordType.document_reference, record.id, {
        reason: 'Incorrect title.',
      })).rejects.toBeInstanceOf(NotFoundException);
      expect(phrRepository.createCorrectionRequest).not.toHaveBeenCalled();
    });

    it('blocks other practitioners and a recorded author without current treatment consent', async () => {
      const review = { decision: CorrectionDecision.decline, note: 'The title is accurate.' };
      await expect(service.reviewRecordCorrection({ ...author, id: 'other-user' }, pending.id, review))
        .rejects.toBeInstanceOf(ForbiddenException);
      consentService.hasActiveConsent.mockResolvedValue(false);
      await expect(service.reviewRecordCorrection(author, pending.id, review))
        .rejects.toBeInstanceOf(ForbiddenException);
      expect(phrRepository.declineCorrection).not.toHaveBeenCalled();
    });

    it('limits the author inbox to requests whose treatment consent is still active', async () => {
      phrRepository.findCorrectionRequests.mockResolvedValue([pending as any]);
      consentService.hasActiveConsent.mockResolvedValue(false);
      await expect(service.listRecordCorrections(author)).resolves.toEqual({
        data: [],
        meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
      });
      await expect(service.listRecordCorrections(mockUser)).resolves.toEqual({
        data: [pending],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });
    });

    it('allows the author to decline with a note while leaving the clinical record untouched', async () => {
      const note = 'The issued report has the original title.';
      await service.reviewRecordCorrection(author, pending.id, {
        decision: CorrectionDecision.decline,
        note,
      });
      expect(consentService.hasActiveConsent).toHaveBeenCalledWith(
        expect.objectContaining({ accessType: ConsentAccessType.write, bypassCache: true }),
      );
      expect(phrRepository.declineCorrection).toHaveBeenCalledWith(
        expect.objectContaining({ userId: author.id }), pending, note,
      );
      expect(phrRepository.updateDocumentReference).not.toHaveBeenCalled();
    });

    it('amends the document title through the same versioned update used by the patient flow', async () => {
      phrRepository.updateDocumentReference.mockResolvedValue({ ...record, title: 'Corrected' } as any);
      await expect(service.reviewRecordCorrection(author, pending.id, {
        decision: CorrectionDecision.amend,
        note: 'Correcting the displayed title.',
        changes: { title: 'Corrected' },
      })).resolves.toEqual({ id: pending.id, status: 'approved' });
      expect(phrRepository.updateDocumentReference).toHaveBeenCalledWith(
        record.id,
        { title: 'Corrected' },
        expect.objectContaining({ recordCorrectionRequestId: pending.id }),
        expect.objectContaining({
          actorUserId: author.id,
          correctionRequestId: pending.id,
          changeStatus: 'amended',
          expectedUpdatedAt: record.updatedAt,
        }),
      );
    });

    it('rejects identity or ownership fields in a clinical amendment', async () => {
      await expect(service.reviewRecordCorrection(author, pending.id, {
        decision: CorrectionDecision.amend,
        note: 'Incorrect title.',
        changes: { patientId: 'other-patient' },
      })).rejects.toBeInstanceOf(BadRequestException);
      expect(phrRepository.updateDocumentReference).not.toHaveBeenCalled();
    });
  });

  describe('resolvePatientContext', () => {
    it('should return patientId directly if present in AuthenticatedUser', async () => {
      const { patientId } = await service.resolvePatientContext(mockUser);
      expect(patientId).toBe('patient-uuid-1');
      expect(phrRepository.findPatientByUserId).not.toHaveBeenCalled();
    });

    it('should query repository if patientId is null in AuthenticatedUser', async () => {
      phrRepository.findPatientByUserId.mockResolvedValue({ id: 'patient-uuid-2' } as any);

      const { patientId } = await service.resolvePatientContext(mockUserWithoutPatientId);
      expect(patientId).toBe('patient-uuid-2');
      expect(phrRepository.findPatientByUserId).toHaveBeenCalledWith('user-uuid-2');
    });

    it('should throw NotFoundException if user has no associated patient profile', async () => {
      phrRepository.findPatientByUserId.mockResolvedValue(null);

      await expect(service.resolvePatientContext(mockUserWithoutPatientId)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('Patient Profile & Identifiers', () => {
    it('should fetch patient profile with RLS context', async () => {
      const mockProfile = { id: 'patient-uuid-1', givenName: 'Ali', familyName: 'Khan' };
      phrRepository.findPatientById.mockResolvedValue(mockProfile as any);

      const result = await service.getProfile(mockUser);
      expect(result).toEqual(mockProfile);
      expect(phrRepository.findPatientById).toHaveBeenCalledWith(
        'patient-uuid-1',
        expect.objectContaining({
          userId: 'user-uuid-1',
          patientId: 'patient-uuid-1',
        }),
      );
    });

    it('should update patient profile', async () => {
      const updateDto = { bloodType: 'O+' as any };
      const updatedProfile = { id: 'patient-uuid-1', bloodType: 'O+' };
      phrRepository.updatePatient.mockResolvedValue(updatedProfile as any);

      const result = await service.updateProfile(mockUser, updateDto);
      expect(result).toEqual(updatedProfile);
      expect(phrRepository.updatePatient).toHaveBeenCalledWith(
        'patient-uuid-1',
        expect.objectContaining({ bloodType: 'O+' }),
        expect.objectContaining({
          userId: 'user-uuid-1',
          patientId: 'patient-uuid-1',
        }),
      );
    });

    it('rejects demographic edits after identity fields are locked', async () => {
      phrRepository.isPatientIdentityLocked.mockResolvedValue(true);

      await expect(
        service.updateProfile(mockUser, { givenName: 'New name' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(phrRepository.updatePatient).not.toHaveBeenCalled();
    });

    it('should encrypt CNIC and store lookup hash when creating a cnic identifier', async () => {
      const dto = {
        system: 'https://nadra.gov.pk/cnic',
        value: '42201-1234567-1',
        idType: IdentifierType.cnic_hash,
      };
      phrRepository.createPatientIdentifier.mockResolvedValue({
        id: 'id-1',
        system: dto.system,
        value: 'mock-hash',
        idType: IdentifierType.cnic,
      } as any);

      await service.addIdentifier(mockUser, dto);

      expect(phrRepository.createPatientIdentifier).toHaveBeenCalledWith(
        expect.objectContaining({
          patientId: 'patient-uuid-1',
          idType: IdentifierType.cnic,
          value: expect.stringMatching(/^v1:[0-9a-f]{24}:[0-9a-f]{32}:[0-9a-f]+$/),
          lookupHash: expect.any(String),
        }),
        expect.anything(),
      );
    });

    it('should mask CNIC when listing identifiers', async () => {
      const { encryptCnic } = await import('../../common/utils/cnic-crypto.util');
      const validEncrypted = encryptCnic('4220112345671', '12345678901234567890123456789012');

      phrRepository.findPatientIdentifiers.mockResolvedValue([
        {
          id: 'id-1',
          idType: IdentifierType.cnic,
          system: 'PK-CNIC',
          value: validEncrypted,
        },
        {
          id: 'id-legacy',
          idType: IdentifierType.cnic_hash,
          system: 'PK-CNIC',
          value: '7276553b16bed447ada19d2d357b7b72a87524ec2e72d57bb387f8d80df77b06',
        },
      ] as any);

      const list = await service.listIdentifiers(mockUser);
      expect(list[0].value).toBe('*****-*******-1');
      expect((list[0] as any).maskedValue).toBe('*****-*******-1');
      expect(list[1].value).toBe('[Legacy Hash - Re-verification Required]');
    });
  });

  describe('Encounters', () => {
    it('should enforce periodEnd >= periodStart', async () => {
      const invalidEncounterDto = {
        status: 'finished' as any,
        class: 'AMB' as any,
        periodStart: '2026-03-10T12:00:00Z',
        periodEnd: '2026-03-09T12:00:00Z', // Before start
      };

      await expect(service.createEncounter(mockUser, invalidEncounterDto)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should create encounter successfully when period is valid', async () => {
      const validDto = {
        status: 'in_progress' as any,
        class: 'AMB' as any,
        periodStart: '2026-03-10T10:00:00Z',
      };
      const created = { id: 'enc-1', ...validDto };
      phrRepository.createEncounter.mockResolvedValue(created as any);

      const result = await service.createEncounter(mockUser, validDto);
      expect(result).toEqual(created);
      expect(phrRepository.createEncounter).toHaveBeenCalledWith(
        expect.objectContaining({
          patientId: 'patient-uuid-1',
          organizationId: SYSTEM_ORGANIZATION_ID,
        }),
        expect.anything(),
      );
    });
  });

  describe('Observations', () => {
    it('should reject observation creation if no valueNumeric, valueString, or components', async () => {
      const invalidObsDto = {
        code: '8867-4',
        codeSystem: 'http://loinc.org',
        codeDisplay: 'Heart rate',
        category: 'vital_signs' as any,
      };

      await expect(service.createObservation(mockUser, invalidObsDto)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should create observation with valueNumeric', async () => {
      const validObsDto = {
        code: '8867-4',
        codeSystem: 'http://loinc.org',
        codeDisplay: 'Heart rate',
        category: 'vital_signs' as any,
        valueNumeric: 72,
        unit: '/min',
        unitCode: '/min',
      };
      const createdObs = { id: 'obs-1', ...validObsDto };
      phrRepository.createObservation.mockResolvedValue(createdObs as any);

      const result = await service.createObservation(mockUser, validObsDto);
      expect(result).toEqual(createdObs);
    });

    it.each([
      ['editing', { valueNumeric: 37.4 }, { valueNumeric: 37.4, unit: 'Cel', unitCode: 'Cel' }, 'edited'],
      ['soft removal', { isActive: false }, { isActive: false, status: 'entered_in_error' }, 'entered-in-error'],
    ] as const)('accepts a stored UCUM Celsius observation during %s', async (_case, changes, expected, changeStatus) => {
      const temperature = {
        id: 'obs-1',
        patientId: mockUser.patientId,
        organizationId: SYSTEM_ORGANIZATION_ID,
        recordedByUserId: mockUser.id,
        createdAt: new Date(),
        effectiveTime: new Date(),
        isActive: true,
        category: 'vital-signs',
        code: '8310-5',
        valueNumeric: 37,
        unit: 'Cel',
        unitCode: 'Cel',
      };
      phrRepository.findObservationById.mockResolvedValue(temperature as any);
      phrRepository.updateObservation.mockImplementation(
        async (_id, data) => ({ ...temperature, ...data }) as any,
      );

      await expect(service.updateObservation(mockUser, temperature.id, changes)).resolves.toMatchObject(expected);
      expect(phrRepository.updateObservation).toHaveBeenCalledWith(
        temperature.id,
        expect.objectContaining(expected),
        expect.anything(),
        expect.objectContaining({ changeStatus }),
      );
    });

    it('should soft-delete observation by updating isActive to false', async () => {
      phrRepository.findObservationById.mockResolvedValue({
        id: 'obs-1',
        patientId: 'patient-uuid-1',
        organizationId: SYSTEM_ORGANIZATION_ID,
        recordedByUserId: mockUser.id,
        createdAt: new Date(),
        isActive: true,
        category: 'vital-signs',
        code: '8867-4',
        valueNumeric: 72,
        unit: '/min',
        unitCode: '/min',
        effectiveTime: new Date(),
      } as any);
      phrRepository.updateObservation.mockResolvedValue({ id: 'obs-1', isActive: false } as any);

      const result = await service.updateObservation(mockUser, 'obs-1', { isActive: false });
      expect(result.isActive).toBe(false);
      expect(phrRepository.updateObservation).toHaveBeenCalledWith(
        'obs-1',
        expect.objectContaining({ isActive: false }),
        expect.anything(),
        expect.objectContaining({ changeStatus: 'entered-in-error' }),
      );
    });
  });

  describe('Conditions', () => {
    it('should create condition with patientId and system organization', async () => {
      const dto = {
        code: '73211009',
        codeSystem: 'http://snomed.info/sct',
        codeDisplay: 'Diabetes mellitus',
        clinicalStatus: 'active' as any,
      };
      const created = { id: 'cond-1', ...dto };
      phrRepository.createCondition.mockResolvedValue(created as any);

      const result = await service.createCondition(mockUser, dto);
      expect(result).toEqual(created);
      expect(phrRepository.createCondition).toHaveBeenCalledWith(
        expect.objectContaining({
          patientId: 'patient-uuid-1',
          organizationId: SYSTEM_ORGANIZATION_ID,
        }),
        expect.anything(),
      );
    });
  });

  describe('Documents & File Upload Security', () => {
    it('should reject file upload if no file is provided', async () => {
      await expect(
        service.uploadDocument(mockUser, null as any, { docType: DocumentType.lab_report }),
      ).rejects.toThrow(BadRequestException);
    });

    describe('Patient-entered record lifecycle', () => {
      const patientDocument = {
        id: 'doc-1',
        patientId: 'patient-uuid-1',
        organizationId: SYSTEM_ORGANIZATION_ID,
        uploadedByUserId: mockUser.id,
        createdAt: new Date(),
        status: DocumentStatus.current,
        description: 'Original title',
      };

      beforeEach(() => {
        phrRepository.findPatientById.mockResolvedValue({ userId: mockUser.id } as any);
        phrRepository.findDocumentReferenceById.mockResolvedValue(patientDocument as any);
        phrRepository.updateDocumentReference.mockImplementation(
          async (_id, data) => ({ ...patientDocument, ...data }) as any,
        );
      });

      it('versions patient edits inside the 24-hour window', async () => {
        await service.updateDocument(mockUser, patientDocument.id, {
          description: 'Corrected title',
        });

        expect(phrRepository.updateDocumentReference).toHaveBeenCalledWith(
          patientDocument.id,
          { description: 'Corrected title' },
          expect.objectContaining({ patientId: patientDocument.patientId }),
          expect.objectContaining({
            actorUserId: mockUser.id,
            changeStatus: 'edited',
            reason: null,
          }),
        );
      });

      it('requires a reason to amend after the edit window', async () => {
        phrRepository.findDocumentReferenceById.mockResolvedValueOnce({
          ...patientDocument,
          createdAt: new Date(Date.now() - 25 * 60 * 60 * 1000),
        } as any);

        await expect(
          service.updateDocument(mockUser, patientDocument.id, { description: 'Amended title' }),
        ).rejects.toThrow(BadRequestException);
        expect(phrRepository.updateDocumentReference).not.toHaveBeenCalled();
      });

      it('records removal as entered-in-error without hard deleting the document', async () => {
        await service.updateDocument(mockUser, patientDocument.id, {
          status: DocumentStatus.entered_in_error,
        });

        expect(phrRepository.updateDocumentReference).toHaveBeenCalledWith(
          patientDocument.id,
          { status: DocumentStatus.entered_in_error },
          expect.anything(),
          expect.objectContaining({ changeStatus: 'entered-in-error' }),
        );
      });

      it('does not allow patients to change practitioner-entered documents', async () => {
        phrRepository.findDocumentReferenceById.mockResolvedValueOnce({
          ...patientDocument,
          uploadedByUserId: 'another-user',
        } as any);

        await expect(
          service.updateDocument(mockUser, patientDocument.id, { description: 'Changed' }),
        ).rejects.toThrow(ForbiddenException);
        expect(phrRepository.updateDocumentReference).not.toHaveBeenCalled();
      });

      it('returns version history to the owning patient', async () => {
        const history = [{ version: 1, changeStatus: 'edited', reason: null }];
        phrRepository.findConditionById.mockResolvedValue({
          id: 'condition-1',
          patientId: mockUser.patientId,
        } as any);
        phrRepository.findRecordVersions.mockResolvedValue(history as any);

        await expect(
          service.getRecordHistory(mockUser, 'condition', 'condition-1'),
        ).resolves.toEqual({
          data: history,
          meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
        });
        expect(phrRepository.findRecordVersions).toHaveBeenCalledWith(
          mockUser.patientId,
          'condition',
          'condition-1',
          expect.objectContaining({ patientId: mockUser.patientId }),
        );
      });

      it('denies clinician history access without active category consent', async () => {
        const practitionerUser: AuthenticatedUser = {
          id: 'doctor-user-1',
          roles: ['practitioner'],
          status: 'active',
          practitionerId: 'practitioner-uuid-1',
          practitionerVerificationStatus: 'approved',
        };
        phrRepository.findConditionById.mockResolvedValue({
          id: 'condition-1',
          patientId: 'patient-uuid-1',
        } as any);
        consentService.hasActiveConsent.mockResolvedValue(false);

        await expect(
          service.getRecordHistory(practitionerUser, 'condition', 'condition-1'),
        ).rejects.toThrow(ForbiddenException);
        expect(phrRepository.findRecordVersions).not.toHaveBeenCalled();
      });
    });

    it('should reject file upload if file has SVG extension or mime type', async () => {
      const mockSvgFile: any = {
        originalname: 'evil.svg',
        mimetype: 'image/svg+xml',
        size: 1024,
        buffer: Buffer.from('<svg></svg>'),
      };

      await expect(
        service.uploadDocument(mockUser, mockSvgFile, { docType: DocumentType.lab_report }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject file upload if size exceeds 5MB limit', async () => {
      const largeFile: any = {
        originalname: 'report.pdf',
        mimetype: 'application/pdf',
        size: 6 * 1024 * 1024, // 6MB
        buffer: Buffer.alloc(6 * 1024 * 1024),
      };

      await expect(
        service.uploadDocument(mockUser, largeFile, { docType: DocumentType.lab_report }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should successfully upload valid PDF with magic bytes', async () => {
      const validPdfBuffer = Buffer.concat([
        Buffer.from('%PDF-1.4\n'),
        Buffer.from('sample pdf content'),
      ]);
      const validPdfFile: any = {
        originalname: 'lab_report.pdf',
        mimetype: 'application/pdf',
        size: validPdfBuffer.length,
        buffer: validPdfBuffer,
      };

      const mockDocRef = {
        id: 'doc-1',
        patientId: 'patient-uuid-1',
        fileKey: 'clinical-documents/patient-uuid-1/test.pdf',
        docType: DocumentType.lab_report,
        mimeType: 'application/pdf',
        fileSize: validPdfBuffer.length,
      };
      phrRepository.createDocumentReference.mockResolvedValue(mockDocRef as any);

      const result = await service.uploadDocument(mockUser, validPdfFile, {
        docType: DocumentType.lab_report,
        description: 'Lab Report',
      });

      expect(result).toMatchObject({
        id: 'doc-1',
        docType: DocumentType.lab_report,
        downloadUrl: '/v1/phr/documents/doc-1/download',
      });
      expect((result as any).fileKey).toBeUndefined();
      expect(phrRepository.createDocumentReference).toHaveBeenCalledWith(
        expect.objectContaining({
          patientId: 'patient-uuid-1',
          docType: DocumentType.lab_report,
          fileKey: expect.stringMatching(/^clinical-documents\/patient-uuid-1\/\d+-[a-f0-9-]{36}$/),
          checksumSha256: expect.any(String),
        }),
        expect.anything(),
      );
    });

    it('should stream authorized patient document binary and sanitize response metadata', async () => {
      const pdfBytes = Buffer.from('%PDF-1.5\nstream content');
      const storedDoc = {
        id: 'doc-1',
        patientId: 'patient-uuid-1',
        fileKey: 'clinical-documents/patient-uuid-1/cbc.pdf',
        fileName: 'cbc.pdf',
        contentType: 'application/pdf',
        sizeBytes: pdfBytes.length,
      };
      phrRepository.findDocumentReferenceById.mockResolvedValueOnce(storedDoc as any);
      (service as any).s3Client = {};
      const stream = jest.spyOn(storage, 'streamPrivateObject').mockResolvedValueOnce(Readable.from(pdfBytes));

      const streamed = await service.downloadDocument(mockUser, 'doc-1', '127.0.0.1');
      expect(streamed.contentType).toBe('application/pdf');
      expect(streamed.fileName).toBe('cbc.pdf');
      expect(stream).toHaveBeenCalledWith(expect.anything(), expect.any(String), storedDoc.fileKey);
      stream.mockRestore();

      phrRepository.findDocumentReferences.mockResolvedValueOnce({
        items: [storedDoc as any],
        meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
      });
      const listed = await service.listDocuments(mockUser, {} as any);
      expect((listed.items[0] as any).fileKey).toBeUndefined();
      expect((listed.items[0] as any).downloadUrl).toBe('/v1/phr/documents/doc-1/download');
    });

    it('should reject download when S3 is unconfigured, object is missing, storage errors, or MIME is unsafe', async () => {
      const storedDoc = {
        id: 'doc-1',
        patientId: 'patient-uuid-1',
        fileKey: 'clinical-documents/patient-uuid-1/cbc.pdf',
        fileName: 'cbc.pdf',
        contentType: 'application/pdf',
      };

      phrRepository.findDocumentReferenceById.mockResolvedValueOnce({
        ...storedDoc,
        contentType: 'image/svg+xml',
      } as any);
      await expect(service.downloadDocument(mockUser, 'doc-1')).rejects.toThrow(
        BadRequestException,
      );

      phrRepository.findDocumentReferenceById.mockResolvedValueOnce(storedDoc as any);
      (service as any).s3Client = null;
      await expect(service.downloadDocument(mockUser, 'doc-1')).rejects.toThrow(
        ServiceUnavailableException,
      );

      phrRepository.findDocumentReferenceById.mockResolvedValueOnce(storedDoc as any);
      (service as any).s3Client = {};
      const stream = jest.spyOn(storage, 'streamPrivateObject')
        .mockRejectedValueOnce(new NotFoundException())
        .mockRejectedValueOnce(new ServiceUnavailableException());
      await expect(service.downloadDocument(mockUser, 'doc-1')).rejects.toThrow(NotFoundException);

      phrRepository.findDocumentReferenceById.mockResolvedValueOnce(storedDoc as any);
      await expect(service.downloadDocument(mockUser, 'doc-1')).rejects.toThrow(
        ServiceUnavailableException,
      );
      stream.mockRestore();
    });
  });

  describe('Consent Verification & Clinical Access Gating', () => {
    const practitionerUser: AuthenticatedUser = {
      id: 'doctor-user-1',
      roles: ['practitioner'],
      status: 'active',
      practitionerId: 'practitioner-uuid-1',
      practitionerVerificationStatus: 'approved',
    };

    it('should allow practitioner to list patient encounters when active consent exists', async () => {
      consentService.hasActiveConsent.mockResolvedValueOnce(true);
      phrRepository.findEncounters.mockResolvedValueOnce({
        items: [],
        meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
      });

      const result = await service.listEncounters(practitionerUser, {
        patientId: 'patient-uuid-1',
      });
      expect(result).toBeDefined();
      expect(consentService.hasActiveConsent).toHaveBeenCalledWith(
        expect.objectContaining({
          patientId: 'patient-uuid-1',
          granteeId: 'practitioner-uuid-1',
          actorUserId: 'doctor-user-1',
        }),
      );
    });

    it('should throw ForbiddenException if practitioner has no active consent', async () => {
      consentService.hasActiveConsent.mockResolvedValueOnce(false);

      await expect(
        service.listEncounters(practitionerUser, { patientId: 'patient-uuid-1' }),
      ).rejects.toThrow(ForbiddenException);
    });

    it('should allow patient to access their own encounters without invoking consent check', async () => {
      phrRepository.findEncounters.mockResolvedValueOnce({
        items: [],
        meta: { page: 1, limit: 20, total: 0, totalPages: 1 },
      });

      await service.listEncounters(mockUser, {});
      expect(consentService.hasActiveConsent).not.toHaveBeenCalled();
    });

    it('should reject single encounter access if practitioner lacks active consent', async () => {
      phrRepository.findEncounterById.mockResolvedValueOnce({
        id: 'encounter-1',
        patientId: 'patient-uuid-1',
      } as any);
      consentService.hasActiveConsent.mockResolvedValueOnce(false);

      await expect(service.getEncounter(practitionerUser, 'encounter-1')).rejects.toThrow(
        ForbiddenException,
      );
    });
  });

  describe('S2-02 & S2-07 Organization Attribution and Clinical Terminology', () => {
    const spoofedOrgId = '99999999-9999-4999-8999-999999999999';

    it('forces SYSTEM_ORGANIZATION_ID on all patient-role clinical creates even if dto.organizationId is supplied', async () => {
      phrRepository.createObservation.mockResolvedValue({ id: 'obs-1' } as any);
      phrRepository.createCondition.mockResolvedValue({ id: 'cond-1' } as any);
      phrRepository.createMedicationStatement.mockResolvedValue({ id: 'med-1' } as any);
      phrRepository.createAllergy.mockResolvedValue({ id: 'allergy-1' } as any);
      phrRepository.createDocumentReference.mockResolvedValue({ id: 'doc-1' } as any);
      phrRepository.createPatientIdentifier.mockResolvedValue({ id: 'ident-1' } as any);

      await service.createObservation(mockUser, {
        category: 'vital-signs',
        code: '8867-4',
        codeSystem: 'http://loinc.org',
        unit: '/min',
        unitCode: '/min',
        valueNumeric: 72,
        organizationId: spoofedOrgId,
      } as any);
      expect(phrRepository.createObservation).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: SYSTEM_ORGANIZATION_ID,
          codeSystem: 'http://loinc.org',
          unitCode: '/min',
        }),
        expect.anything(),
      );

      await service.createCondition(mockUser, {
        code: 'I10',
        clinicalStatus: 'active' as any,
        organizationId: spoofedOrgId,
      } as any);
      expect(phrRepository.createCondition).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: SYSTEM_ORGANIZATION_ID }),
        expect.anything(),
      );

      await service.createMedicationStatement(mockUser, {
        code: '197361',
        codeDisplay: 'Metformin',
        status: 'active' as any,
        organizationId: spoofedOrgId,
      } as any);
      expect(phrRepository.createMedicationStatement).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: SYSTEM_ORGANIZATION_ID }),
        expect.anything(),
      );

      await service.createAllergy(mockUser, {
        substanceCode: '70618',
        substanceDisplay: 'Penicillin',
        category: 'medication' as any,
        type: 'allergy' as any,
        criticality: 'high' as any,
        verificationStatus: 'unconfirmed' as any,
        organizationId: spoofedOrgId,
      } as any);
      expect(phrRepository.createAllergy).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: SYSTEM_ORGANIZATION_ID,
          category: 'medication',
          type: 'allergy',
          criticality: 'high',
          verificationStatus: 'unconfirmed',
        }),
        expect.anything(),
      );

      const validPdf = {
        originalname: 'lab.pdf',
        mimetype: 'application/pdf',
        size: 10,
        buffer: Buffer.from('%PDF-1.4\n'),
      };
      await service.uploadDocument(mockUser, validPdf, {
        docType: DocumentType.lab_report,
        organizationId: spoofedOrgId,
      } as any);
      expect(phrRepository.createDocumentReference).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: SYSTEM_ORGANIZATION_ID }),
        expect.anything(),
      );

      await service.addIdentifier(mockUser, {
        idType: IdentifierType.passport,
        system: 'passport',
        value: 'AB1234567',
        issuingCountry: 'US',
        organizationId: spoofedOrgId,
      });
      expect(phrRepository.createPatientIdentifier).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: SYSTEM_ORGANIZATION_ID }),
        expect.anything(),
      );
    });

    it('allows hospital_mrn identifier to reference an active verified organization stored unverified, and rejects missing/inactive orgs', async () => {
      phrRepository.findOrganizationById.mockResolvedValueOnce(null);
      await expect(
        service.addIdentifier(mockUser, {
          idType: IdentifierType.hospital_mrn,
          system: 'mrn',
          value: 'MRN-001',
          organizationId: spoofedOrgId,
        }),
      ).rejects.toThrow(NotFoundException);

      phrRepository.findOrganizationById.mockResolvedValueOnce({
        id: spoofedOrgId,
        name: 'Pending Clinic',
        status: 'pending',
      });
      await expect(
        service.addIdentifier(mockUser, {
          idType: IdentifierType.hospital_mrn,
          system: 'mrn',
          value: 'MRN-001',
          organizationId: spoofedOrgId,
        }),
      ).rejects.toThrow(BadRequestException);

      phrRepository.findOrganizationById.mockResolvedValueOnce({
        id: spoofedOrgId,
        name: 'Verified Hospital',
        status: 'verified',
      });
      phrRepository.createPatientIdentifier.mockResolvedValueOnce({ id: 'mrn-1' } as any);

      await service.addIdentifier(mockUser, {
        idType: IdentifierType.hospital_mrn,
        system: 'mrn',
        value: 'MRN-001',
        organizationId: spoofedOrgId,
      });

      expect(phrRepository.createPatientIdentifier).toHaveBeenCalledWith(
        expect.objectContaining({
          organizationId: spoofedOrgId,
          verifiedStatus: 'unverified',
          verifiedAt: null,
        }),
        expect.anything(),
      );
    });
  });

  describe('Medication Dose Logs (FR-022)', () => {
    it('logs a dose for an owned medication statement and computes 7-day & 30-day adherence', async () => {
      const stmtId = 'stmt-uuid-1';
      phrRepository.findMedicationStatementById.mockResolvedValue({
        id: stmtId,
        patientId: 'patient-uuid-1',
        status: 'active',
      } as any);
      phrRepository.createMedicationDoseLog.mockResolvedValue({
        id: 'dose-1',
        patientId: 'patient-uuid-1',
        medicationStatementId: stmtId,
        status: 'taken',
        scheduledAt: new Date('2026-12-22T09:00:00.000Z'),
      } as any);

      const created = await service.logMedicationDose(mockUser, stmtId, {
        status: 'taken' as any,
        scheduledAt: '2026-12-22T09:00:00.000Z',
      });
      expect(created.id).toBe('dose-1');
      expect(phrRepository.createMedicationDoseLog).toHaveBeenCalledWith(
        expect.objectContaining({
          patientId: 'patient-uuid-1',
          medicationStatementId: stmtId,
          status: 'taken',
        }),
        expect.objectContaining({ userId: mockUser.id, patientId: 'patient-uuid-1' }),
      );

      const now = Date.now();
      phrRepository.findMedicationDoseLogs.mockResolvedValue([
        { id: 'd1', status: 'taken', scheduledAt: new Date(now - 2 * 86400_000) },
        { id: 'd2', status: 'missed', scheduledAt: new Date(now - 3 * 86400_000) },
        { id: 'd3', status: 'taken', scheduledAt: new Date(now - 15 * 86400_000) },
      ] as any);

      const summary = await service.listMedicationDoseLogs(mockUser, stmtId);
      expect(summary.adherence.last7Days).toEqual({
        days: 7,
        total: 2,
        taken: 1,
        missed: 1,
        skipped: 0,
        adherenceRate: 50,
      });
      expect(summary.adherence.last30Days).toEqual({
        days: 30,
        total: 3,
        taken: 2,
        missed: 1,
        skipped: 0,
        adherenceRate: 66.7,
      });
    });

    it('rejects dose logging for another patient or missing medication statement', async () => {
      phrRepository.findMedicationStatementById.mockResolvedValueOnce(null);

      await expect(
        service.logMedicationDose(mockUser, 'missing-stmt', {
          status: 'taken' as any,
          scheduledAt: '2026-12-22T09:00:00.000Z',
        }),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(phrRepository.createMedicationDoseLog).not.toHaveBeenCalled();
    });
  });
});
