# Deployment & CI/CD Pipelines

> **Status:** Current · **Last updated:** 2026-12-13 · **Owner:** Abdul Rafay · **Source of truth for:** Production/staging topology, 10 GitHub Actions workflows, multi-stage Dockerfile, and pre-release gate status

> **Release Status Notice:** Environments currently operate on **synthetic data only**. Pre-release gates (`G3` Admin MFA / acceptance gate and `G5` release gate) are **not yet passed** — do not deploy for real patient data.

---

## 1. Infrastructure & Ecosystem Topology

```mermaid
flowchart TD
    Internet(["Internet / HTTPS 443"]) --> CF["Reverse Proxy / Cloudflare TLS"]
    CF --> API["api.healthdastaan.com\nNestJS Backend :3000 (/v1)"]
    CF --> Web["healthdastaan.com\nNext.js Web BFF (/doctor, /org)"]
    CF --> Admin["admin.healthdastaan.com\nNext.js Admin BFF"]

    API -->|DATABASE_URL_APP NOBYPASSRLS| PG[("PostgreSQL 16 (Neon / pgvector)")]
    API -->|S3 SDK| R2[("Cloudflare R2 / MinIO")]
    API -->|HTTPS Outbox Worker| HAPI["fhir.healthdastaan.com\n(HAPI FHIR R4 — Backend-Only)"]
    API -->|Resend REST API| Mail["Transactional Email"]
    API -->|Private Docker Net :8000| AI["ai-service (FastAPI 3.12)"]
```

- **`healthdastaanweb`** (`healthdastaan.com`) and **`healthdastaanadmin`** (`admin.healthdastaan.com`) are independent Next.js BFF applications that call the backend server-to-server (`INTERNAL_API_BASE_URL`) and store session tokens only in `HttpOnly` cookies.
- **`fhir.healthdastaan.com`** (HAPI FHIR R4) and **`ai-service:8000`** are accessible only via the backend.

---

## 2. Automated CI/CD Workflows (`.github/workflows/`)

| Workflow File | Trigger | Verified Steps |
|---|---|---|
| [`backend-ci.yml`](../../.github/workflows/backend-ci.yml) | Push & PR (all branches), manual | PostgreSQL 16 (`pgvector`) service → `npm ci` → `prisma generate` → `npm run lint` → `npm test` → `prisma migrate deploy` → `prisma db seed` → provision & assert `healthdastaan_app` (`NOSUPERUSER`, `NOBYPASSRLS`) via `prisma/sql/create_app_role.sql` → `npm run build` → `npm run openapi:export` + `git diff --exit-code docs/03-api/openapi.json` → `RUN_DB_TESTS=true npm run test:e2e` (`254` tests incl. `14` RLS tests) |
| [`ai-service-ci.yml`](../../.github/workflows/ai-service-ci.yml) | Push & PR | Python 3.12 → `pip install -r requirements.txt` → `ruff check` → `pytest` |
| [`docker-build.yml`](../../.github/workflows/docker-build.yml) | Push & PR | Verifies multi-stage `Dockerfile` and `ai-service/Dockerfile` builds |
| [`deploy.yml`](../../.github/workflows/deploy.yml) | Push to `main`, `v*` tags, manual | Runs `verify-build` (lint, unit tests, migrate, seed, provision `healthdastaan_app` `NOBYPASSRLS`, build, `RUN_DB_TESTS=true` E2E) → builds & pushes image to `ghcr.io/<repo>/backend` → optional `DEPLOY_WEBHOOK_URL` trigger |
| [`codeql.yml`](../../.github/workflows/codeql.yml) | Push, PR, schedule | GitHub CodeQL SAST for TypeScript/JS & Python |
| [`secret-scan.yml`](../../.github/workflows/secret-scan.yml) | Push & PR | Gitleaks secret detection across git history (`.gitleaks.toml`) |
| [`dependency-audit.yml`](../../.github/workflows/dependency-audit.yml) | Push, PR, schedule | `npm audit` and `pip-audit` CVE checks |
| [`commit-policy.yml`](../../.github/workflows/commit-policy.yml) | Push & PR (all branches) | Checks only the commits a push or PR adds: author and committer emails must be in `.githooks/allowed-identities.txt`, and tool co-author trailers and attribution lines are rejected. Read-only permissions. See [Git authorship governance](GIT_GOVERNANCE.md). |
| [`container-scan.yml`](../../.github/workflows/container-scan.yml) | Push, PR, schedule | Blocking Trivy HIGH/CRITICAL scan of backend and AI service images |

The AI service image refreshes Debian security packages before installing Python dependencies, including `libc-bin`, `libc6`, OpenSSL, and zstd. Main-branch run `48270051976` failed because the image still contained `libc-bin`/`libc6` `2.41-12+deb13u5`; Trivy identified HIGH `CVE-2026-136270`, fixed in `2.41-12+deb13u6`. The targeted upgrade is in PR #41; all 15 PR checks, including both Trivy image scans (`48271152949`), passed. Main remains unchanged until the PR is merged.

