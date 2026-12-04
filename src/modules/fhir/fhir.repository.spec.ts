import { Test, TestingModule } from '@nestjs/testing';
import { FhirRepository } from './fhir.repository';
import { PrismaService } from 'src/database/prisma.service';

describe('FhirRepository', () => {
  let repository: FhirRepository;
  let mockPrisma: any;

  beforeEach(async () => {
    mockPrisma = {
      fhirResource: {
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        updateMany: jest.fn(),
      },
      withContext: jest.fn((_ctx: any, fn: (tx: any) => any) => fn(mockPrisma)),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        FhirRepository,
        {
          provide: PrismaService,
          useValue: mockPrisma,
        },
      ],
    }).compile();

    repository = module.get<FhirRepository>(FhirRepository);
  });

  it('should save resource and set version_id to 1 if no previous version exists', async () => {
    mockPrisma.fhirResource.findFirst.mockResolvedValue(null);
    mockPrisma.fhirResource.create.mockImplementation((args: any) =>
      Promise.resolve({ id: 'res-id', ...args.data }),
    );

    const result = await repository.saveResource({
      organizationId: 'org-1',
      resourceType: 'Patient',
      resourceId: 'p-1',
      patientId: 'p-1',
      json: { resourceType: 'Patient', id: 'p-1' },
    });

    expect(mockPrisma.fhirResource.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        versionId: 1,
        resourceType: 'Patient',
        resourceId: 'p-1',
        isDeleted: false,
      }),
    });
    expect(result.versionId).toBe(1);
  });

  it('should increment version_id when saving updated resource version', async () => {
    mockPrisma.fhirResource.findFirst.mockResolvedValue({ versionId: 2 });
    mockPrisma.fhirResource.create.mockImplementation((args: any) =>
      Promise.resolve({ id: 'res-id', ...args.data }),
    );

    const result = await repository.saveResource({
      organizationId: 'org-1',
      resourceType: 'Observation',
      resourceId: 'obs-1',
      patientId: 'p-1',
      json: { resourceType: 'Observation', id: 'obs-1' },
    });

    expect(mockPrisma.fhirResource.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        versionId: 3,
        resourceType: 'Observation',
        resourceId: 'obs-1',
      }),
    });
    expect(result.versionId).toBe(3);
  });

  it('should find latest resource version', async () => {
    const mockRes = {
      id: 'uuid-1',
      resourceType: 'Condition',
      resourceId: 'c-1',
      versionId: 2,
      isDeleted: false,
    };
    mockPrisma.fhirResource.findFirst.mockResolvedValue(mockRes);

    const result = await repository.findLatestResource('Condition', 'c-1');

    expect(mockPrisma.fhirResource.findFirst).toHaveBeenCalledWith({
      where: {
        resourceType: 'Condition',
        resourceId: 'c-1',
        isDeleted: false,
      },
      orderBy: { versionId: 'desc' },
    });
    expect(result).toEqual(mockRes);
  });

  it('should soft-delete resource by setting isDeleted=true', async () => {
    mockPrisma.fhirResource.updateMany.mockResolvedValue({ count: 1 });

    await repository.softDeleteResource('Patient', 'p-1');

    expect(mockPrisma.fhirResource.updateMany).toHaveBeenCalledWith({
      where: {
        resourceType: 'Patient',
        resourceId: 'p-1',
      },
      data: {
        isDeleted: true,
      },
    });
  });
});
