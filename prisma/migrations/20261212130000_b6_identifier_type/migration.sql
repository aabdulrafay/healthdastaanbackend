-- Commit this enum change before the B6 lifecycle migration uses the value.
ALTER TYPE "IdentifierType" ADD VALUE IF NOT EXISTS 'foreign_national_id';
