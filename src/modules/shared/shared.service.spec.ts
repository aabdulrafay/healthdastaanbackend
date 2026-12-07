import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { Readable } from 'stream';
import { ConsentDataType, ConsentGranteeType } from '@prisma/client';
import { SharedService } from './shared.service';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';

describe('SharedService', () => {
  let service: SharedService;
  let prisma: any;
  let consentService: any;
  let consentRepository: any;
  let phrRepository: any;
  let phrService: any;
  let auditService: any;

  const doctorUser: AuthenticatedUser = {
    id: 'doc-user-1',
    roles: ['practitioner'],
    status: 'active',
    practitionerId: 'prac-1',
    practitionerVerificationStatus: 'approved',
  };

  beforeEach(() => {
    prisma = {
      withContext: jest.fn((_ctx: any, cb: any) => cb({})),
    };
    consentService = {
      hasActiveConsent: jest.fn().mockResolvedValue(true),
    };
    consentRepository = {
      findPractitionerByUserId: jest.fn().mockResolvedValue({
        id: 'prac-1',
        verificationStatus: 'approved',
      }),
      findUserOrganizationMemberships: jest.fn().mockResolvedValue([]),
    };
    phrRepository = {
      findDocumentReferences: jest.fn(),
      findDocumentReferenceById: jest.fn(),
    };
    phrService = {
      streamDocumentByVerifiedRecord: jest.fn().mockResolvedValue({
        stream: Readable.from(Buffer.from('%PDF-1.5')),
        contentType: 'application/pdf',
        fileName: 'cbc.pdf',
      }),
    };
    auditService = {
      log: jest.fn(),
      logInTransaction: jest.fn(),
    };

    service = new SharedService(
      prisma,
      consentService,
      consentRepository,
      phrRepository,
      phrService,
      auditService,
    );
  });

  it('sanitizes fileKey and attaches shared downloadUrl in listSharedDocuments', async () => {
    phrRepository.findDocumentReferences.mockResolvedValueOnce({
      items: [
        {
          id: 'doc-1',
          patientId: 'patient-1',
          fileKey: 'secret/key.pdf',
          fileName: 'cbc.pdf',
          contentType: 'application/pdf',
        },
      ],
      meta: { page: 1, limit: 100, total: 1, totalPages: 1 },
    });

    const result = await service.listSharedDocuments(doctorUser, 'patient-1');
    expect((result.items[0] as any).fileKey).toBeUndefined();
    expect((result.items[0] as any).downloadUrl).toBe(
      '/v1/shared/patients/patient-1/documents/doc-1/download',
    );
  });

  it('denies shared document download when documents read consent is withdrawn or absent', async () => {
    consentService.hasActiveConsent.mockResolvedValue(false);

    await expect(
      service.downloadSharedDocument(doctorUser, 'patient-1', 'doc-1'),
    ).rejects.toThrow(ForbiddenException);
    expect(phrService.streamDocumentByVerifiedRecord).not.toHaveBeenCalled();
  });

  it('rejects cross-patient document IDs even when caller holds consent for another patient', async () => {
    consentService.hasActiveConsent.mockResolvedValue(true);
    phrRepository.findDocumentReferenceById.mockResolvedValueOnce({
      id: 'doc-other',
      patientId: 'other-patient',
      fileKey: 'secret/other.pdf',
      contentType: 'application/pdf',
    });

    await expect(
      service.downloadSharedDocument(doctorUser, 'patient-1', 'doc-other'),
    ).rejects.toThrow(NotFoundException);
    expect(phrService.streamDocumentByVerifiedRecord).not.toHaveBeenCalled();
  });

  it('aborts download if consent is withdrawn between lookup and streaming (pre-disclosure recheck)', async () => {
    consentService.hasActiveConsent
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false);
    phrRepository.findDocumentReferenceById.mockResolvedValueOnce({
      id: 'doc-1',
      patientId: 'patient-1',
      fileKey: 'secret/cbc.pdf',
      fileName: 'cbc.pdf',
      contentType: 'application/pdf',
    });

    await expect(
      service.downloadSharedDocument(doctorUser, 'patient-1', 'doc-1'),
    ).rejects.toThrow(ForbiddenException);
    expect(phrService.streamDocumentByVerifiedRecord).not.toHaveBeenCalled();
  });

  it('streams document when active read consent and patient match succeed', async () => {
    consentService.hasActiveConsent.mockResolvedValue(true);
    phrRepository.findDocumentReferenceById.mockResolvedValueOnce({
      id: 'doc-1',
      patientId: 'patient-1',
      fileKey: 'secret/cbc.pdf',
      fileName: 'cbc.pdf',
      contentType: 'application/pdf',
      sizeBytes: 8,
    });

    const res = await service.downloadSharedDocument(
      doctorUser,
      'patient-1',
      'doc-1',
      '10.0.0.1',
    );
    expect(res.contentType).toBe('application/pdf');
    expect(consentService.hasActiveConsent).toHaveBeenCalledWith(
      expect.objectContaining({
        patientId: 'patient-1',
        granteeType: ConsentGranteeType.practitioner,
        granteeId: 'prac-1',
        dataType: ConsentDataType.documents,
        bypassCache: true,
      }),
    );
    expect(phrService.streamDocumentByVerifiedRecord).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'doc-1' }),
      'doc-user-1',
      'SHARED_DOCUMENT_DOWNLOAD',
      '10.0.0.1',
    );
  });
});
