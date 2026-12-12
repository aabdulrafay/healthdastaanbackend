# B3 test-mode appointment payment verification

> **Status:** Current · **Last updated:** 2026-12-11

Scope is CR-02-07 on the backend working tree based on `6942d45`. B2 was verified in development before B3 work began. Client repositories are outside this verification.

## Requirement evidence

| Requirement | Verification |
|---|---|
| Server fee and legacy compatibility | The B3 HTTP suite covers the original booking payload, rejection of an injected amount and the published Karachi night fee. The payment unit tests cover exact paisa conversion and invalid currency, precision and missing fees. |
| Holds and idempotency | The HTTP suite exercises the production booking and checkout services with in-memory storage, including parallel booking submissions, checkout retry, an expired hold with or without checkout, and late success after expiry. PostgreSQL lock semantics require isolated database verification. |
| Verified webhook and refunds | The HTTP suite sends signed raw request bytes, a tampered request, a repeated event, and simulated failure and cancellation. It also verifies mock refund on cancellation. Unit tests verify exact-byte signing and outcome validation. |
| Restricted access, staff and audit | The HTTP suite covers patient ownership, assigned clinician status-only access, staff clinic payment recording, admin MFA, audit events, feature fallback, and the simulation route's non-mock 404. |
| Additive SQL | Offline Prisma schema comparison confirmed the structural additions. RLS policies, constraints and recovery notes are linked below. Existing appointments have no backfill. |

## Local results

| Check | Result | Evidence |
|---|---|---|
| B3 isolated HTTP | PASS | 12 tests in `test/payments-b3.e2e-spec.ts` on the focused rerun. The final fixture includes the verified slot organization and the database’s default PKR currency. |
| B2 and application HTTP regression | PASS | 12 tests across `test/b2-sessions.e2e-spec.ts` and `test/app.e2e-spec.ts`. |
| Unit and regression tests | PASS | 46 suites and 410 tests in the main run. The two new payment unit tests also passed in a focused run. |
| Prisma generation, validation and offline model diff | PASS | Commands exited 0. The model diff matched the additive table, enum values, appointment columns and indexes. |
| PostgreSQL integration and migration | BLOCKED / not executed | Local connection metadata points to loopback port 55484, which returned `ECONNREFUSED`. A Neon development endpoint could not be verified. Database-backed RLS and concurrency remain unverified. |
| TypeScript and lint | PASS | Type checking and ESLint exited 0. |
| Build and OpenAPI export | PASS | Both commands exited 0. All seven new payment operations and their schemas are in OpenAPI. |
| Git whitespace check | PASS | `git diff --check` exited 0. |

[Migration SQL](../../../prisma/migrations/20261211120000_test_appointment_payments/migration.sql) · [Recovery notes](../../02-architecture/DATABASE.md#b3-payment-migration-review-and-recovery) · [API guide](../../03-api/guides/APPOINTMENTS.md#test-mode-appointment-payments-cr-02-07)

## Final access and transaction review

- The revised SQL binds patient access to the owning user, restricts admin reads to active, unlocked, MFA-enrolled support, compliance, and super-admin accounts, and requires a matching payable appointment and fee for patient inserts. Clinician status reads use scoped appointment RLS context. The session MFA guard continues to apply to admin requests.
- The SQL requires a valid pending hold and adds a partial unique index on held slots. Cancellation checks the start time after locking the appointment and clears the hold in the cancellation update. Transaction review confirmed that checkout, webhook retries, expiry, clinic payment and refunds use the appointment row as the serialization point. PostgreSQL execution of the revised constraints and policy checks remains **BLOCKED** because the Neon development target is unverified and the configured loopback connection was unavailable.
- Affected suites passed with 16 unit tests and 14 isolated HTTP tests. The new cases verify `getStatus`, automatic sweeps, overlap prevention, worker shutdown, and admin read access for `compliance_admin` and `super_admin`. A separate assertion denies `verification_admin`. Targeted ESLint and `git diff --check` passed. The SQL was reviewed without execution.
