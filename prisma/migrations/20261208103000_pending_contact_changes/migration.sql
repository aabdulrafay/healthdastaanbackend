-- CR-02-01: stage contact changes until the new channel is verified.
-- Recovery: roll back the application release if needed; pending rows expire and
-- the additive table can remain without changing existing user contacts.

CREATE TABLE "pending_contact_changes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "channel" "VerificationChannel" NOT NULL,
    "new_value" TEXT NOT NULL,
    "code_hash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "last_sent_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    CONSTRAINT "pending_contact_changes_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "pending_contact_changes_user_id_fkey"
      FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "pending_contact_changes_user_id_channel_expires_at_idx"
  ON "pending_contact_changes"("user_id", "channel", "expires_at");
CREATE INDEX "pending_contact_changes_channel_new_value_idx"
  ON "pending_contact_changes"("channel", "new_value");

ALTER TABLE "pending_contact_changes" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "pending_contact_changes" FORCE ROW LEVEL SECURITY;

CREATE POLICY "pending_contact_changes_select_policy"
  ON "pending_contact_changes"
  FOR SELECT
  USING ("user_id" = app_user_id() OR app_is_admin() OR app_is_system());
CREATE POLICY "pending_contact_changes_insert_policy"
  ON "pending_contact_changes"
  FOR INSERT
  WITH CHECK ("user_id" = app_user_id() OR app_is_admin() OR app_is_system());
CREATE POLICY "pending_contact_changes_update_policy"
  ON "pending_contact_changes"
  FOR UPDATE
  USING ("user_id" = app_user_id() OR app_is_admin() OR app_is_system())
  WITH CHECK ("user_id" = app_user_id() OR app_is_admin() OR app_is_system());
CREATE POLICY "pending_contact_changes_delete_policy"
  ON "pending_contact_changes"
  FOR DELETE
  USING ("user_id" = app_user_id() OR app_is_admin() OR app_is_system());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'healthdastaan_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "pending_contact_changes" TO "healthdastaan_app";
  END IF;
END $$;
