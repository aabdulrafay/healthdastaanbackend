-- Review SQL only. Establish the approved baseline and review all preflight findings before deployment.
-- Run this enum addition as its own committed step before later statements use the value.
ALTER TYPE "IdentifierType" ADD VALUE IF NOT EXISTS 'foreign_national_id';

-- CreateEnum
CREATE TYPE "RecordCorrectionRequestStatus" AS ENUM ('pending', 'approved', 'rejected');

-- CreateEnum
CREATE TYPE "ProfileChangeRequestStatus" AS ENUM ('pending', 'approved', 'rejected', 'cancelled');

-- AlterTable
ALTER TABLE "patient_identifiers" ADD COLUMN     "issuing_country" VARCHAR(2);

-- AlterTable
ALTER TABLE "practitioners" ADD COLUMN     "category_reference_code" TEXT,
ADD COLUMN     "national_id_encrypted" TEXT,
ADD COLUMN     "national_id_issuing_country" VARCHAR(2),
ADD COLUMN     "national_id_lookup_hash" TEXT,
ADD COLUMN     "national_id_type" "IdentifierType";

-- CreateTable
CREATE TABLE "practitioner_categories" (
    "code" TEXT NOT NULL,
    "display" TEXT NOT NULL,
    "can_prescribe_medicines" BOOLEAN NOT NULL DEFAULT false,
    "can_order_lab_tests" BOOLEAN NOT NULL DEFAULT false,
    "can_record_diagnoses" BOOLEAN NOT NULL DEFAULT false,
    "can_write_clinical_notes" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "practitioner_categories_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "qualifications" (
    "code" TEXT NOT NULL,
    "display" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "qualifications_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "specializations" (
    "code" TEXT NOT NULL,
    "display" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "specializations_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "practitioner_category_qualifications" (
    "category_code" TEXT NOT NULL,
    "qualification_code" TEXT NOT NULL,

    CONSTRAINT "practitioner_category_qualifications_pkey" PRIMARY KEY ("category_code","qualification_code")
);

-- CreateTable
CREATE TABLE "practitioner_category_specializations" (
    "category_code" TEXT NOT NULL,
    "specialization_code" TEXT NOT NULL,

    CONSTRAINT "practitioner_category_specializations_pkey" PRIMARY KEY ("category_code","specialization_code")
);

-- CreateTable
CREATE TABLE "practitioner_qualifications" (
    "practitioner_id" UUID NOT NULL,
    "qualification_code" TEXT NOT NULL,
    "qualification_year" INTEGER,

    CONSTRAINT "practitioner_qualifications_pkey" PRIMARY KEY ("practitioner_id","qualification_code")
);

-- CreateTable
CREATE TABLE "practitioner_specializations" (
    "practitioner_id" UUID NOT NULL,
    "specialization_code" TEXT NOT NULL,

    CONSTRAINT "practitioner_specializations_pkey" PRIMARY KEY ("practitioner_id","specialization_code")
);

