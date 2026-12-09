-- CR-02-02: persist privacy-safe registration rate-limit counters.
-- key_hash contains an HMAC only; raw IP addresses and identifiers are not stored.
-- Recovery: roll back the application release if needed; retain the table and counters.

CREATE TABLE "registration_rate_limit_buckets" (
    "scope" TEXT NOT NULL,
    "key_hash" TEXT NOT NULL,
    "window_from" TIMESTAMPTZ(6) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "registration_rate_limit_buckets_pkey"
      PRIMARY KEY ("scope", "key_hash", "window_from")
);

CREATE INDEX "registration_rate_limit_buckets_window_from_idx"
  ON "registration_rate_limit_buckets"("window_from");

ALTER TABLE "registration_rate_limit_buckets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "registration_rate_limit_buckets" FORCE ROW LEVEL SECURITY;

CREATE POLICY "registration_rate_limit_buckets_system_policy"
  ON "registration_rate_limit_buckets"
  FOR ALL
  USING (app_is_system())
  WITH CHECK (app_is_system());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'healthdastaan_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "registration_rate_limit_buckets" TO "healthdastaan_app";
  END IF;
END $$;
