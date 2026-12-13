# B6 migration review and recovery

> **Status:** Runnable SQL prepared. Execution awaits approval. · **Last updated:** 2026-12-12

## Package

- [Identifier enum migration](../../../prisma/migrations/20261212130000_b6_identifier_type/migration.sql) adds `foreign_national_id` in a separate migration. It must commit before the lifecycle migration uses the enum value.
- [Reference and lifecycle migration](../../../prisma/migrations/20261212130100_b6_reference_and_record_lifecycle/migration.sql) packages the schema, indexes, triggers, and fail-closed RLS from the [original SQL review](CR-02_SCHEMA_DIFF_REVIEW.sql). It uses a single transaction and adds no clinical reference data.
- [Read-only legacy preflight](B6_LEGACY_PREFLIGHT.sql) checks normalized registration duplicates, fee and date-of-birth bounds, identifier country data, RLS prerequisites, and the application role. It reads the pre-migration schema and avoids returning identifier values.

## Review before execution

1. Confirm the exact isolated Neon development branch and approved application role. Record the target and a restore point. The B2 and B3 migrations retain their separate deployment gates.
2. Obtain explicit approval to run the read-only preflight. Review returned rows with the data owner. Resolve any normalized registration collisions before creating the unique index. Record separately approved remediation for any other legacy findings. An existing passport may have no issuing country because the column is new.
3. Review and approve the migration files in order. The `NOT VALID` constraints protect new and updated rows without rewriting or automatically validating all legacy rows. Run legacy verification again after any approved remediation and obtain approval before validating them.
4. Keep practitioner reference mappings unseeded until clinical approval. On the approved target, verify application-role access, zero-context denial, correction transactions, qualification bounds, and outbox processing before enabling affected flows.

## Recovery

If the lifecycle migration fails, its transaction rolls back. The preceding additive enum value remains committed and can be left in place. If application rollout fails after both migrations commit, restore the prior application build and keep the additive tables, columns, and audit records. Record the migration checksums, preflight output and restore-point identifier. If recovery needs schema corrections, review a forward migration or use the approved Neon recovery procedure. Do not reset or push the schema, rewrite clinical records, or remove history as recovery.

No preflight query, migration, seed, or database-backed verification was executed in this task.
