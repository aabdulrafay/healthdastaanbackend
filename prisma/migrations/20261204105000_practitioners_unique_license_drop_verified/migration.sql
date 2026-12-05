-- Migration 11F: Add unique index on practitioners(registration_authority, registration_number) and drop legacy verified column
-- Recovery: ALTER TABLE "practitioners" ADD COLUMN "verified" BOOLEAN NOT NULL DEFAULT false; UPDATE "practitioners" SET "verified" = ("verification_status" = 'approved'); DROP INDEX IF EXISTS "practitioners_registration_authority_registration_number_key", "practitioners_normalized_authority_number_uidx";

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "practitioners"
    GROUP BY "registration_authority", "registration_number"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot add unique index: duplicate (registration_authority, registration_number) rows exist.';
  END IF;

  IF EXISTS (
    SELECT 1 FROM "practitioners"
    GROUP BY COALESCE(UPPER(BTRIM("registration_authority")), 'PMDC'), UPPER(BTRIM("registration_number"))
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION 'Cannot add normalized unique index: duplicate normalized practitioner licenses exist.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "practitioners_registration_authority_registration_number_key"
  ON "practitioners"("registration_authority", "registration_number");

CREATE UNIQUE INDEX IF NOT EXISTS "practitioners_normalized_authority_number_uidx"
  ON "practitioners"(
    COALESCE(UPPER(BTRIM("registration_authority")), 'PMDC'),
    UPPER(BTRIM("registration_number"))
  );

ALTER TABLE "practitioners" DROP COLUMN IF EXISTS "verified";
