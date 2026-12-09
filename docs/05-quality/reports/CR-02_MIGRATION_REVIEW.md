# CR-02 Migration Review Package

> **Status:** Draft only; not approved or executable · **Last updated:** 2026-12-10

## Scope and provenance

[`CR-02_SCHEMA_DIFF_REVIEW.sql`](CR-02_SCHEMA_DIFF_REVIEW.sql) is a Prisma schema-only diff generated from the committed `HEAD` schema to the current uncommitted `prisma/schema.prisma`. It did not connect to a database. The draft contains additive enum, column, table, index, and foreign-key statements and no top-level `DROP`, `DELETE`, or `TRUNCATE` statements.

This is not a migration and must not be copied into an active migration directory or executed yet. It does not include required PostgreSQL RLS policies or the CR-02-09 database `CHECK` constraints. CR-02-10 registration and PMDC approval checks, complete CR-02-12 correction-request author workflows, and CR-02-13 field-lock/change-request workflows are also incomplete. The live Neon development schema and migration history were not inspected.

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

1. Complete application behavior and tests for CR-02-10 through CR-02-13; add the manual PMDC checklist columns and ensure approval cannot proceed until checks are recorded.
2. Add additive, fail-closed RLS policies to each new table. Policies must distinguish patient ownership, clinician access with current category consent, author-only correction responses, and verification-admin/super-admin change-request review.
3. Add only safe fee and identity constraints after the preflight results are reviewed. Qualification-year checks require a verified date-of-birth source; `Practitioner` currently has no date-of-birth field, so do not infer one.
4. Re-run a schema-only diff against the updated model. Review the SQL and generated migration together, including enum changes and every FK action.
5. Confirm the Neon development branch by a non-mutating connection check, create a restore point, and obtain explicit approval before applying any migration or seed.

## Recovery note

No migration has been applied. Before a future approved run, record the Neon project and development-branch identifiers, migration checksum, restore-point identifier, and preflight output. Prefer a forward-only compensating migration for additive schema changes; do not use `prisma migrate reset`, `prisma db push`, or destructive rollback SQL. If verification fails, stop application rollout, preserve the database and logs, and restore only through the approved Neon recovery procedure. Never target production.

## Current gate

**Blocked pending implementation, RLS/CHECK SQL, live development-branch confirmation, and explicit approval.** No database connection, preflight query, migration, or seed was run for this draft.
