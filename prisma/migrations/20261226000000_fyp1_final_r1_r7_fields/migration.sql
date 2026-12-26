-- Recovery note: To roll back in an emergency, drop the added nullable columns on
-- "patients", "practitioner_roles", and "api_clients". Enum value additions are
-- additive-only in PostgreSQL and safe to leave unused if rolled back.

ALTER TYPE "MemberStatus" ADD VALUE IF NOT EXISTS 'pending';
ALTER TYPE "MemberStatus" ADD VALUE IF NOT EXISTS 'declined';
ALTER TYPE "MemberStatus" ADD VALUE IF NOT EXISTS 'left';

ALTER TYPE "ApiClientStatus" ADD VALUE IF NOT EXISTS 'suspended';

ALTER TABLE "patients"
  ADD COLUMN IF NOT EXISTS "emergency_card_config" JSONB;

ALTER TABLE "practitioner_roles"
  ADD COLUMN IF NOT EXISTS "affiliation_status" TEXT NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS "requested_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "responded_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "left_at" TIMESTAMPTZ(6);

CREATE INDEX IF NOT EXISTS "practitioner_roles_affiliation_status_idx"
  ON "practitioner_roles"("organization_id", "affiliation_status");

ALTER TABLE "api_clients"
  ADD COLUMN IF NOT EXISTS "suspended_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "suspended_reason" TEXT;
