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
| CI run `48239769335` | PASS: backend lint, 38 unit suites / 334 tests, migrations, seed, restricted-role provisioning, build, OpenAPI verification, and 16 E2E suites / 268 tests |
| Docker Build Check `48239769312` | PASS |
| Documentation `48239769316` | PASS |
| AI Service CI `48239769306` | PASS |

CI run `48239769335` validates the guard ordering and completed fixtures; all backend checks and E2E tests passed. The workflow used its disposable PostgreSQL service; no Neon development or production database was contacted. The four additive Prisma migrations remain unapplied on Neon pending the approved migration review.

## Main branch container scan follow-up

Main commit `37ef4ec` failed the `Security - Container Scan` workflow (`48270051976`) on the AI service image. Trivy reported two HIGH package findings for `CVE-2026-136270` in Debian `libc-bin` and `libc6`, installed as `2.41-12+deb13u5`; the scanner lists `2.41-12+deb13u6` as fixed. The Dockerfile refreshed OpenSSL/zstd but did not include the glibc packages in its `--only-upgrade` list.

The fix on `fix/container-scan-libc` adds `libc-bin` and `libc6` to that targeted upgrade list. Local Docker validation was unavailable because the Docker daemon was not running. PR #41 (`fix/container-scan-libc` → `development`) completed with **15/15 checks passing**, including both Trivy image scans in run `48271152949`, image build checks, backend lint/unit/E2E, Python Ruff/pytest, dependency audits, CodeQL, Gitleaks, and Markdown link validation. The original main CD pipeline (`48270052588`) has since completed successfully. The security fix remains unmerged; the failing main container scan (`48270051976`) is historical and main will remain unchanged until PR #41 is merged.