-- CreateTable
CREATE TABLE "record_versions" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "record_type" TEXT NOT NULL,
    "record_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "reason" TEXT,
    "change_status" TEXT NOT NULL,
    "changed_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "record_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "record_correction_requests" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "record_type" TEXT NOT NULL,
    "record_id" UUID NOT NULL,
    "requested_by_user_id" UUID NOT NULL,
    "author_user_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "RecordCorrectionRequestStatus" NOT NULL DEFAULT 'pending',
    "review_note" TEXT,
    "reviewed_by_user_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "record_correction_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "profile_change_requests" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "patient_id" UUID,
    "practitioner_id" UUID,
    "organization_id" UUID,
    "role" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "new_value" TEXT,
    "new_value_encrypted" TEXT,
    "reason" TEXT NOT NULL,
    "status" "ProfileChangeRequestStatus" NOT NULL DEFAULT 'pending',
    "reviewed_by_user_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "profile_change_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "record_versions_patient_id_record_type_record_id_created_at_idx" ON "record_versions"("patient_id", "record_type", "record_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "record_versions_changed_by_user_id_idx" ON "record_versions"("changed_by_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "record_versions_record_type_record_id_version_key" ON "record_versions"("record_type", "record_id", "version");

-- CreateIndex
CREATE INDEX "record_correction_requests_patient_id_created_at_idx" ON "record_correction_requests"("patient_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "record_correction_requests_author_user_id_status_idx" ON "record_correction_requests"("author_user_id", "status");

-- CreateIndex
CREATE INDEX "record_correction_requests_record_type_record_id_idx" ON "record_correction_requests"("record_type", "record_id");

-- CreateIndex
CREATE INDEX "profile_change_requests_user_id_created_at_idx" ON "profile_change_requests"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "profile_change_requests_status_created_at_idx" ON "profile_change_requests"("status", "created_at");

-- CreateIndex
CREATE INDEX "profile_change_requests_patient_id_idx" ON "profile_change_requests"("patient_id");

-- CreateIndex
CREATE INDEX "profile_change_requests_practitioner_id_idx" ON "profile_change_requests"("practitioner_id");

-- CreateIndex
CREATE INDEX "profile_change_requests_organization_id_idx" ON "profile_change_requests"("organization_id");

-- CreateIndex
CREATE INDEX "practitioners_national_id_lookup_hash_idx" ON "practitioners"("national_id_lookup_hash");

-- CreateIndex
CREATE INDEX "practitioners_category_reference_code_idx" ON "practitioners"("category_reference_code");

-- AddForeignKey
ALTER TABLE "practitioners" ADD CONSTRAINT "practitioners_category_reference_code_fkey" FOREIGN KEY ("category_reference_code") REFERENCES "practitioner_categories"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practitioner_category_qualifications" ADD CONSTRAINT "practitioner_category_qualifications_category_code_fkey" FOREIGN KEY ("category_code") REFERENCES "practitioner_categories"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practitioner_category_qualifications" ADD CONSTRAINT "practitioner_category_qualifications_qualification_code_fkey" FOREIGN KEY ("qualification_code") REFERENCES "qualifications"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practitioner_category_specializations" ADD CONSTRAINT "practitioner_category_specializations_category_code_fkey" FOREIGN KEY ("category_code") REFERENCES "practitioner_categories"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practitioner_category_specializations" ADD CONSTRAINT "practitioner_category_specializations_specialization_code_fkey" FOREIGN KEY ("specialization_code") REFERENCES "specializations"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practitioner_qualifications" ADD CONSTRAINT "practitioner_qualifications_practitioner_id_fkey" FOREIGN KEY ("practitioner_id") REFERENCES "practitioners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practitioner_qualifications" ADD CONSTRAINT "practitioner_qualifications_qualification_code_fkey" FOREIGN KEY ("qualification_code") REFERENCES "qualifications"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practitioner_specializations" ADD CONSTRAINT "practitioner_specializations_practitioner_id_fkey" FOREIGN KEY ("practitioner_id") REFERENCES "practitioners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practitioner_specializations" ADD CONSTRAINT "practitioner_specializations_specialization_code_fkey" FOREIGN KEY ("specialization_code") REFERENCES "specializations"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "record_versions" ADD CONSTRAINT "record_versions_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "record_versions" ADD CONSTRAINT "record_versions_changed_by_user_id_fkey" FOREIGN KEY ("changed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "record_correction_requests" ADD CONSTRAINT "record_correction_requests_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "record_correction_requests" ADD CONSTRAINT "record_correction_requests_requested_by_user_id_fkey" FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "record_correction_requests" ADD CONSTRAINT "record_correction_requests_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "record_correction_requests" ADD CONSTRAINT "record_correction_requests_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_change_requests" ADD CONSTRAINT "profile_change_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_change_requests" ADD CONSTRAINT "profile_change_requests_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_change_requests" ADD CONSTRAINT "profile_change_requests_practitioner_id_fkey" FOREIGN KEY ("practitioner_id") REFERENCES "practitioners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_change_requests" ADD CONSTRAINT "profile_change_requests_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_change_requests" ADD CONSTRAINT "profile_change_requests_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- CR-02 follow-up: practitioner DOB, manual PMDC checklist, and supporting evidence.
ALTER TABLE "practitioners"
  ADD COLUMN IF NOT EXISTS "date_of_birth" DATE,
  ADD COLUMN IF NOT EXISTS "pmdc_register_checked_by_user_id" UUID,
  ADD COLUMN IF NOT EXISTS "pmdc_register_checked_at" TIMESTAMPTZ(6);

ALTER TABLE "practitioners"
  ADD CONSTRAINT "practitioners_pmdc_checker_fkey"
  FOREIGN KEY ("pmdc_register_checked_by_user_id") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "practitioners_pmdc_checker_idx"
  ON "practitioners"("pmdc_register_checked_by_user_id");

ALTER TABLE "profile_change_requests"
  ADD COLUMN IF NOT EXISTS "supporting_document_id" UUID,
  ADD COLUMN IF NOT EXISTS "supporting_credential_id" UUID,
  ADD COLUMN IF NOT EXISTS "previous_value_encrypted" TEXT;

ALTER TABLE "profile_change_requests"
  ADD CONSTRAINT "profile_change_requests_supporting_document_fkey"
  FOREIGN KEY ("supporting_document_id") REFERENCES "document_references"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "profile_change_requests"
  ADD CONSTRAINT "profile_change_requests_supporting_credential_fkey"
  FOREIGN KEY ("supporting_credential_id") REFERENCES "practitioner_credentials"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

-- Preflight the existing rows before validating each NOT VALID check below.
-- Do not update legacy values automatically or delete records to satisfy checks.
SELECT id, fee_amount, fee_night_amount, fee_currency
FROM practitioner_roles
WHERE (fee_amount IS NOT NULL AND
       (fee_amount < 0 OR fee_amount > 50000 OR fee_amount <> TRUNC(fee_amount)))
   OR (fee_night_amount IS NOT NULL AND
       (fee_night_amount < 0 OR fee_night_amount > 50000 OR fee_night_amount <> TRUNC(fee_night_amount)))
   OR fee_currency <> 'PKR'
ORDER BY id;

SELECT id, registration_authority, registration_number
FROM practitioners
WHERE UPPER(BTRIM(COALESCE(registration_authority, 'PMDC'))) = 'PMDC'
  AND registration_number !~ '^[0-9]{1,7}-[A-Z]{1,2}$'
ORDER BY id;

SELECT id, date_of_birth
FROM patients
WHERE date_of_birth > CURRENT_DATE
   OR date_of_birth < CURRENT_DATE - INTERVAL '120 years'
ORDER BY id;

SELECT id, date_of_birth
FROM practitioners
WHERE date_of_birth > CURRENT_DATE
   OR date_of_birth < CURRENT_DATE - INTERVAL '120 years'
ORDER BY id;

SELECT practitioner_id, qualification_code, qualification_year
FROM practitioner_qualifications
WHERE qualification_year IS NOT NULL
  AND (qualification_year < 1900
       OR qualification_year > EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER)
ORDER BY practitioner_id, qualification_code;

SELECT id, id_type, issuing_country
FROM patient_identifiers
WHERE id_type IN ('passport'::"IdentifierType", 'foreign_national_id'::"IdentifierType")
  AND (issuing_country IS NULL OR issuing_country !~ '^[A-Z]{2}$')
ORDER BY id;

-- Safe additive input constraints. The NOT VALID checks protect new/changed
-- rows immediately; validate only after the preflight result is reviewed.
ALTER TABLE "practitioner_roles"
  ADD CONSTRAINT "practitioner_roles_fee_amount_pkr_check"
  CHECK ("fee_amount" IS NULL OR
    ("fee_amount" >= 0 AND "fee_amount" <= 50000 AND "fee_amount" = TRUNC("fee_amount")))
  NOT VALID;

ALTER TABLE "practitioner_roles"
  ADD CONSTRAINT "practitioner_roles_fee_night_amount_pkr_check"
  CHECK ("fee_night_amount" IS NULL OR
    ("fee_night_amount" >= 0 AND "fee_night_amount" <= 50000 AND "fee_night_amount" = TRUNC("fee_night_amount")))
  NOT VALID;

ALTER TABLE "practitioner_roles"
  ADD CONSTRAINT "practitioner_roles_fee_currency_pkr_check"
  CHECK ("fee_currency" = 'PKR')
  NOT VALID;

ALTER TABLE "patient_identifiers"
  ADD CONSTRAINT "patient_identifiers_identity_country_check"
  CHECK ("id_type" NOT IN ('passport'::"IdentifierType", 'foreign_national_id'::"IdentifierType")
    OR ("issuing_country" IS NOT NULL AND "issuing_country" ~ '^[A-Z]{2}$'))
  NOT VALID;

ALTER TABLE "practitioners"
  ADD CONSTRAINT "practitioners_pmdc_registration_format_check"
  CHECK (UPPER(BTRIM(COALESCE("registration_authority", 'PMDC'))) <> 'PMDC'
    OR "registration_number" ~ '^[0-9]{1,7}-[A-Z]{1,2}$')
  NOT VALID;

ALTER TABLE "practitioner_qualifications"
  ADD CONSTRAINT "practitioner_qualifications_year_check"
  CHECK ("qualification_year" IS NULL OR "qualification_year" >= 1900)
  NOT VALID;

ALTER TABLE "profile_change_requests"
  ADD CONSTRAINT "profile_change_requests_single_target_check"
  CHECK (num_nonnulls("patient_id", "practitioner_id", "organization_id") = 1)
  NOT VALID;

ALTER TABLE "profile_change_requests"
  ADD CONSTRAINT "profile_change_requests_value_storage_check"
  CHECK (CASE WHEN "field" = 'identity_number'
    THEN "new_value" IS NULL AND "new_value_encrypted" IS NOT NULL
    ELSE "new_value" IS NOT NULL AND "new_value_encrypted" IS NULL END)
  NOT VALID;

-- Cross-table qualification-year invariant; the year-based minimum is used
-- because the qualification record stores a year, not an exact graduation date.
CREATE OR REPLACE FUNCTION cr02_check_qualification_age() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  practitioner_dob DATE;
BEGIN
  IF NEW.qualification_year IS NULL THEN
    RETURN NEW;
  END IF;
  SELECT date_of_birth INTO practitioner_dob
    FROM practitioners WHERE id = NEW.practitioner_id;
  IF practitioner_dob IS NULL OR
     NEW.qualification_year < EXTRACT(YEAR FROM practitioner_dob)::INTEGER + 16 OR
     NEW.qualification_year > EXTRACT(YEAR FROM CURRENT_DATE)::INTEGER THEN
    RAISE EXCEPTION 'qualification year must be current or earlier and at least 16 years after date of birth'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "practitioner_qualifications_age_check"
  BEFORE INSERT OR UPDATE OF "qualification_year", "practitioner_id"
  ON "practitioner_qualifications"
  FOR EACH ROW EXECUTE FUNCTION cr02_check_qualification_age();

CREATE OR REPLACE FUNCTION cr02_check_practitioner_dob_qualifications() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM practitioner_qualifications pq
    WHERE pq.practitioner_id = NEW.id
      AND pq.qualification_year IS NOT NULL
      AND (NEW.date_of_birth IS NULL
        OR pq.qualification_year < EXTRACT(YEAR FROM NEW.date_of_birth)::INTEGER + 16)
  ) THEN
    RAISE EXCEPTION 'practitioner date of birth conflicts with an existing qualification year'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "practitioners_dob_qualification_check"
  BEFORE INSERT OR UPDATE OF "date_of_birth"
  ON "practitioners"
  FOR EACH ROW EXECUTE FUNCTION cr02_check_practitioner_dob_qualifications();

-- RLS is fail-closed. No DELETE policy is created for history or requests.
ALTER TABLE "record_versions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "record_versions" FORCE ROW LEVEL SECURITY;
CREATE POLICY "record_versions_select_policy" ON "record_versions" FOR SELECT
  USING ("patient_id" = app_patient_id()
    OR "patient_id" = ANY(app_authorized_patient_ids())
    OR app_is_admin() OR app_is_system());
CREATE POLICY "record_versions_insert_policy" ON "record_versions" FOR INSERT
  WITH CHECK ("changed_by_user_id" = app_user_id()
    OR app_is_admin() OR app_is_system());

ALTER TABLE "record_correction_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "record_correction_requests" FORCE ROW LEVEL SECURITY;
CREATE POLICY "record_correction_requests_select_policy" ON "record_correction_requests" FOR SELECT
  USING ("requested_by_user_id" = app_user_id()
    OR ("author_user_id" = app_user_id()
      AND "patient_id" = ANY(app_authorized_patient_ids()))
    OR app_is_admin() OR app_is_system());
CREATE POLICY "record_correction_requests_insert_policy" ON "record_correction_requests" FOR INSERT
  WITH CHECK ("patient_id" = app_patient_id()
    AND "requested_by_user_id" = app_user_id());
CREATE POLICY "record_correction_requests_update_policy" ON "record_correction_requests" FOR UPDATE
  USING ("author_user_id" = app_user_id()
    AND "patient_id" = ANY(app_authorized_patient_ids()) AND "status" = 'pending')
  WITH CHECK ("author_user_id" = app_user_id()
    AND "patient_id" = ANY(app_authorized_patient_ids())
    AND "reviewed_by_user_id" = app_user_id() AND "reviewed_at" IS NOT NULL
    AND "status" IN ('approved', 'rejected'));

ALTER TABLE "profile_change_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "profile_change_requests" FORCE ROW LEVEL SECURITY;
CREATE POLICY "profile_change_requests_select_policy" ON "profile_change_requests" FOR SELECT
  USING ("user_id" = app_user_id() OR app_is_admin() OR app_is_system());
CREATE POLICY "profile_change_requests_insert_policy" ON "profile_change_requests" FOR INSERT
  WITH CHECK ("user_id" = app_user_id() AND "status" = 'pending'
    AND "reviewed_by_user_id" IS NULL AND "reviewed_at" IS NULL);
CREATE POLICY "profile_change_requests_update_policy" ON "profile_change_requests" FOR UPDATE
  USING ("status" = 'pending' AND ("user_id" = app_user_id() OR app_is_admin()))
  WITH CHECK (("user_id" = app_user_id() AND "status" = 'cancelled'
      AND "reviewed_by_user_id" IS NULL AND "reviewed_at" IS NULL)
    OR (app_is_admin() AND "status" IN ('approved', 'rejected')
      AND "reviewed_by_user_id" = app_user_id() AND "reviewed_at" IS NOT NULL));

ALTER TABLE "practitioner_categories" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "practitioner_categories" FORCE ROW LEVEL SECURITY;
CREATE POLICY "practitioner_categories_select_policy" ON "practitioner_categories" FOR SELECT
  USING ("active" OR app_is_admin() OR app_is_system());
CREATE POLICY "practitioner_categories_admin_policy" ON "practitioner_categories"
  FOR ALL USING (app_is_admin() OR app_is_system())
  WITH CHECK (app_is_admin() OR app_is_system());

ALTER TABLE "qualifications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "qualifications" FORCE ROW LEVEL SECURITY;
CREATE POLICY "qualifications_select_policy" ON "qualifications" FOR SELECT
  USING ("active" OR app_is_admin() OR app_is_system());
CREATE POLICY "qualifications_admin_policy" ON "qualifications"
  FOR ALL USING (app_is_admin() OR app_is_system())
  WITH CHECK (app_is_admin() OR app_is_system());

ALTER TABLE "specializations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "specializations" FORCE ROW LEVEL SECURITY;
CREATE POLICY "specializations_select_policy" ON "specializations" FOR SELECT
  USING ("active" OR app_is_admin() OR app_is_system());
CREATE POLICY "specializations_admin_policy" ON "specializations"
  FOR ALL USING (app_is_admin() OR app_is_system())
  WITH CHECK (app_is_admin() OR app_is_system());

ALTER TABLE "practitioner_category_qualifications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "practitioner_category_qualifications" FORCE ROW LEVEL SECURITY;
CREATE POLICY "practitioner_category_qualifications_select_policy"
  ON "practitioner_category_qualifications" FOR SELECT
  USING ((EXISTS (SELECT 1 FROM practitioner_categories c WHERE c.code = category_code AND c.active)
        AND EXISTS (SELECT 1 FROM qualifications q WHERE q.code = qualification_code AND q.active))
    OR app_is_admin() OR app_is_system());
CREATE POLICY "practitioner_category_qualifications_admin_policy"
  ON "practitioner_category_qualifications" FOR ALL
  USING (app_is_admin() OR app_is_system())
  WITH CHECK (app_is_admin() OR app_is_system());

ALTER TABLE "practitioner_category_specializations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "practitioner_category_specializations" FORCE ROW LEVEL SECURITY;
CREATE POLICY "practitioner_category_specializations_select_policy"
  ON "practitioner_category_specializations" FOR SELECT
  USING ((EXISTS (SELECT 1 FROM practitioner_categories c WHERE c.code = category_code AND c.active)
        AND EXISTS (SELECT 1 FROM specializations q WHERE q.code = specialization_code AND q.active))
    OR app_is_admin() OR app_is_system());
CREATE POLICY "practitioner_category_specializations_admin_policy"
  ON "practitioner_category_specializations" FOR ALL
  USING (app_is_admin() OR app_is_system())
  WITH CHECK (app_is_admin() OR app_is_system());

ALTER TABLE "practitioner_qualifications" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "practitioner_qualifications" FORCE ROW LEVEL SECURITY;
CREATE POLICY "practitioner_qualifications_select_policy"
  ON "practitioner_qualifications" FOR SELECT
  USING (EXISTS (SELECT 1 FROM practitioners p
    WHERE p.id = "practitioner_qualifications"."practitioner_id"
      AND p.user_id = app_user_id())
    OR app_is_admin() OR app_is_system());
CREATE POLICY "practitioner_qualifications_modify_policy"
  ON "practitioner_qualifications" FOR ALL
  USING (app_is_admin() OR app_is_system())
  WITH CHECK (app_is_admin() OR app_is_system());

ALTER TABLE "practitioner_specializations" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "practitioner_specializations" FORCE ROW LEVEL SECURITY;
CREATE POLICY "practitioner_specializations_select_policy"
  ON "practitioner_specializations" FOR SELECT
  USING (EXISTS (SELECT 1 FROM practitioners p
    WHERE p.id = "practitioner_specializations"."practitioner_id"
      AND p.user_id = app_user_id())
    OR app_is_admin() OR app_is_system());
CREATE POLICY "practitioner_specializations_modify_policy"
  ON "practitioner_specializations" FOR ALL
  USING (app_is_admin() OR app_is_system())
  WITH CHECK (app_is_admin() OR app_is_system());

-- Author provenance is nullable for legacy data. Never infer an author from the organization.
ALTER TABLE "allergy_intolerances" ADD COLUMN "recorded_by_user_id" UUID
  REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "medication_statements" ADD COLUMN "recorded_by_user_id" UUID
  REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "document_references" ADD COLUMN "title" TEXT;

-- Review authority/number duplicates before applying the normalized unique index.
SELECT UPPER(BTRIM(COALESCE(registration_authority, 'PMDC'))) AS authority,
       COUNT(*) AS duplicate_count, ARRAY_AGG(id ORDER BY id) AS practitioner_ids
FROM practitioners
GROUP BY UPPER(BTRIM(COALESCE(registration_authority, 'PMDC'))),
         UPPER(BTRIM(registration_number))
HAVING COUNT(*) > 1;
CREATE UNIQUE INDEX "practitioners_authority_number_normalized_key"
  ON "practitioners" (UPPER(BTRIM(COALESCE("registration_authority", 'PMDC'))),
                      UPPER(BTRIM("registration_number")));

CREATE UNIQUE INDEX "record_correction_requests_pending_key"
  ON "record_correction_requests" ("patient_id", "record_type", "record_id", "author_user_id")
  WHERE "status" = 'pending';

-- The transaction context names exactly one pending correction. Recheck write
-- consent inside the database as well as in the service before releasing the data.
CREATE FUNCTION app_record_correction_allowed(
  target_patient UUID, target_type TEXT, target_id UUID
) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY INVOKER AS $$
  SELECT target_patient = ANY(app_authorized_patient_ids())
    AND EXISTS (
      SELECT 1
      FROM record_correction_requests r
      WHERE r.id = NULLIF(current_setting('app.record_correction_request_id', true), '')::UUID
        AND r.patient_id = target_patient AND r.record_type = target_type
        AND r.record_id = target_id AND r.status = 'pending'
        AND r.author_user_id = app_user_id()
        AND EXISTS (
          SELECT 1 FROM consents c
          WHERE c.patient_id = target_patient
            AND c.status = 'active' AND c.purpose = 'treatment' AND c.access_type = 'write'
            AND c.period_start <= statement_timestamp() AND c.period_end >= statement_timestamp()
            AND (c.data_type = 'all' OR c.data_type::TEXT = CASE target_type
              WHEN 'observation' THEN 'vitals'
              WHEN 'condition' THEN 'conditions'
              WHEN 'allergy' THEN 'allergies'
              WHEN 'medication_statement' THEN 'medications'
              WHEN 'document_reference' THEN 'documents'
            END)
            AND ((c.grantee_type = 'practitioner' AND c.grantee_id = app_practitioner_id())
              OR (c.grantee_type = 'organization' AND c.grantee_id = app_org_id()))
        )
    );
$$;

DO $$
DECLARE
  mapping RECORD;
BEGIN
  FOR mapping IN SELECT * FROM (VALUES
    ('observations', 'observation', 'recorded_by_user_id'),
    ('conditions', 'condition', 'recorded_by_user_id'),
    ('allergy_intolerances', 'allergy', 'recorded_by_user_id'),
    ('medication_statements', 'medication_statement', 'recorded_by_user_id'),
    ('document_references', 'document_reference', 'uploaded_by_user_id')
  ) AS entry(table_name, record_type, author_column)
  LOOP
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR UPDATE
       USING (%I = app_user_id() AND app_record_correction_allowed(patient_id, %L, id))
       WITH CHECK (%I = app_user_id() AND app_record_correction_allowed(patient_id, %L, id))',
      mapping.table_name || '_author_correction_policy', mapping.table_name,
      mapping.author_column, mapping.record_type, mapping.author_column, mapping.record_type
    );
  END LOOP;
