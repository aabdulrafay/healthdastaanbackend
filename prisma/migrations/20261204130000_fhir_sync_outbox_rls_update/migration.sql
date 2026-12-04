-- Allow patient and organization owners to update their own pending outbox rows
-- (required by INSERT ... ON CONFLICT DO UPDATE in queueFhirSyncInTx).
DROP POLICY IF EXISTS "fhir_sync_outbox_update_policy" ON "fhir_sync_outbox";

CREATE POLICY "fhir_sync_outbox_update_policy" ON "fhir_sync_outbox"
  FOR UPDATE
  USING (
    "patient_id" = app_patient_id()
    OR "organization_id" = app_org_id()
    OR app_is_system()
    OR app_is_admin()
    OR app_identity_correction()
  )
  WITH CHECK (
    "patient_id" = app_patient_id()
    OR "organization_id" = app_org_id()
    OR app_is_system()
    OR app_is_admin()
    OR app_identity_correction()
  );
