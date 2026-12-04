-- Migration 11D: Add ConsentAccessType (read, write) to consents and include access_type in unique/perf indexes
-- Recovery: Recreate consents_active_unique_idx and idx_consents_check_perf without access_type (after resolving any concurrent read+write rows), drop access_type column and ConsentAccessType enum.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'ConsentAccessType') THEN
    CREATE TYPE "ConsentAccessType" AS ENUM ('read', 'write');
  END IF;
END $$;

-- Preserve all existing consents strictly as 'read' (never auto-grant write or convert write into read)
ALTER TABLE "consents"
  ADD COLUMN IF NOT EXISTS "access_type" "ConsentAccessType" NOT NULL DEFAULT 'read';

DROP INDEX IF EXISTS "consents_active_unique_idx";
CREATE UNIQUE INDEX "consents_active_unique_idx" ON "consents"
  ("patient_id", "grantee_type", "grantee_id", "data_type", "purpose", "access_type")
  WHERE "status" = 'active';

DROP INDEX IF EXISTS "idx_consents_check_perf";
CREATE INDEX "idx_consents_check_perf" ON "consents"
  ("patient_id", "grantee_type", "grantee_id", "status", "data_type", "purpose", "access_type", "period_start", "period_end");
