-- Migration 2: Custom Constraints, Partial Indexes, Triggers, and Comments

-- ============================================================================
-- 1. CHECK CONSTRAINTS
-- ============================================================================

-- users: email IS NOT NULL OR phone IS NOT NULL; email = lower(email)
ALTER TABLE "users"
  ADD CONSTRAINT "chk_users_email_or_phone" CHECK ("email" IS NOT NULL OR "phone" IS NOT NULL),
  ADD CONSTRAINT "chk_users_email_lowercase" CHECK ("email" IS NULL OR "email" = lower("email"));

-- mood_entries: mood BETWEEN 1 AND 5; energy BETWEEN 1 AND 5 (when not null)
ALTER TABLE "mood_entries"
  ADD CONSTRAINT "chk_mood_entries_mood_range" CHECK ("mood" BETWEEN 1 AND 5),
  ADD CONSTRAINT "chk_mood_entries_energy_range" CHECK ("energy" IS NULL OR ("energy" BETWEEN 1 AND 5));

-- recommendation_feedback.fit_score BETWEEN 1 AND 5
ALTER TABLE "recommendation_feedback"
  ADD CONSTRAINT "chk_recommendation_feedback_fit_score" CHECK ("fit_score" BETWEEN 1 AND 5);

-- ratings.score BETWEEN 1 AND 5
ALTER TABLE "ratings"
  ADD CONSTRAINT "chk_ratings_score_range" CHECK ("score" BETWEEN 1 AND 5);

-- availability_slots: end_time > start_time
ALTER TABLE "availability_slots"
  ADD CONSTRAINT "chk_availability_slots_time_order" CHECK ("end_time" > "start_time");

-- appointments: end_time > start_time
ALTER TABLE "appointments"
  ADD CONSTRAINT "chk_appointments_time_order" CHECK ("end_time" > "start_time");

-- encounters: period_end IS NULL OR period_end >= period_start
ALTER TABLE "encounters"
  ADD CONSTRAINT "chk_encounters_period_order" CHECK ("period_end" IS NULL OR "period_end" >= "period_start");

-- consents: period_end > period_start
ALTER TABLE "consents"
  ADD CONSTRAINT "chk_consents_period_order" CHECK ("period_end" > "period_start");

-- observations: value_numeric IS NOT NULL OR value_string IS NOT NULL OR components IS NOT NULL
ALTER TABLE "observations"
  ADD CONSTRAINT "chk_observations_has_value" CHECK (
    "value_numeric" IS NOT NULL OR
    "value_string" IS NOT NULL OR
    "components" IS NOT NULL
  );

-- assessments: score >= 0
ALTER TABLE "assessments"
  ADD CONSTRAINT "chk_assessments_score_non_negative" CHECK ("score" >= 0);

-- ============================================================================
-- 2. PARTIAL UNIQUE INDEXES
-- ============================================================================

-- Partial unique on (organization_id, fhir_id) WHERE fhir_id IS NOT NULL on clinical tables
CREATE UNIQUE INDEX "encounters_org_fhir_id_uidx" ON "encounters" ("organization_id", "fhir_id") WHERE "fhir_id" IS NOT NULL;
CREATE UNIQUE INDEX "observations_org_fhir_id_uidx" ON "observations" ("organization_id", "fhir_id") WHERE "fhir_id" IS NOT NULL;
CREATE UNIQUE INDEX "conditions_org_fhir_id_uidx" ON "conditions" ("organization_id", "fhir_id") WHERE "fhir_id" IS NOT NULL;
CREATE UNIQUE INDEX "medication_requests_org_fhir_id_uidx" ON "medication_requests" ("organization_id", "fhir_id") WHERE "fhir_id" IS NOT NULL;
CREATE UNIQUE INDEX "medication_statements_org_fhir_id_uidx" ON "medication_statements" ("organization_id", "fhir_id") WHERE "fhir_id" IS NOT NULL;
CREATE UNIQUE INDEX "allergy_intolerances_org_fhir_id_uidx" ON "allergy_intolerances" ("organization_id", "fhir_id") WHERE "fhir_id" IS NOT NULL;
CREATE UNIQUE INDEX "document_references_org_fhir_id_uidx" ON "document_references" ("organization_id", "fhir_id") WHERE "fhir_id" IS NOT NULL;
CREATE UNIQUE INDEX "immunizations_org_fhir_id_uidx" ON "immunizations" ("organization_id", "fhir_id") WHERE "fhir_id" IS NOT NULL;
CREATE UNIQUE INDEX "procedures_org_fhir_id_uidx" ON "procedures" ("organization_id", "fhir_id") WHERE "fhir_id" IS NOT NULL;

-- appointments: UNIQUE (slot_id) WHERE slot_id IS NOT NULL AND status IN ('pending','booked','arrived')
CREATE UNIQUE INDEX "appointments_slot_id_active_uidx" ON "appointments" ("slot_id")
  WHERE "slot_id" IS NOT NULL AND "status" IN ('pending', 'booked', 'arrived');

-- ============================================================================
-- 3. PARTIAL INDEXES
-- ============================================================================

-- refresh_tokens: (user_id) WHERE revoked_at IS NULL
CREATE INDEX "refresh_tokens_active_user_idx" ON "refresh_tokens" ("user_id") WHERE "revoked_at" IS NULL;

-- verification_codes: (user_id, purpose) WHERE consumed_at IS NULL
CREATE INDEX "verification_codes_unconsumed_idx" ON "verification_codes" ("user_id", "purpose") WHERE "consumed_at" IS NULL;

-- ============================================================================
-- 4. GIN INDEX ON fhir_resources.json
-- ============================================================================

CREATE INDEX "fhir_resources_json_gin_idx" ON "fhir_resources" USING GIN ("json" jsonb_path_ops);

-- ============================================================================
-- 5. VECTOR INDEXES (HNSW with vector_cosine_ops)
-- ============================================================================

CREATE INDEX "knowledge_chunks_embedding_hnsw_idx" ON "knowledge_chunks" USING hnsw ("embedding" vector_cosine_ops);
CREATE INDEX "patient_embeddings_embedding_hnsw_idx" ON "patient_embeddings" USING hnsw ("embedding" vector_cosine_ops);

-- ============================================================================
-- 6. APPEND-ONLY TRIGGERS (audit_log and patient_merge_history)
-- ============================================================================

CREATE OR REPLACE FUNCTION reject_append_only_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only: UPDATE and DELETE operations are forbidden.', TG_TABLE_NAME;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_log_prevent_mutation
BEFORE UPDATE OR DELETE ON "audit_log"
FOR EACH ROW EXECUTE FUNCTION reject_append_only_mutation();

CREATE TRIGGER patient_merge_history_prevent_mutation
BEFORE UPDATE OR DELETE ON "patient_merge_history"
FOR EACH ROW EXECUTE FUNCTION reject_append_only_mutation();

-- ============================================================================
-- 7. SQL COMMENTS ON COLUMNS
-- ============================================================================

COMMENT ON COLUMN "patient_identifiers"."value" IS 'Never store raw CNIC in plaintext. Only HMAC-SHA256 hash or external identifier goes here.';
COMMENT ON COLUMN "ai_conversations"."signals" IS 'Extracted signals only. Storing raw chat transcripts is forbidden pending architectural review.';
COMMENT ON COLUMN "consents"."grantee_id" IS 'Polymorphic UUID referring to either an organization or a practitioner. No foreign key constraint.';
COMMENT ON COLUMN "practitioner_credentials"."file_key" IS 'Cloudflare R2 object key. The database stores only the key, never file content.';
