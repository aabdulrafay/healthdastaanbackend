-- P4: Transactional Outbox for Automatic Asynchronous HAPI FHIR Synchronization
CREATE TYPE "FhirSyncStatus" AS ENUM ('pending', 'processing', 'synced', 'failed');

CREATE TABLE "fhir_sync_outbox" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "patient_id" UUID NOT NULL,
  "organization_id" UUID NOT NULL,
  "resource_type" TEXT NOT NULL,
  "resource_id" UUID NOT NULL,
  "action" TEXT NOT NULL DEFAULT 'upsert',
  "status" "FhirSyncStatus" NOT NULL DEFAULT 'pending',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "max_attempts" INTEGER NOT NULL DEFAULT 5,
  "next_attempt_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "last_error" TEXT,
  "synced_at" TIMESTAMPTZ(6),
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "fhir_sync_outbox_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "fhir_sync_outbox_status_next_attempt_at_idx" ON "fhir_sync_outbox"("status", "next_attempt_at");
CREATE INDEX "fhir_sync_outbox_patient_id_idx" ON "fhir_sync_outbox"("patient_id");
CREATE INDEX "fhir_sync_outbox_resource_type_resource_id_idx" ON "fhir_sync_outbox"("resource_type", "resource_id");

-- Prevent duplicate pending/processing sync entries for the same resource
CREATE UNIQUE INDEX "fhir_sync_outbox_pending_uidx"
  ON "fhir_sync_outbox"("resource_type", "resource_id")
  WHERE "status" IN ('pending', 'processing');

ALTER TABLE "fhir_sync_outbox" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "fhir_sync_outbox" FORCE ROW LEVEL SECURITY;

CREATE POLICY "fhir_sync_outbox_select_policy" ON "fhir_sync_outbox"
  FOR SELECT
  USING (
    "patient_id" = app_patient_id()
    OR "organization_id" = app_org_id()
    OR app_is_system()
    OR app_is_admin()
    OR app_identity_correction()
  );

CREATE POLICY "fhir_sync_outbox_insert_policy" ON "fhir_sync_outbox"
  FOR INSERT
  WITH CHECK (
    "patient_id" = app_patient_id()
    OR "organization_id" = app_org_id()
    OR app_is_system()
    OR app_is_admin()
    OR app_identity_correction()
  );

CREATE POLICY "fhir_sync_outbox_update_policy" ON "fhir_sync_outbox"
  FOR UPDATE
  USING (
    app_is_system()
    OR app_is_admin()
    OR app_identity_correction()
  )
  WITH CHECK (
    app_is_system()
    OR app_is_admin()
    OR app_identity_correction()
  );

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'healthdastaan_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "fhir_sync_outbox" TO "healthdastaan_app";
  END IF;
END
$$;
