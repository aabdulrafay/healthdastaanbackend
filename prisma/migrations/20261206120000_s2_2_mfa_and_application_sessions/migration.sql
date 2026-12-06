-- S2-2 Migration: Admin TOTP MFA (S2-01), Practitioner Application Sessions & Rejections (S2-05), and Organization Staged Registration (S2-06)

-- 1. Support 'organization' in pending_registrations.registration_type safely
CREATE TYPE "PendingRegistrationType" AS ENUM ('patient', 'practitioner', 'organization');

ALTER TABLE "pending_registrations"
  ALTER COLUMN "registration_type" TYPE "PendingRegistrationType"
  USING ("registration_type"::text::"PendingRegistrationType");

-- 2. Admin MFA step-replay prevention & enrollment timestamp on users
ALTER TABLE "users"
  ADD COLUMN "mfa_enrolled_at" TIMESTAMPTZ(6),
  ADD COLUMN "mfa_last_used_step" INTEGER;

-- 3. Session-bound MFA verification state on refresh_tokens
ALTER TABLE "refresh_tokens"
  ADD COLUMN "mfa_verified" BOOLEAN NOT NULL DEFAULT false;

-- 4. Applicant-safe rejection reason & resubmission tracking on practitioners
ALTER TABLE "practitioners"
  ADD COLUMN "rejection_reason" TEXT,
  ADD COLUMN "resubmitted_at" TIMESTAMPTZ(6);

-- 5. Admin MFA Challenges table
CREATE TABLE "mfa_challenges" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "purpose" TEXT NOT NULL,
    "pending_secret_encrypted" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "ip_address" TEXT,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "mfa_challenges_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "mfa_challenges_user_id_idx" ON "mfa_challenges"("user_id");
CREATE INDEX "mfa_challenges_expires_at_idx" ON "mfa_challenges"("expires_at");

ALTER TABLE "mfa_challenges"
  ADD CONSTRAINT "mfa_challenges_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 6. Admin MFA Recovery Codes table (hashed, single-use)
CREATE TABLE "mfa_recovery_codes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "code_hash" TEXT NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "mfa_recovery_codes_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "mfa_recovery_codes_user_id_code_hash_idx" ON "mfa_recovery_codes"("user_id", "code_hash");

ALTER TABLE "mfa_recovery_codes"
  ADD CONSTRAINT "mfa_recovery_codes_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 7. Limited Practitioner Application Sessions table (revocable 10m scope)
CREATE TABLE "application_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'practitioner_application',
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "application_sessions_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "application_sessions_user_id_idx" ON "application_sessions"("user_id");
CREATE INDEX "application_sessions_expires_at_idx" ON "application_sessions"("expires_at");

ALTER TABLE "application_sessions"
  ADD CONSTRAINT "application_sessions_user_id_fkey"
  FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 8. Grant runtime DML permissions to restricted role healthdastaan_app
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'healthdastaan_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "mfa_challenges" TO "healthdastaan_app";
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "mfa_recovery_codes" TO "healthdastaan_app";
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "application_sessions" TO "healthdastaan_app";
  END IF;
END $$;
