-- CR-02-01: keep one independently verified OTP challenge per registration channel.
-- Recovery: this change only adds/backfills hash and lifecycle columns. Roll back the
-- application release if needed and leave these columns in place; no user rows are removed.

ALTER TABLE "pending_registrations"
  ADD COLUMN "phone_code_hash" TEXT,
  ADD COLUMN "phone_attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "phone_resend_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "phone_last_sent_at" TIMESTAMPTZ(6),
  ADD COLUMN "phone_expires_at" TIMESTAMPTZ(6),
  ADD COLUMN "phone_verified_at" TIMESTAMPTZ(6),
  ADD COLUMN "email_code_hash" TEXT,
  ADD COLUMN "email_attempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "email_resend_count" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "email_last_sent_at" TIMESTAMPTZ(6),
  ADD COLUMN "email_expires_at" TIMESTAMPTZ(6),
  ADD COLUMN "email_verified_at" TIMESTAMPTZ(6);

UPDATE "pending_registrations"
SET "phone_code_hash" = "code_hash",
    "phone_attempts" = "attempts",
    "phone_resend_count" = "resend_count",
    "phone_last_sent_at" = "last_sent_at",
    "phone_expires_at" = "expires_at"
WHERE "channel"::text = 'phone';

UPDATE "pending_registrations"
SET "email_code_hash" = "code_hash",
    "email_attempts" = "attempts",
    "email_resend_count" = "resend_count",
    "email_last_sent_at" = "last_sent_at",
    "email_expires_at" = "expires_at"
WHERE "channel"::text = 'email';
