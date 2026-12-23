import { Readable } from 'stream';
import { Test, TestingModule } from '@nestjs/testing';
import { PhrController } from './phr.controller';
import { PhrService } from './phr.service';
import { FeatureFlagsService } from '../feature-flags';
import { AuthenticatedUser } from 'src/common/decorators/current-user.decorator';
import { PractitionerCapabilityGuard } from 'src/common/guards/practitioner-capability.guard';

describe('PhrController', () => {
  let controller: PhrController;
  let service: jest.Mocked<PhrService>;

  const mockUser: AuthenticatedUser = {
    id: 'user-uuid-1',
    roles: ['patient'],
    status: 'active',
    patientId: 'patient-uuid-1',
  };

  const mockReq: any = {
    requestId: 'req-123',
  };

  beforeEach(async () => {
    service = {
      getProfile: jest.fn(),
      updateProfile: jest.fn(),
      addIdentifier: jest.fn(),
      listIdentifiers: jest.fn(),
      createEncounter: jest.fn(),
      listEncounters: jest.fn(),
      getEncounter: jest.fn(),
      updateEncounter: jest.fn(),
      createObservation: jest.fn(),
      listObservations: jest.fn(),
      getObservation: jest.fn(),
      updateObservation: jest.fn(),
      createCondition: jest.fn(),
      listConditions: jest.fn(),
      getCondition: jest.fn(),
      updateCondition: jest.fn(),
      createMedicationRequest: jest.fn(),
      listMedicationRequests: jest.fn(),
      getMedicationRequest: jest.fn(),
      updateMedicationRequest: jest.fn(),
      createMedicationStatement: jest.fn(),
      listMedicationStatements: jest.fn(),
      getMedicationStatement: jest.fn(),
      updateMedicationStatement: jest.fn(),
      createAllergy: jest.fn(),
      listAllergies: jest.fn(),
      getAllergy: jest.fn(),
      updateAllergy: jest.fn(),
      uploadDocument: jest.fn(),
      listDocuments: jest.fn(),
      getDocument: jest.fn(),
      downloadDocument: jest.fn(),
      updateDocument: jest.fn(),
      getRecordHistory: jest.fn(),
    } as any;

    const moduleBuilder = Test.createTestingModule({
      controllers: [PhrController],
      providers: [
        { provide: FeatureFlagsService, useValue: { getFlagDetails: jest.fn() } },
        {
          provide: PhrService,
          useValue: service,
        },
      ],
    });
    moduleBuilder
      .overrideGuard(PractitionerCapabilityGuard)
      .useValue({ canActivate: jest.fn(() => true) });
    const module: TestingModule = await moduleBuilder.compile();

    controller = module.get<PhrController>(PhrController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('getProfile', () => {
    it('should return wrapped response with patient profile', async () => {
      const mockProfile = { id: 'patient-1', givenName: 'Ali' };
      service.getProfile.mockResolvedValue(mockProfile as any);

      const res = await controller.getProfile(mockUser, mockReq);
      expect(res).toEqual({
        success: true,
        data: mockProfile,
        requestId: 'req-123',
      });
      expect(service.getProfile).toHaveBeenCalledWith(mockUser);
    });
  });

  describe('listEncounters', () => {
    it('should return paginated list response with meta', async () => {
      const items = [{ id: 'enc-1' }];
      const meta = {
        page: 1,
        limit: 20,
        total: 1,
        totalPages: 1,
      };
      service.listEncounters.mockResolvedValue({
        items: items as any,
        meta,
      });

      const res = await controller.listEncounters(mockUser, { page: 1, limit: 20 } as any, mockReq);
      expect(res).toEqual({
        success: true,
        data: items,
        meta,
        requestId: 'req-123',
      });
    });
  });

  describe('createObservation', () => {
    it('should pass dto to service and wrap result', async () => {
      const obsDto = {
        code: '8867-4',
        codeSystem: 'http://loinc.org',
        codeDisplay: 'Heart rate',
        category: 'vital_signs' as any,
        valueNumeric: 75,
      };
      const created = { id: 'obs-1', ...obsDto };
      service.createObservation.mockResolvedValue(created as any);

      const res = await controller.createObservation(mockUser, obsDto as any, mockReq);
      expect(res).toEqual({
        success: true,
        data: created,
        requestId: 'req-123',
      });

      expect(service.createObservation).toHaveBeenCalledWith(mockUser, obsDto);
    });
  });

  describe('getRecordHistory', () => {
    it('passes the requested type and UUID to the service and wraps the history', async () => {
      const history = [{ version: 1, changeStatus: 'edited' }];
      service.getRecordHistory.mockResolvedValue(history as any);

      const result = await controller.getRecordHistory(
        mockUser,
        'observation',
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        {},
        mockReq,
      );

      expect(service.getRecordHistory).toHaveBeenCalledWith(
        mockUser,
        'observation',
        'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        {},
      );
      expect(result).toMatchObject({ success: true, data: history, requestId: 'req-123' });
    });
  });

  describe('downloadDocument', () => {
    it('should pipe document stream with hardened security headers and filename sanitization', async () => {
      const headers: Record<string, string> = {};
      const mockStream = Readable.from(Buffer.from('%PDF-1.5'));
      let piped = false;
      const mockRes: any = {
        headersSent: false,
        setHeader: jest.fn((k: string, v: string) => {
          headers[k] = v;
        }),
      };
      jest.spyOn(mockStream, 'pipe').mockImplementation((dest: any) => {
        piped = dest === mockRes;
        return dest;
      });
      service.downloadDocument.mockResolvedValue({
        stream: mockStream,
        contentType: 'application/pdf',
        fileName: 'lab/report"1.pdf',
      });

      await controller.downloadDocument(
        mockUser,
        'doc-uuid-1',
        'attachment',
        { ip: '127.0.0.1' } as any,
        mockRes,
      );

      expect(service.downloadDocument).toHaveBeenCalledWith(mockUser, 'doc-uuid-1', '127.0.0.1');
      expect(headers['Content-Type']).toBe('application/pdf');
      expect(headers['Content-Disposition']).toBe('attachment; filename="lab_report_1.pdf"');
      expect(headers['Cache-Control']).toBe('private, no-store');
      expect(headers['X-Content-Type-Options']).toBe('nosniff');
      expect(piped).toBe(true);
    });
  });
});