END $$;

CREATE FUNCTION app_correction_outbox_allowed(
  target_patient UUID, fhir_type TEXT, target_id UUID
) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY INVOKER AS $$
  SELECT app_record_correction_allowed(target_patient, CASE fhir_type
    WHEN 'Observation' THEN 'observation'
    WHEN 'Condition' THEN 'condition'
    WHEN 'AllergyIntolerance' THEN 'allergy'
    WHEN 'MedicationStatement' THEN 'medication_statement'
    WHEN 'DocumentReference' THEN 'document_reference'
  END, target_id);
$$;

CREATE POLICY "fhir_sync_outbox_correction_select" ON "fhir_sync_outbox"
  FOR SELECT USING (app_correction_outbox_allowed("patient_id", "resource_type", "resource_id"));
CREATE POLICY "fhir_sync_outbox_correction_insert" ON "fhir_sync_outbox"
  FOR INSERT WITH CHECK ("action" = 'upsert'
    AND app_correction_outbox_allowed("patient_id", "resource_type", "resource_id"));
CREATE POLICY "fhir_sync_outbox_correction_update" ON "fhir_sync_outbox"
  FOR UPDATE USING (app_correction_outbox_allowed("patient_id", "resource_type", "resource_id"))
  WITH CHECK ("action" = 'upsert'
    AND app_correction_outbox_allowed("patient_id", "resource_type", "resource_id"));

-- Apply VALIDATE CONSTRAINT only after all corresponding preflight queries return no rows.
