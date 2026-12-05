import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/database/prisma.service';
import { FhirSyncOutbox, FhirSyncStatus, Prisma } from '@prisma/client';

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
    return this.prisma.withContext(
      {
        systemContext: true,
        organizationId: params.organizationId,
        patientId: params.patientId || undefined,
      },
      async (tx) => {
        const latest = await tx.fhirResource.findFirst({
          where: {
            resourceType: params.resourceType,
            resourceId: params.resourceId,
          },
          orderBy: { versionId: 'desc' },
          select: { versionId: true },
        });

        const nextVersionId = latest ? latest.versionId + 1 : 1;

        return tx.fhirResource.create({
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
      },
    );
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

  /**
   * Atomically claims a batch of due pending outbox rows using FOR UPDATE SKIP LOCKED
   * so concurrent workers never push the same record twice.
   */
  async claimPendingOutboxBatch(limit = 20): Promise<FhirSyncOutbox[]> {
    return this.prisma.withContext({ systemContext: true, isAdmin: true }, async (tx) => {
      const claimed = await tx.$queryRaw<FhirSyncOutbox[]>`
        WITH next_rows AS (
          SELECT "id"
          FROM "fhir_sync_outbox"
          WHERE "status" = 'pending'::"FhirSyncStatus"
            AND "next_attempt_at" <= CURRENT_TIMESTAMP
          ORDER BY "next_attempt_at" ASC, "created_at" ASC
          LIMIT ${limit}
          FOR UPDATE SKIP LOCKED
        )
        UPDATE "fhir_sync_outbox" o
        SET "status" = 'processing'::"FhirSyncStatus",
            "updated_at" = CURRENT_TIMESTAMP
        FROM next_rows
        WHERE o."id" = next_rows."id"
        RETURNING
          o."id",
          o."patient_id" AS "patientId",
          o."organization_id" AS "organizationId",
          o."resource_type" AS "resourceType",
          o."resource_id" AS "resourceId",
          o."action",
          o."status",
          o."attempts",
          o."max_attempts" AS "maxAttempts",
          o."next_attempt_at" AS "nextAttemptAt",
          o."last_error" AS "lastError",
          o."synced_at" AS "syncedAt",
          o."created_at" AS "createdAt",
          o."updated_at" AS "updatedAt"
      `;
      return claimed;
    });
  }

  async markOutboxSynced(id: string) {
    return this.prisma.withContext({ systemContext: true, isAdmin: true }, (tx) =>
      tx.fhirSyncOutbox.update({
        where: { id },
        data: {
          status: FhirSyncStatus.synced,
          syncedAt: new Date(),
          lastError: null,
        },
      }),
    );
  }

  async markOutboxRetryOrFailed(
    id: string,
    previousAttempts: number,
    maxAttempts: number,
    errorMessage: string,
  ) {
    const nextAttempts = previousAttempts + 1;
    const exhausted = nextAttempts >= maxAttempts;
    const backoffMs = Math.min(300_000, 1000 * Math.pow(2, nextAttempts));

    return this.prisma.withContext({ systemContext: true, isAdmin: true }, (tx) =>
      tx.fhirSyncOutbox.update({
        where: { id },
        data: {
          attempts: nextAttempts,
          status: exhausted ? FhirSyncStatus.failed : FhirSyncStatus.pending,
          nextAttemptAt: new Date(Date.now() + backoffMs),
          lastError: errorMessage.slice(0, 1000),
        },
      }),
    );
  }
}
