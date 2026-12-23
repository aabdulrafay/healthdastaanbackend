-- Part A (G1 & G3): Additive schema changes for category credential rules and system settings
-- Recovery note: To roll back in an emergency, drop "system_settings" and drop "requires_registration_number" and "credential_requirements" from "practitioner_categories".
BEGIN;

ALTER TABLE "practitioner_categories"
  ADD COLUMN IF NOT EXISTS "requires_registration_number" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "credential_requirements" JSONB NOT NULL DEFAULT '[]'::jsonb;

CREATE TABLE IF NOT EXISTS "system_settings" (
  "key" TEXT NOT NULL,
  "value_json" JSONB NOT NULL,
  "updated_by_user_id" UUID,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "system_settings_pkey" PRIMARY KEY ("key")
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'system_settings_updated_by_user_id_fkey'
  ) THEN
    ALTER TABLE "system_settings"
      ADD CONSTRAINT "system_settings_updated_by_user_id_fkey"
      FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "system_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "system_settings" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "system_settings_select_policy" ON "system_settings";
CREATE POLICY "system_settings_select_policy" ON "system_settings"
  FOR SELECT USING (true);

DROP POLICY IF EXISTS "system_settings_admin_policy" ON "system_settings";
CREATE POLICY "system_settings_admin_policy" ON "system_settings"
  FOR ALL USING (app_is_admin() OR app_is_system())
  WITH CHECK (app_is_admin() OR app_is_system());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'healthdastaan_app') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE "system_settings" TO "healthdastaan_app";
  END IF;
END $$;

COMMIT;
