import { Prisma } from '@prisma/client';

export interface QueueFhirSyncParams {
  patientId: string;
  organizationId: string;
  resourceType:
    | 'Patient'
    | 'Observation'
    | 'Condition'
    | 'AllergyIntolerance'
    | 'MedicationStatement'
    | 'MedicationRequest'
    | 'Encounter'
    | 'DocumentReference';
  resourceId: string;
  action?: 'upsert' | 'delete';
}

/**
 * Atomically enqueues a pending FHIR sync job in `fhir_sync_outbox` inside the caller's transaction.
 * Deduplicates concurrent pending/processing rows for the same (resourceType, resourceId).
 */
export async function queueFhirSyncInTx(
  tx: Prisma.TransactionClient,
  params: QueueFhirSyncParams,
): Promise<void> {
  const action = params.action || 'upsert';
  await tx.$executeRaw`
    INSERT INTO "fhir_sync_outbox" (
      "id", "patient_id", "organization_id", "resource_type", "resource_id",
      "action", "status", "attempts", "max_attempts", "next_attempt_at", "created_at", "updated_at"
    )
    VALUES (
      gen_random_uuid(),
      ${params.patientId}::uuid,
      ${params.organizationId}::uuid,
      ${params.resourceType},
      ${params.resourceId}::uuid,
      ${action},
      'pending'::"FhirSyncStatus",
      0,
      5,
      CURRENT_TIMESTAMP,
      CURRENT_TIMESTAMP,
      CURRENT_TIMESTAMP
    )
    ON CONFLICT ("resource_type", "resource_id")
    WHERE "status" IN ('pending', 'processing')
    DO UPDATE SET
      "patient_id" = EXCLUDED."patient_id",
      "organization_id" = EXCLUDED."organization_id",
      "action" = EXCLUDED."action",
      "next_attempt_at" = CURRENT_TIMESTAMP,
      "updated_at" = CURRENT_TIMESTAMP
  `;
}
