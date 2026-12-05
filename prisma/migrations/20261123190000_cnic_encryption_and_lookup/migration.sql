-- AlterEnum
ALTER TYPE "IdentifierType" ADD VALUE IF NOT EXISTS 'cnic';

-- AlterTable
ALTER TABLE "patient_identifiers" ADD COLUMN IF NOT EXISTS "lookup_hash" TEXT;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "patient_identifiers_lookup_hash_idx" ON "patient_identifiers"("lookup_hash");

-- Backfill existing legacy cnic_hash records so lookup_hash contains their HMAC hash for duplicate detection
UPDATE "patient_identifiers"
SET "lookup_hash" = "value"
WHERE "lookup_hash" IS NULL
  AND "id_type"::text IN ('cnic_hash', 'cnic');

-- Comments
COMMENT ON COLUMN "patient_identifiers"."value" IS 'Stores AES-256-GCM encrypted CNIC (v1:nonce:tag:ciphertext) or standard plain external identifier. Raw CNIC is never stored in plaintext.';
COMMENT ON COLUMN "patient_identifiers"."lookup_hash" IS 'Deterministic HMAC-SHA256 fingerprint for fast duplicate detection and indexed lookup without decrypting every record.';
