import { Test, TestingModule } from '@nestjs/testing';
import { FhirController } from './fhir.controller';
import { FhirService } from './fhir.service';
import { HttpStatus } from '@nestjs/common';

describe('FhirController', () => {
  let controller: FhirController;
  let mockFhirService: any;

  beforeEach(async () => {
    mockFhirService = {
      checkHapiFhirHealth: jest.fn(),
      exportPatientFhirBundle: jest.fn(),
      exportSingleFhirResource: jest.fn(),
      syncPatientToHapiFhir: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      controllers: [FhirController],
      providers: [
        {
          provide: FhirService,
          useValue: mockFhirService,
        },
      ],
    }).compile();

    controller = module.get<FhirController>(FhirController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  describe('GET /v1/fhir/health', () => {
    it('should return HAPI FHIR health status', async () => {
      mockFhirService.checkHapiFhirHealth.mockResolvedValue({ status: 'up', latencyMs: 42 });

      const res = await controller.checkHealth();
      expect(res).toEqual({ status: 'up', latencyMs: 42 });
    });
  });

  describe('GET /v1/fhir/patients/:id/$everything', () => {
    it('should export patient bundle with application/fhir+json header', async () => {
      const mockBundle = {
        resourceType: 'Bundle',
        type: 'collection',
        total: 1,
        entry: [{ resource: { resourceType: 'Patient', id: 'p-1' } }],
      };
      mockFhirService.exportPatientFhirBundle.mockResolvedValue(mockBundle);

      const mockRes: any = {
        setHeader: jest.fn(),
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockImplementation((data) => data),
      };

      const user = { id: 'u-1', patientId: 'p-1' } as any;
      const result = await controller.exportPatientBundle(user, 'p-1', mockRes);

      expect(mockRes.setHeader).toHaveBeenCalledWith('Content-Type', 'application/fhir+json');
      expect(mockRes.status).toHaveBeenCalledWith(HttpStatus.OK);
      expect(result).toEqual(mockBundle);
    });
  });

  describe('GET /v1/fhir/:resourceType/:id', () => {
    it('should return single FHIR resource', async () => {
      const mockResource = { resourceType: 'Observation', id: 'obs-1' };
      mockFhirService.exportSingleFhirResource.mockResolvedValue(mockResource);

      const mockRes: any = {
        setHeader: jest.fn(),
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockImplementation((data) => data),
      };

      const user = { id: 'u-1', patientId: 'p-1' } as any;
      const result = await controller.getSingleResource(user, 'Observation', 'obs-1', mockRes);

      expect(mockRes.setHeader).toHaveBeenCalledWith('Content-Type', 'application/fhir+json');
      expect(result).toEqual(mockResource);
    });
  });

  describe('GET /v1/fhir/me/$everything', () => {
    it('should export authenticated patient own FHIR bundle', async () => {
      const mockBundle = { resourceType: 'Bundle', type: 'collection', entry: [] };
      const mockServiceWithMe = {
        ...mockFhirService,
        exportMyFhirBundle: jest.fn().mockResolvedValue(mockBundle),
      };
      const ctrl = new FhirController(mockServiceWithMe as any);
      const mockRes: any = {
        setHeader: jest.fn(),
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockImplementation((data) => data),
      };

      const user = { id: 'u-1', patientId: 'p-1' } as any;
      const result = await ctrl.exportMyBundle(user, mockRes);

      expect(mockRes.setHeader).toHaveBeenCalledWith('Content-Type', 'application/fhir+json');
      expect(mockServiceWithMe.exportMyFhirBundle).toHaveBeenCalledWith(user);
      expect(result).toEqual(mockBundle);
    });
  });
});
