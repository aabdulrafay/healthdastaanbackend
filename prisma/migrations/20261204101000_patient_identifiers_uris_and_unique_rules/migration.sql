-- Migration 11B: Backfill patient_identifiers.system URIs and add lookup_hash / MRN unique rules
-- Recovery: DROP INDEX patient_identifiers_verified_national_hash_uidx, patient_identifiers_verified_passport_val_uidx, patient_identifiers_org_mrn_uidx; revert system URIs if needed.

-- 1. Backfill canonical FHIR identifier system URIs
UPDATE "patient_identifiers"
SET "system" = 'https://healthdastaan.com/fhir/sid/pk-cnic'
WHERE ("id_type" IN ('cnic', 'cnic_hash') OR "system" = 'PK-CNIC')
  AND "system" <> 'https://healthdastaan.com/fhir/sid/pk-cnic';

UPDATE "patient_identifiers"
SET "system" = 'https://healthdastaan.com/fhir/sid/passport'
WHERE ("id_type" = 'passport' OR "system" = 'PASSPORT')
  AND "system" <> 'https://healthdastaan.com/fhir/sid/passport';

UPDATE "patient_identifiers"
SET "system" = 'https://healthdastaan.com/fhir/sid/phone'
WHERE ("id_type" = 'phone' OR "system" = 'PHONE')
  AND "system" <> 'https://healthdastaan.com/fhir/sid/phone';

UPDATE "patient_identifiers"
SET "system" = 'https://healthdastaan.com/fhir/sid/org/' || "organization_id"::text || '/mrn'
WHERE "id_type" = 'hospital_mrn'
  AND "organization_id" IS NOT NULL
  AND "system" <> ('https://healthdastaan.com/fhir/sid/org/' || "organization_id"::text || '/mrn');

-- 2. Add replacement partial unique indexes without blocking unverified MPI review candidates, shared phones, or cross-org MRNs
CREATE UNIQUE INDEX IF NOT EXISTS "patient_identifiers_verified_national_hash_uidx"
  ON "patient_identifiers" ("id_type", "lookup_hash")
  WHERE "verified_status" = 'verified'
    AND "lookup_hash" IS NOT NULL
    AND "id_type" IN ('cnic', 'cnic_hash', 'passport');

CREATE UNIQUE INDEX IF NOT EXISTS "patient_identifiers_verified_passport_val_uidx"
  ON "patient_identifiers" ("id_type", lower(btrim("value")))
  WHERE "verified_status" = 'verified'
    AND "lookup_hash" IS NULL
    AND "id_type" = 'passport';

CREATE UNIQUE INDEX IF NOT EXISTS "patient_identifiers_org_mrn_uidx"
  ON "patient_identifiers" ("organization_id", "value")
  WHERE "id_type" = 'hospital_mrn'
    AND "organization_id" IS NOT NULL;
