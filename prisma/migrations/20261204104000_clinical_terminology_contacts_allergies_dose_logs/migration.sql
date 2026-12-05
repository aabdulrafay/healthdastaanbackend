-- Migration 11E: patient_contacts (UC-12), clinical coding systems & UCUM unit_code, conditions default/backfill, allergy enums, medication_dose_logs (FR-022)
-- Recovery: Drop medication_dose_logs & MedicationDoseStatus, drop allergy columns/enums, restore conditions default 'confirmed', drop code_system/unit_code columns, drop patient_contacts.

-- ============================================================================
-- 1. Emergency Contacts (patient_contacts, UC-12)
-- ============================================================================
CREATE TABLE IF NOT EXISTS "patient_contacts" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "patient_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "relationship" TEXT NOT NULL,
  "phone" TEXT NOT NULL,
  "is_emergency" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "patient_contacts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "patient_contacts_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "patient_contacts_patient_id_idx" ON "patient_contacts"("patient_id");

ALTER TABLE "patient_contacts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "patient_contacts" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "patient_contacts_select_policy" ON "patient_contacts";
CREATE POLICY "patient_contacts_select_policy" ON "patient_contacts" FOR SELECT USING (
  patient_id = app_patient_id()
  OR patient_id = ANY(app_authorized_patient_ids())
  OR EXISTS (
    SELECT 1 FROM "patients" p
    WHERE p."id" = "patient_contacts"."patient_id"
      AND p."created_by_organization_id" = app_org_id()
  )
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

DROP POLICY IF EXISTS "patient_contacts_insert_policy" ON "patient_contacts";
CREATE POLICY "patient_contacts_insert_policy" ON "patient_contacts" FOR INSERT WITH CHECK (
  patient_id = app_patient_id()
  OR EXISTS (
    SELECT 1 FROM "patients" p
    WHERE p."id" = "patient_contacts"."patient_id"
      AND p."created_by_organization_id" = app_org_id()
  )
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

DROP POLICY IF EXISTS "patient_contacts_update_policy" ON "patient_contacts";
CREATE POLICY "patient_contacts_update_policy" ON "patient_contacts" FOR UPDATE USING (
  patient_id = app_patient_id()
  OR EXISTS (
    SELECT 1 FROM "patients" p
    WHERE p."id" = "patient_contacts"."patient_id"
      AND p."created_by_organization_id" = app_org_id()
  )
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
) WITH CHECK (
  patient_id = app_patient_id()
  OR EXISTS (
    SELECT 1 FROM "patients" p
    WHERE p."id" = "patient_contacts"."patient_id"
      AND p."created_by_organization_id" = app_org_id()
  )
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

DROP POLICY IF EXISTS "patient_contacts_delete_policy" ON "patient_contacts";
CREATE POLICY "patient_contacts_delete_policy" ON "patient_contacts" FOR DELETE USING (
  patient_id = app_patient_id()
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

-- ============================================================================
-- 2. Coding Systems (code_system + observations.unit_code) with validated backfill only
-- ============================================================================
ALTER TABLE "observations"
  ADD COLUMN IF NOT EXISTS "code_system" TEXT,
  ADD COLUMN IF NOT EXISTS "unit_code" TEXT;

ALTER TABLE "conditions" ADD COLUMN IF NOT EXISTS "code_system" TEXT;
ALTER TABLE "allergy_intolerances" ADD COLUMN IF NOT EXISTS "code_system" TEXT;
ALTER TABLE "medication_requests" ADD COLUMN IF NOT EXISTS "code_system" TEXT;
ALTER TABLE "medication_statements" ADD COLUMN IF NOT EXISTS "code_system" TEXT;
ALTER TABLE "immunizations" ADD COLUMN IF NOT EXISTS "code_system" TEXT;
ALTER TABLE "procedures" ADD COLUMN IF NOT EXISTS "code_system" TEXT;

-- Validated observations LOINC codes & UCUM unit codes (unmapped values stay NULL)
UPDATE "observations"
SET "code_system" = 'http://loinc.org'
WHERE "code_system" IS NULL
  AND "code" IN ('85354-9', '8867-4');

UPDATE "observations"
SET "unit_code" = '/min'
WHERE "unit_code" IS NULL
  AND lower(btrim(COALESCE("unit", ''))) IN ('bpm', 'beats/minute');

-- Validated condition SNOMED CT code (73211009 = Diabetes mellitus; NOT ICD-10)
UPDATE "conditions"
SET "code_system" = 'http://snomed.info/sct'
WHERE "code_system" IS NULL
  AND "code" = '73211009';

-- Validated allergy SNOMED CT code (91936005 = Penicillin allergy)
UPDATE "allergy_intolerances"
SET "code_system" = 'http://snomed.info/sct'
WHERE "code_system" IS NULL
  AND "substance_code" = '91936005';

-- Note: medication_statements ('panadol', 'paracetamol-500') are unmapped local slugs -> code_system preserved as NULL.

-- ============================================================================
-- 3. conditions.verification_status default -> 'unconfirmed' + system self-reported backfill
-- ============================================================================
ALTER TABLE "conditions"
  ALTER COLUMN "verification_status" SET DEFAULT 'unconfirmed';

UPDATE "conditions"
SET "verification_status" = 'unconfirmed'
WHERE "verification_status" = 'confirmed'
  AND "organization_id" IN (
    SELECT "id" FROM "organizations"
    WHERE "is_system" = true
       OR "id" = '00000000-0000-4000-8000-000000000001'::uuid
  );

-- ============================================================================
-- 4. allergy_intolerances nullable enums
-- ============================================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AllergyCategory') THEN
    CREATE TYPE "AllergyCategory" AS ENUM ('food', 'medication', 'environment', 'biologic');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AllergyType') THEN
    CREATE TYPE "AllergyType" AS ENUM ('allergy', 'intolerance');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AllergyCriticality') THEN
    CREATE TYPE "AllergyCriticality" AS ENUM ('low', 'high', 'unable_to_assess');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'AllergyVerificationStatus') THEN
    CREATE TYPE "AllergyVerificationStatus" AS ENUM ('unconfirmed', 'confirmed', 'refuted', 'entered_in_error');
  END IF;
END $$;

ALTER TABLE "allergy_intolerances"
  ADD COLUMN IF NOT EXISTS "category" "AllergyCategory",
  ADD COLUMN IF NOT EXISTS "type" "AllergyType",
  ADD COLUMN IF NOT EXISTS "criticality" "AllergyCriticality",
  ADD COLUMN IF NOT EXISTS "verification_status" "AllergyVerificationStatus";

-- ============================================================================
-- 5. Medication Dose Adherence (medication_dose_logs, FR-022)
-- ============================================================================
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'MedicationDoseStatus') THEN
    CREATE TYPE "MedicationDoseStatus" AS ENUM ('taken', 'missed', 'skipped');
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS "medication_dose_logs" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "patient_id" UUID NOT NULL,
  "medication_statement_id" UUID NOT NULL,
  "scheduled_at" TIMESTAMPTZ(6) NOT NULL,
  "status" "MedicationDoseStatus" NOT NULL,
  "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "medication_dose_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "medication_dose_logs_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "medication_dose_logs_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "medication_dose_logs_medication_statement_id_fkey" FOREIGN KEY ("medication_statement_id") REFERENCES "medication_statements"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "medication_dose_logs_patient_id_scheduled_at_idx"
  ON "medication_dose_logs"("patient_id", "scheduled_at" DESC);
CREATE INDEX IF NOT EXISTS "medication_dose_logs_medication_statement_id_idx"
  ON "medication_dose_logs"("medication_statement_id");
CREATE INDEX IF NOT EXISTS "medication_dose_logs_organization_id_idx"
  ON "medication_dose_logs"("organization_id");

ALTER TABLE "medication_dose_logs" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "medication_dose_logs" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "medication_dose_logs_select_policy" ON "medication_dose_logs";
CREATE POLICY "medication_dose_logs_select_policy" ON "medication_dose_logs" FOR SELECT USING (
  organization_id = app_org_id()
  OR patient_id = app_patient_id()
  OR patient_id = ANY(app_authorized_patient_ids())
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

DROP POLICY IF EXISTS "medication_dose_logs_insert_policy" ON "medication_dose_logs";
CREATE POLICY "medication_dose_logs_insert_policy" ON "medication_dose_logs" FOR INSERT WITH CHECK (
  organization_id = app_org_id()
  OR patient_id = app_patient_id()
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

DROP POLICY IF EXISTS "medication_dose_logs_update_policy" ON "medication_dose_logs";
CREATE POLICY "medication_dose_logs_update_policy" ON "medication_dose_logs" FOR UPDATE USING (
  organization_id = app_org_id()
  OR patient_id = app_patient_id()
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
) WITH CHECK (
  organization_id = app_org_id()
  OR patient_id = app_patient_id()
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

DROP POLICY IF EXISTS "medication_dose_logs_delete_policy" ON "medication_dose_logs";
CREATE POLICY "medication_dose_logs_delete_policy" ON "medication_dose_logs" FOR DELETE USING (
  organization_id = app_org_id()
  OR patient_id = app_patient_id()
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

-- ============================================================================
-- 6. Grant restricted runtime role access on new tables
-- ============================================================================
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'healthdastaan_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "patient_contacts" TO "healthdastaan_app";
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "medication_dose_logs" TO "healthdastaan_app";
  END IF;
END $$;
