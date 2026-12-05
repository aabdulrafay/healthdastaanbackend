-- Migration 3: Row-Level Security (RLS) Configuration

-- ============================================================================
-- 1. SQL HELPER FUNCTIONS (STABLE)
-- ============================================================================

CREATE OR REPLACE FUNCTION app_user_id() RETURNS uuid STABLE LANGUAGE sql AS $$
  SELECT NULLIF(current_setting('app.user_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION app_org_id() RETURNS uuid STABLE LANGUAGE sql AS $$
  SELECT NULLIF(current_setting('app.current_org_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION app_patient_id() RETURNS uuid STABLE LANGUAGE sql AS $$
  SELECT NULLIF(current_setting('app.current_patient_id', true), '')::uuid;
$$;

CREATE OR REPLACE FUNCTION app_authorized_patient_ids() RETURNS uuid[] STABLE LANGUAGE plpgsql AS $$
DECLARE
  raw_val text;
BEGIN
  raw_val := NULLIF(current_setting('app.authorized_patient_ids', true), '');
  IF raw_val IS NULL OR btrim(raw_val) = '' THEN
    RETURN ARRAY[]::uuid[];
  END IF;
  RETURN string_to_array(raw_val, ',')::uuid[];
EXCEPTION WHEN OTHERS THEN
  RETURN ARRAY[]::uuid[];
END;
$$;

CREATE OR REPLACE FUNCTION app_identity_correction() RETURNS boolean STABLE LANGUAGE sql AS $$
  SELECT COALESCE(current_setting('app.identity_correction', true) = 'true', false);
$$;

-- ============================================================================
-- 2. ENABLE AND FORCE RLS ON ALL 23 PROTECTED TABLES
-- ============================================================================

DO $$
DECLARE
  tbl text;
  protected_tables text[] := ARRAY[
    'encounters',
    'observations',
    'conditions',
    'medication_requests',
    'medication_statements',
    'allergy_intolerances',
    'document_references',
    'fhir_resources',
    'appointments',
    'mood_entries',
    'assessments',
    'ai_conversations',
    'care_plans',
    'goals',
    'recommendations',
    'recommendation_feedback',
    'patient_embeddings',
    'immunizations',
    'procedures',
    'extraction_queue',
    'ratings',
    'reminders',
    'lifestyle_log'
  ];
BEGIN
  FOREACH tbl IN ARRAY protected_tables
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY;', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY;', tbl);
  END LOOP;
END;
$$;

-- ============================================================================
-- 3. POLICIES FOR STANDARD ORG/PAT TABLES (21 TABLES)
-- ============================================================================

DO $$
DECLARE
  tbl text;
  std_tables text[] := ARRAY[
    'encounters',
    'observations',
    'conditions',
    'medication_requests',
    'medication_statements',
    'allergy_intolerances',
    'document_references',
    'appointments',
    'mood_entries',
    'assessments',
    'ai_conversations',
    'care_plans',
    'recommendations',
    'recommendation_feedback',
    'patient_embeddings',
    'immunizations',
    'procedures',
    'extraction_queue',
    'ratings',
    'reminders',
    'lifestyle_log'
  ];
BEGIN
  FOREACH tbl IN ARRAY std_tables
  LOOP
    -- SELECT policy
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR SELECT USING (
        organization_id = app_org_id()
        OR patient_id = app_patient_id()
        OR patient_id = ANY(app_authorized_patient_ids())
        OR app_identity_correction()
      );',
      tbl || '_select_policy', tbl
    );

    -- INSERT policy
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR INSERT WITH CHECK (
        organization_id = app_org_id()
        OR patient_id = app_patient_id()
        OR app_identity_correction()
      );',
      tbl || '_insert_policy', tbl
    );

    -- UPDATE policy
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR UPDATE USING (
        organization_id = app_org_id()
        OR patient_id = app_patient_id()
        OR app_identity_correction()
      ) WITH CHECK (
        organization_id = app_org_id()
        OR patient_id = app_patient_id()
        OR app_identity_correction()
      );',
      tbl || '_update_policy', tbl
    );

    -- DELETE policy
    EXECUTE format(
      'CREATE POLICY %I ON %I FOR DELETE USING (
        organization_id = app_org_id()
        OR patient_id = app_patient_id()
        OR app_identity_correction()
      );',
      tbl || '_delete_policy', tbl
    );
  END LOOP;