---

## 3. Multi-Stage Production `Dockerfile`

1. **`deps`**: Installs dependencies with `npm ci`.
2. **`build`**: Runs `npx prisma generate`, compiles TypeScript (`npm run build` emitting `dist/src/main.js`, fixed in `1810322`), and prunes devDependencies.
3. **`runtime`**: Minimal Alpine Node.js `22` image running as non-root `node` user with `/v1/health` container `HEALTHCHECK`, launching `npx prisma migrate deploy` and `node dist/src/main`.

The build context includes [the API error registry](../03-api/error-codes.json) as its only documentation file. TypeScript imports the registry into the build output used by the runtime image.

---

## 4. Database Migrations & Deployment Commands

The repository contains **`24` SQL migration directories** and the current Prisma schema defines **`53` models** and **`56` enums**. Four additive CR-02 migrations are pending SQL review and approval; they have not been applied to a database:

```bash
# Deploy migrations safely using unpooled DDL connection
npx prisma migrate deploy

# Seed foundational system org, demo hospital, feature flags, and super admin
npm run prisma:seed

# Rolling container update on Docker host
docker compose pull backend
docker compose up -d --no-deps backend
```

For environment variable definitions, see [ENVIRONMENTS.md](ENVIRONMENTS.md). For `healthdastaan_app` `NOBYPASSRLS` setup and recovery procedures, see [RUNBOOK.md](RUNBOOK.md).

### Temporary Console OTP Mode (Pre-Gate G3)

Until an SMS gateway (`SMS_PROVIDER_URL`) is wired for staging walkthroughs, testers can enable temporary console OTP mode for testing until Gate G3:

- `OTP_CONSOLE_ENABLED`: Set to `true` on the staging server only when no SMS provider (or `EMAIL_API_KEY`) is configured; defaults to `false`.
- `OTP_CONSOLE_UNTIL`: Set `OTP_CONSOLE_UNTIL` to an ISO cutoff date (for example `2026-12-31`); after that date the switch is automatically treated as OFF even if `OTP_CONSOLE_ENABLED=true`.
- **Mandatory off-switch**: Console OTP mode must be OFF (`OTP_CONSOLE_ENABLED=false`) before real users are onboarded. OTP codes appear only in the server console log and never in API responses, database rows, or audit logs.

---

## 5. Pre-Release Gate Status

| Gate / Control | Current Status | Notes |
|---|---|---|
| Lint, Build, Unit Tests (`27` suites / `250` tests) | **Passing** | Enforced in `backend-ci.yml` |
| OpenAPI Export Parity (`zero-trust.e2e-spec.ts`) | **Passing** | Enforces 1:1 match with `docs/03-api/openapi.json` & `API_CATALOGUE.md` |
| Non-root Alpine Container + 8 Security Workflows | **Active** | CodeQL, Gitleaks, Trivy, dependency audit |
| **G3 Acceptance Gate (`S2-01` Admin MFA)** | **NOT PASSED** | Blocks any production launch until `S2-2` closes `S2-01..S2-08` |
| **G5 Release Gate (Production Backup, `D06`/`D12`)** | **NOT PASSED** | Synthetic-only pre-release; Pakistan data residency & legal sign-off pending |

## Markdown link verification

The `Documentation` workflow runs `Markdown internal links` (`markdown-links`) on pushes, pull requests, and manual runs. Lychee checks repository-local Markdown files, links to files and directories, and Markdown heading anchors in offline mode. A broken link fails the job.

## CI isolation

Backend CI and the deployment verification job use a loopback HAPI FHIR address, a disposable PostgreSQL service, an explicit `healthdastaan_app` (`NOSUPERUSER`, `NOBYPASSRLS`) application role provisioned after migrations and seeding, and `RUN_DB_TESTS=true` so all 14 RLS integration tests execute on every CI run. This configuration applies to verification. The deployment webhook and real-patient release gates are governed by the release policy above.

### B2 session rollout

Confirm the Neon development branch and review the [additive session SQL](../../prisma/migrations/20261210120000_session_activity_limits/migration.sql) before running the migration. The [database recovery note](../02-architecture/DATABASE.md#b2-migration-review-and-recovery) describes rollback and records the backfill count. Configure the optional [session timing settings](ENVIRONMENTS.md#b2-session-defaults) or keep their defaults. Validate administrator MFA sign-in and session expiry with synthetic accounts.

### B3 test payment rollout

Review the [payment migration and recovery notes](../02-architecture/DATABASE.md#b3-payment-migration-review-and-recovery). Confirm the Neon development target and the earlier schema prerequisites before applying reviewed SQL. Use the [test payment settings](ENVIRONMENTS.md#b3-payment-settings) and synthetic appointments for verification.

### B4 API configuration

Set CORS_ALLOWED_ORIGINS to the exact web, admin and approved development browser origins. Verify that the storage bucket denies unauthenticated reads and listing. The API role on the bucket needs authenticated object GET access for the 60-second signed requests it consumes. See the [environment reference](ENVIRONMENTS.md).
