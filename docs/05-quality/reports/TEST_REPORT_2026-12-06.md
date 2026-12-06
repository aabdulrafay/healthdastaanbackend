# S2-2 practitioner authentication contract verification

> **Last updated:** 2026-12-06

Branch `fix/s2-2-auth-contract` starts at `ca75325` from `origin/development`. The checks cover `UC-03-MF3` and `UC-03-MR2`.

| Verification | Result |
| --- | --- |
| `npm run lint` | PASS |
| `npx tsc --noEmit` | PASS |
| `npm test -- --runInBand` | PASS, 267 tests in 29 suites |
| `npm run test:e2e` | PASS, 254 tests in 15 suites, including all 14 database RLS tests |
| `npm run build` | PASS |
| `npm run openapi:export` | PASS, two byte-identical exports. Only the login and OTP verification operations differ semantically from development. |
| `git diff --check` | PASS |

`auth-contract.spec.ts` checks the generated response schemas, including the ordinary responses and the pending and rejected practitioner variants. `s2-2-security.e2e-spec.ts` asserts the top-level OTP, pending login, and rejected login bodies and exercises the application credential's authorization limits.

The E2E environment used isolated PostgreSQL 18.4 with pgvector, all 19 repository migrations, seeded synthetic data, and the repository's `NOSUPERUSER`/`NOBYPASSRLS` application role. `RUN_DB_TESTS=true` enabled the database RLS suite.

The first native PostgreSQL run passed 253 tests and failed the readiness assertion with FHIR unavailable. The rerun used a loopback fixture for `GET /fhir/metadata`.

## Organization OTP and wrong-portal contracts

Branch `fix/s2-2-remaining-contracts` starts at `50f4488` from `origin/development`. The checks cover `UC-M8-01` organization registration and portal eligibility for `UC-M1-04` and `UC-02-MR6`.

`auth-contract.spec.ts` checks the generated organization `201` and login `403` schemas. `s2-2-security.e2e-spec.ts` exercises organization staging, invalid OTP, patient and admin destinations, invalid credentials, and account suspension. The filter tests check that unrelated errors, routes, and unsupported destination values cannot forward the field.

| Verification | Result |
| --- | --- |
| `npm run lint` | PASS |
| `npx tsc --noEmit` | PASS |
| `npm test -- --runInBand` | PASS, 271 tests in 29 suites |
| `npm run test:e2e` | PASS, 256 tests in 15 suites, including all 14 database RLS tests |
| `npm run build` | PASS on retry after the overlapping type-check and build attempted to use `dist` at the same time |
| `npm run openapi:export` | PASS, two byte-identical exports |

The E2E run used the isolated PostgreSQL 18.4 and FHIR metadata fixtures described above with `RUN_DB_TESTS=true`. The regenerated OpenAPI changes only the login and organization registration operations and adds the three organization registration response schemas.

## MFA replay and recovery-code regeneration

Branch `fix/s2-2-mfa-replay` starts at `3f4bdd8` from `origin/development`. Backend verification covers `UC-M1-19` and `FR-097`.

`auth.service.spec.ts` checks that rotation uses the same transaction for the step claim and the new code hashes. `auth-contract.spec.ts` checks the four MFA routes for the `429` response schema and retry header. `s2-2-security.e2e-spec.ts` checks concurrent regeneration, replay rejection on both regeneration and sign-in, the winning recovery-code hashes, and the live retry delay.

The E2E environment used the isolated PostgreSQL 18.4 and loopback FHIR metadata fixtures described above, with `RUN_DB_TESTS=true` and the restricted application role.

| Verification | Result |
| --- | --- |
| `npm run lint` | PASS |
| `npx tsc --noEmit --incremental false` | PASS |
| `npm test -- --runInBand` | PASS, 276 tests in 29 suites |
| `npm run test:e2e` | PASS, 256 tests in 15 suites, including all 14 database RLS tests |
| `npm run build` | PASS |
| `npm run openapi:export` | PASS, two byte-identical exports of the four MFA route changes and shared response schema |
| `git diff --check` | PASS |
