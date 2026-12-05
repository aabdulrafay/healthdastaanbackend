-- Migration 8: Consent and Audit Security Enhancements
-- Adds Row-Level Security to consents and audit_log tables,
-- duplicate active consent prevention index, and performance index.

-- 1. Helper functions for session variables
CREATE OR REPLACE FUNCTION app_practitioner_id() RETURNS uuid STABLE LANGUAGE sql AS $$
  SELECT NULLIF(current_setting('app.current_practitioner_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION app_is_context_set() RETURNS boolean STABLE LANGUAGE sql AS $$
  SELECT (
    NULLIF(current_setting('app.current_patient_id', true), '') IS NOT NULL
    OR NULLIF(current_setting('app.user_id', true), '') IS NOT NULL
    OR NULLIF(current_setting('app.current_practitioner_id', true), '') IS NOT NULL
    OR NULLIF(current_setting('app.current_org_id', true), '') IS NOT NULL
  );
$$;

-- 2. Row Level Security on 'consents' table
ALTER TABLE "consents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "consents" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "consents_select_policy" ON "consents";
CREATE POLICY "consents_select_policy" ON "consents" FOR SELECT USING (
  CASE 
    WHEN app_is_context_set() THEN (
      patient_id = app_patient_id()
      OR grantee_id = app_practitioner_id()
      OR grantee_id = app_org_id()
      OR patient_id = ANY(app_authorized_patient_ids())
      OR app_identity_correction()
    )
    ELSE true
  END
);

DROP POLICY IF EXISTS "consents_insert_policy" ON "consents";
CREATE POLICY "consents_insert_policy" ON "consents" FOR INSERT WITH CHECK (
  CASE 
    WHEN app_is_context_set() THEN (
      patient_id = app_patient_id()
      OR app_identity_correction()
    )
    ELSE true
  END
);

DROP POLICY IF EXISTS "consents_update_policy" ON "consents";
CREATE POLICY "consents_update_policy" ON "consents" FOR UPDATE USING (
  CASE 
    WHEN app_is_context_set() THEN (
      patient_id = app_patient_id()
      OR app_identity_correction()
    )
    ELSE true
  END
) WITH CHECK (
  CASE 
    WHEN app_is_context_set() THEN (
      patient_id = app_patient_id()
      OR app_identity_correction()
    )
    ELSE true
  END
);

-- 3. Row Level Security on 'audit_log' table
ALTER TABLE "audit_log" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "audit_log" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "audit_log_select_policy" ON "audit_log";
CREATE POLICY "audit_log_select_policy" ON "audit_log" FOR SELECT USING (
  CASE 
    WHEN app_is_context_set() THEN (
      patient_id = app_patient_id()
      OR actor_user_id = app_user_id()
      OR organization_id = app_org_id()
      OR app_identity_correction()
    )
    ELSE true
  END
);

DROP POLICY IF EXISTS "audit_log_insert_policy" ON "audit_log";
CREATE POLICY "audit_log_insert_policy" ON "audit_log" FOR INSERT WITH CHECK (true);

-- 4. Duplicate active consent prevention (partial unique index)
CREATE UNIQUE INDEX IF NOT EXISTS "consents_active_unique_idx" ON "consents"
  ("patient_id", "grantee_type", "grantee_id", "data_type", "purpose")
  WHERE "status" = 'active';

-- 5. Performance composite index for consent evaluation
CREATE INDEX IF NOT EXISTS "idx_consents_check_perf" ON "consents"
  ("patient_id", "grantee_type", "grantee_id", "status", "data_type", "purpose", "period_start", "period_end");
