# CR-02 Migration Review Package

> **Status:** Draft only; not approved or executable · **Last updated:** 2026-12-10

## Scope and provenance

[`CR-02_SCHEMA_DIFF_REVIEW.sql`](CR-02_SCHEMA_DIFF_REVIEW.sql) is a Prisma schema-only diff generated from the committed `HEAD` schema to the current uncommitted `prisma/schema.prisma`. It did not connect to a database. The draft contains additive enum, column, table, index, and foreign-key statements and no top-level `DROP`, `DELETE`, or `TRUNCATE` statements.

This is not a migration and must not be copied into an active migration directory or executed yet. The review SQL now includes the safe additive CR-02-09 `CHECK` constraints (fees, identity country, PMDC format, qualification year, change-request storage) and fail-closed PostgreSQL RLS policies with author, consent, reviewer and correction-outbox rules. All application-side CR-02-10 through CR-02-13 behavior is in place; clinical reference mappings remain unseeded proposals. The live Neon development schema and migration history were not inspected.

## Data preflight for a later approved development-branch migration

Run only after the team lead confirms the exact Neon development branch and approves the query. Review all returned rows; do not delete, merge, or rewrite existing practitioner registrations.

```sql
SELECT
  COALESCE(NULLIF(UPPER(BTRIM(registration_authority)), ''), 'PMDC') AS authority,
  UPPER(BTRIM(registration_number)) AS registration_number,
  COUNT(*) AS duplicate_count,
  ARRAY_AGG(id ORDER BY id) AS practitioner_ids
FROM practitioners
WHERE registration_number IS NOT NULL
  AND BTRIM(registration_number) <> ''
GROUP BY
  COALESCE(NULLIF(UPPER(BTRIM(registration_authority)), ''), 'PMDC'),
  UPPER(BTRIM(registration_number))
HAVING COUNT(*) > 1
ORDER BY authority, registration_number;
```

The Prisma schema already declares uniqueness on `(registration_authority, registration_number)`, but that does not prove that legacy values differing only by case or whitespace are clean. The query above is a read-only normalized duplicate check; no database result is available yet.

Before adding fee constraints, inspect existing day/night values and currencies:

```sql
SELECT id, fee_amount, fee_night_amount, fee_currency
FROM practitioner_roles
WHERE (fee_amount IS NOT NULL AND
       (fee_amount < 0 OR fee_amount > 50000 OR fee_amount <> TRUNC(fee_amount)))
   OR (fee_night_amount IS NOT NULL AND
       (fee_night_amount < 0 OR fee_night_amount > 50000 OR fee_night_amount <> TRUNC(fee_night_amount)))
   OR fee_currency <> 'PKR'
ORDER BY id;
```

No values may be rewritten to make a constraint pass. Resolve any returned rows with the owner and record the approved remediation separately before proposing the constraint.

## Required additions before review can be requested

1. Confirm the Neon development branch by a non-mutating connection check, create a restore point, and obtain explicit approval before applying any migration or seed.
2. Run every preflight query in the review SQL; review all returned rows with the data owner, and do not rewrite or delete legacy values to satisfy a constraint.
3. Verify that the RLS helper functions (`app_user_id`, `app_patient_id`, `app_authorized_patient_ids`, `app_is_admin`, `app_is_system`, and the correction helpers) exist in the target schema and that the application role has no `BYPASSRLS`.
4. Review the enum additions, foreign-key actions, `NOT VALID` constraints, and qualification-age triggers together with the generated Prisma migration. Apply `VALIDATE CONSTRAINT` only after the preflight is clean.
5. Keep clinical category, qualification and specialization rows unseeded until the proposed matrix is separately approved; use synthetic fixtures for tests.

## Recovery note

No migration has been applied. Before a future approved run, record the Neon project and development-branch identifiers, migration checksum, restore-point identifier, and preflight output. Prefer a forward-only compensating migration for additive schema changes; do not use `prisma migrate reset`, `prisma db push`, or destructive rollback SQL. If verification fails, stop application rollout, preserve the database and logs, and restore only through the approved Neon recovery procedure. Never target production.

## Current gate

**Blocked pending live development-branch confirmation, preflight review, and explicit approval.** The application and review SQL are drafted; no database connection, preflight query, migration, or seed was run for this draft.
