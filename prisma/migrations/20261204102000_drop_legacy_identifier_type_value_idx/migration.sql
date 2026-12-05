-- Migration 11C: Drop legacy patient_identifiers (id_type, value) index after validating replacement rules
-- Recovery: CREATE INDEX IF NOT EXISTS "patient_identifiers_id_type_value_idx" ON "patient_identifiers"("id_type", "value");

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "patient_identifiers"
    WHERE "id_type" IN ('cnic', 'cnic_hash') AND "lookup_hash" IS NULL
  ) THEN
    RAISE EXCEPTION 'Cannot drop legacy index: CNIC row(s) missing lookup_hash.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'patient_identifiers'
      AND indexname = 'patient_identifiers_verified_national_hash_uidx'
  ) THEN
    RAISE EXCEPTION 'Cannot drop legacy index: replacement index patient_identifiers_verified_national_hash_uidx missing.';
  END IF;
END $$;

DROP INDEX IF EXISTS "patient_identifiers_id_type_value_idx";
