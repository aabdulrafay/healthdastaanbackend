import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/database/prisma.service';
import { Prisma } from '@prisma/client';

export interface SaveFhirResourceParams {
  organizationId: string;
  resourceType: string;
  resourceId: string;
  patientId?: string | null;
  json: Prisma.InputJsonValue;
}

@Injectable()
export class FhirRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Save or version a FHIR resource in the fhir_resources table.
   * Increments version_id for historical immutability.
   */
  async saveResource(params: SaveFhirResourceParams) {
    const latest = await this.prisma.fhirResource.findFirst({
      where: {
        resourceType: params.resourceType,
        resourceId: params.resourceId,
      },
      orderBy: { versionId: 'desc' },
      select: { versionId: true },
    });

    const nextVersionId = latest ? latest.versionId + 1 : 1;

    return this.prisma.fhirResource.create({
      data: {
        organizationId: params.organizationId,
        resourceType: params.resourceType,
        resourceId: params.resourceId,
        versionId: nextVersionId,
        patientId: params.patientId || null,
        json: params.json,
        isDeleted: false,
      },
    });
  }

  /**
   * Find the latest active version of a FHIR resource by type and ID.
   */
  async findLatestResource(resourceType: string, resourceId: string) {
    return this.prisma.fhirResource.findFirst({
      where: {
        resourceType,
        resourceId,
        isDeleted: false,
      },
      orderBy: { versionId: 'desc' },
    });
  }

  /**
   * Find a specific historical version of a FHIR resource.
   */
  async findResourceVersion(resourceType: string, resourceId: string, versionId: number) {
    return this.prisma.fhirResource.findUnique({
      where: {
        resourceType_resourceId_versionId: {
          resourceType,
          resourceId,
          versionId,
        },
      },
    });
  }

  /**
   * List all active FHIR resources associated with a patient.
   */
  async findPatientResources(patientId: string, resourceType?: string) {
    return this.prisma.fhirResource.findMany({
      where: {
        patientId,
        isDeleted: false,
        ...(resourceType ? { resourceType } : {}),
      },
      orderBy: [{ resourceType: 'asc' }, { versionId: 'desc' }],
    });
  }

  /**
   * Soft-delete a FHIR resource.
   */
  async softDeleteResource(resourceType: string, resourceId: string) {
    return this.prisma.fhirResource.updateMany({
      where: {
        resourceType,
        resourceId,
      },
      data: {
        isDeleted: true,
      },
    });
  }
}
