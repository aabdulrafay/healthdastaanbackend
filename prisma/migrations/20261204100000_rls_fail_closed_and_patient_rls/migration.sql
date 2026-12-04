-- Migration 11A: Fail-closed RLS for consents and audit_log + Admin/System helpers + RLS on patients & patient_identifiers
-- Recovery: Re-apply 20261116183000 policies for consents/audit_log, DISABLE ROW LEVEL SECURITY on patients/patient_identifiers, and DROP app_is_admin()/app_is_system().

-- 1. Admin & System session context helper functions
CREATE OR REPLACE FUNCTION app_is_admin() RETURNS boolean STABLE LANGUAGE sql AS $$
  SELECT COALESCE(current_setting('app.is_admin', true) = 'true', false);
$$;

CREATE OR REPLACE FUNCTION app_is_system() RETURNS boolean STABLE LANGUAGE sql AS $$
  SELECT COALESCE(current_setting('app.system_context', true) = 'true', false);
$$;

-- 2. Replace fail-open policies on 'consents' (remove ELSE true)
DROP POLICY IF EXISTS "consents_select_policy" ON "consents";
CREATE POLICY "consents_select_policy" ON "consents" FOR SELECT USING (
  patient_id = app_patient_id()
  OR grantee_id = app_practitioner_id()
  OR grantee_id = app_org_id()
  OR patient_id = ANY(app_authorized_patient_ids())
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

DROP POLICY IF EXISTS "consents_insert_policy" ON "consents";
CREATE POLICY "consents_insert_policy" ON "consents" FOR INSERT WITH CHECK (
  patient_id = app_patient_id()
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

DROP POLICY IF EXISTS "consents_update_policy" ON "consents";
CREATE POLICY "consents_update_policy" ON "consents" FOR UPDATE USING (
  patient_id = app_patient_id()
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
) WITH CHECK (
  patient_id = app_patient_id()
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

-- 3. Replace fail-open policies on 'audit_log' (remove ELSE true and WITH CHECK (true))
DROP POLICY IF EXISTS "audit_log_select_policy" ON "audit_log";
CREATE POLICY "audit_log_select_policy" ON "audit_log" FOR SELECT USING (
  patient_id = app_patient_id()
  OR actor_user_id = app_user_id()
  OR organization_id = app_org_id()
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

DROP POLICY IF EXISTS "audit_log_insert_policy" ON "audit_log";
CREATE POLICY "audit_log_insert_policy" ON "audit_log" FOR INSERT WITH CHECK (
  actor_user_id = app_user_id()
  OR patient_id = app_patient_id()
  OR organization_id = app_org_id()
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

-- 4. Enable and FORCE RLS on 'patients'
ALTER TABLE "patients" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "patients" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "patients_select_policy" ON "patients";
CREATE POLICY "patients_select_policy" ON "patients" FOR SELECT USING (
  id = app_patient_id()
  OR user_id = app_user_id()
  OR created_by_organization_id = app_org_id()
  OR id = ANY(app_authorized_patient_ids())
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

DROP POLICY IF EXISTS "patients_insert_policy" ON "patients";
CREATE POLICY "patients_insert_policy" ON "patients" FOR INSERT WITH CHECK (
  id = app_patient_id()
  OR user_id = app_user_id()
  OR created_by_organization_id = app_org_id()
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

DROP POLICY IF EXISTS "patients_update_policy" ON "patients";
CREATE POLICY "patients_update_policy" ON "patients" FOR UPDATE USING (
  id = app_patient_id()
  OR user_id = app_user_id()
  OR created_by_organization_id = app_org_id()
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
) WITH CHECK (
  id = app_patient_id()
  OR user_id = app_user_id()
  OR created_by_organization_id = app_org_id()
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

DROP POLICY IF EXISTS "patients_delete_policy" ON "patients";
CREATE POLICY "patients_delete_policy" ON "patients" FOR DELETE USING (
  app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

-- 5. Enable and FORCE RLS on 'patient_identifiers'
ALTER TABLE "patient_identifiers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "patient_identifiers" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "patient_identifiers_select_policy" ON "patient_identifiers";
CREATE POLICY "patient_identifiers_select_policy" ON "patient_identifiers" FOR SELECT USING (
  patient_id = app_patient_id()
  OR organization_id = app_org_id()
  OR patient_id = ANY(app_authorized_patient_ids())
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

DROP POLICY IF EXISTS "patient_identifiers_insert_policy" ON "patient_identifiers";
CREATE POLICY "patient_identifiers_insert_policy" ON "patient_identifiers" FOR INSERT WITH CHECK (
  patient_id = app_patient_id()
  OR organization_id = app_org_id()
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

DROP POLICY IF EXISTS "patient_identifiers_update_policy" ON "patient_identifiers";
CREATE POLICY "patient_identifiers_update_policy" ON "patient_identifiers" FOR UPDATE USING (
  patient_id = app_patient_id()
  OR organization_id = app_org_id()
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
) WITH CHECK (
  patient_id = app_patient_id()
  OR organization_id = app_org_id()
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

DROP POLICY IF EXISTS "patient_identifiers_delete_policy" ON "patient_identifiers";
CREATE POLICY "patient_identifiers_delete_policy" ON "patient_identifiers" FOR DELETE USING (
  patient_id = app_patient_id()
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);