END;
$$;

-- ============================================================================
-- 4. POLICIES FOR fhir_resources (PATIENT_ID CAN BE NULL)
-- ============================================================================

CREATE POLICY "fhir_resources_select_policy" ON "fhir_resources" FOR SELECT USING (
  organization_id = app_org_id()
  OR (patient_id IS NOT NULL AND (patient_id = app_patient_id() OR patient_id = ANY(app_authorized_patient_ids())))
  OR app_identity_correction()
);

CREATE POLICY "fhir_resources_insert_policy" ON "fhir_resources" FOR INSERT WITH CHECK (
  organization_id = app_org_id()
  OR (patient_id IS NOT NULL AND patient_id = app_patient_id())
  OR app_identity_correction()
);

CREATE POLICY "fhir_resources_update_policy" ON "fhir_resources" FOR UPDATE USING (
  organization_id = app_org_id()
  OR (patient_id IS NOT NULL AND patient_id = app_patient_id())
  OR app_identity_correction()
) WITH CHECK (
  organization_id = app_org_id()
  OR (patient_id IS NOT NULL AND patient_id = app_patient_id())
  OR app_identity_correction()
);

CREATE POLICY "fhir_resources_delete_policy" ON "fhir_resources" FOR DELETE USING (
  organization_id = app_org_id()
  OR (patient_id IS NOT NULL AND patient_id = app_patient_id())
  OR app_identity_correction()
);

-- ============================================================================
-- 5. POLICIES FOR goals (SCOPED VIA care_plans)
-- ============================================================================

CREATE POLICY "goals_select_policy" ON "goals" FOR SELECT USING (
  EXISTS (
    SELECT 1 FROM "care_plans" cp
    WHERE cp."id" = "goals"."care_plan_id"
      AND (
        cp."organization_id" = app_org_id()
        OR cp."patient_id" = app_patient_id()
        OR cp."patient_id" = ANY(app_authorized_patient_ids())
        OR app_identity_correction()
      )
  )
);

CREATE POLICY "goals_insert_policy" ON "goals" FOR INSERT WITH CHECK (
  EXISTS (
    SELECT 1 FROM "care_plans" cp
    WHERE cp."id" = "goals"."care_plan_id"
      AND (
        cp."organization_id" = app_org_id()
        OR cp."patient_id" = app_patient_id()
        OR app_identity_correction()
      )
  )
);

CREATE POLICY "goals_update_policy" ON "goals" FOR UPDATE USING (
  EXISTS (
    SELECT 1 FROM "care_plans" cp
    WHERE cp."id" = "goals"."care_plan_id"
      AND (
        cp."organization_id" = app_org_id()
        OR cp."patient_id" = app_patient_id()
        OR app_identity_correction()
      )
  )
) WITH CHECK (
  EXISTS (
    SELECT 1 FROM "care_plans" cp
    WHERE cp."id" = "goals"."care_plan_id"
      AND (
        cp."organization_id" = app_org_id()
        OR cp."patient_id" = app_patient_id()
        OR app_identity_correction()
      )
  )
);

CREATE POLICY "goals_delete_policy" ON "goals" FOR DELETE USING (
  EXISTS (
    SELECT 1 FROM "care_plans" cp
    WHERE cp."id" = "goals"."care_plan_id"
      AND (
        cp."organization_id" = app_org_id()
        OR cp."patient_id" = app_patient_id()
        OR app_identity_correction()
      )
  )
);
