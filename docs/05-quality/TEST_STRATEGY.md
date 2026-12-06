# Test Strategy & Isolation Rules

> **Status:** Current · **Last updated:** 2026-12-06 · **Owner:** Abdul Rafay · **Source of truth for:** Backend test pyramid, contract parity verification, RLS database E2E tests, isolated test environments, and execution commands

---

## 1. Test Pyramid & Suites

| Level | Tooling | Location | Scope | Current Baseline (`2026-12-05`) |
|---|---|---|---|---|
| **Static Checks** | ESLint 9, TypeScript (`nest build`) | `src/`, `test/` | Lint rules, strict compilation (`dist/src/main.js`) | Pass (`0` errors) |
| **Unit Tests** | Jest 29 + `ts-jest` | `src/**/*.spec.ts` | Services, controllers, mappers, guards, crypto, validators, filters, interceptors | `27` suites / `250` tests pass |
| **Contract & Zero-Trust E2E** | Jest + Supertest | `test/zero-trust.e2e-spec.ts` | Live NestJS route parity against `docs/03-api/openapi.json` (`106` ops) and `docs/03-api/API_CATALOGUE.md`, plus 401/403/404 and consent isolation | `29/29` checks pass |
| **Workflow & Module E2E** | Jest + Supertest (`test/jest-e2e.json`) | `test/*.e2e-spec.ts` (`auth`, `phr`, `consent`, `fhir`, `identity`, `admin`, `organizations`, `approval-bypass`, `uc01-uc05`, `uc07-uc12`, `use-cases`, `app`) | End-to-end API flows against PostgreSQL | `14/14` suites (`245` tests) verified in P8 |
| **Database RLS E2E** | Jest + PostgreSQL `NOBYPASSRLS` | `test/database/database-rls.e2e-spec.ts` | Verifies fail-closed RLS across `patients`, `patient_identifiers`, `consents`, `audit_log`, clinical tables, and `fhir_sync_outbox` | Gated by `RUN_DB_TESTS=true` + `DATABASE_URL_APP` |
| **AI Service Tests** | Pytest + Ruff | `ai-service/tests/` | FastAPI `/health` probe & lint | Executed in `.github/workflows/ai-service-ci.yml` |
| **Client Test Suites** *(separate repos)* | Vitest + Playwright (`web`, `admin`), `flutter test` (`mobile`) | Client repos | Component/unit logic, BFF cookie/allowlist enforcement, RTL, widget/model parity | Tracked in [TEST_REPORT_2026-12-05.md](reports/TEST_REPORT_2026-12-05.md) |

---

## 2. Isolation Rules (Mandatory)

Per [AGENTS.md](../../AGENTS.md):
- **Never run E2E or seed scripts against production.** All test suites must target isolated infrastructure:
  - Isolated local Docker PostgreSQL (`pgvector/pgvector:pg16`) or an isolated Neon development/test branch (e.g., `dev-stabilize`).
  - Synthetic test data only (no real CNICs, emails, or patient records).
  - Non-production email override (`EMAIL_API_KEY=''` or unset) so `MailService` runs in simulation/log mode.
  - Test HAPI FHIR and test R2/MinIO storage buckets only (`NODE_ENV=test` skips automatic R2 startup crashes on dummy endpoints and disables the 15s background `FhirService` outbox interval).

---

## 3. Running Tests Safely

### Standard Verification

```bash
npm run lint
npm test
npm run build
```

### OpenAPI Contract Export & Zero-Trust Parity

```bash
npm run openapi:export
npx jest --config ./test/jest-e2e.json --runInBand --forceExit test/zero-trust.e2e-spec.ts
```

### Full E2E Suite (Isolated Test DB + `NOBYPASSRLS` Role)

`test/database/database-rls.e2e-spec.ts` executes its `14` RLS and constraint assertions when `RUN_DB_TESTS=true` is set alongside a `DATABASE_URL_APP` pointing to the `healthdastaan_app` (`NOSUPERUSER`, `NOBYPASSRLS`) role created by [prisma/sql/create_app_role.sql](../../prisma/sql/create_app_role.sql). Both `.github/workflows/backend-ci.yml` and `.github/workflows/deploy.yml` provision this role and run the full `254`-test suite with `RUN_DB_TESTS=true`.

```bash
npx prisma migrate deploy
npx prisma db seed
RUN_DB_TESTS=true npm run test:e2e
```

To run only the `14` RLS/constraint tests locally:

```bash
RUN_DB_TESTS=true npx jest --config ./test/jest-e2e.json --runInBand --forceExit test/database/database-rls.e2e-spec.ts
```

---

## 4. Negative & Regression Testing Policy

- Every bug fix or endpoint change requires:
  - Positive unit/E2E coverage for each "Main flow" step.
  - Negative test coverage for every "Must reject" condition (wrong role → `403`, unauthenticated → `401`, another patient's ID / missing consent → `403`, invalid DTO field → `400`, duplicate active identity → `409`).
- All execution results must be recorded in [REQUIREMENTS_TRACEABILITY_MATRIX.md](REQUIREMENTS_TRACEABILITY_MATRIX.md) and dated test reports under `docs/05-quality/reports/`.
