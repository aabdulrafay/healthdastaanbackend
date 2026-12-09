# CR-02 Account Rules Verification Report

- **Date:** 2026-12-09
- **Repository:** `healthdastaanbackend`
- **Branch:** `feat/b1-account-rules`
- **Scope:** CR-02-01, CR-02-02, CR-02-03 and CR-02-05
- **Approval:** CR-02 was approved by the supervisor on 2026-12-09.

## Automated checks

| Check | Result |
|---|---|
| `npx tsc --noEmit` | PASS (exit 0) |
| `npx eslint 'src/**/*.ts' 'test/**/*.ts'` | PASS (exit 0) |
| `npm test -- --runInBand` | PASS: 38 suites, 334 tests |
| `npm run build` | PASS (exit 0) |
| `npm run openapi:export` | PASS; regenerated `docs/03-api/openapi.json` using synthetic configuration and an unreachable loopback database endpoint |
| Database-backed E2E | NOT RUN; no isolated test database was confirmed |

The E2E registration fixtures were updated for channel-specific verification and administrator phone requirements, and UC-01..UC-05 now asserts privacy-safe duplicate error codes. Those fixtures compile, but their behavior has not been verified against a database.

## Migration and environment gate

No migration was applied and no remote database was contacted. The four additive migration scripts are ready for review:

- [`20261208100000_pending_registration_dual_channels/migration.sql`](../../../prisma/migrations/20261208100000_pending_registration_dual_channels/migration.sql)
- [`20261208101000_admin_profile_full_name/migration.sql`](../../../prisma/migrations/20261208101000_admin_profile_full_name/migration.sql)
- [`20261208102000_registration_rate_limit_buckets/migration.sql`](../../../prisma/migrations/20261208102000_registration_rate_limit_buckets/migration.sql)
- [`20261208103000_pending_contact_changes/migration.sql`](../../../prisma/migrations/20261208103000_pending_contact_changes/migration.sql)

Each migration is additive and includes a recovery note. Review the SQL and confirm the Neon development branch before any application. Do not apply these changes to another database.

## Known requirement clarification

The SRS identifies organization registration and approval but does not define required fields by organization type. Confirm those fields with the supervisor before treating organization staff profile completeness as final.

## Promotion E2E regression follow-up

The promotion workflow's E2E step failed in run `164` before the fix below: `8` suites failed and `59` of `268` tests failed (`209` passed). OTP finalization failed because Prisma tried to deserialize PostgreSQL's `void` result from `pg_advisory_xact_lock` when called through `$queryRaw`.

The local fix changes the auth verification transaction's advisory-lock and `set_config` statements to `$executeRaw`, and updates the focused unit-test transaction mocks. Verification on `fix/pr38-promotion-conflicts`:

| Check | Result |
|---|---|
| ESLint on all changed TypeScript files | PASS |
| `npm test -- --runInBand src/modules/auth/auth.service.spec.ts` | PASS: 1 suite, 32 tests |
| `npm test -- --runInBand` | PASS: 38 suites, 334 tests |
| `npx tsc --noEmit` | PASS |
| `npm run build` | PASS |
| E2E suite compilation (`--testNamePattern='a^'`) | PASS: 16 suites / 268 tests loaded and skipped |
| `git diff --check` | PASS |
| Local database-backed E2E | NOT RUN; Docker engine unavailable |
| CI run `48228369246` after raw-query fix | FAIL: 5 of 16 suites; 19 of 268 tests. Other local fixes below are not in that run. |

The follow-up to run `48228369246` found that `ProfileCompletionGuard` ran before JWT authentication on decorated controllers, producing 401s; a local metadata/guard-order fix now runs it after authentication and role checks. The approval E2E fixture now includes the fields required to exercise the expected service behavior, and the outbox retry test isolates its pending row from nullable-ID entries. These fixes have not yet been rerun in CI. The run used its disposable PostgreSQL service; no Neon development or production database was contacted.
