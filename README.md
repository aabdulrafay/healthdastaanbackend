# HealthDastaan Backend

> **Status:** Current · **Last updated:** 2026-12-05 · **Owner:** Abdul Rafay · **Source of truth for:** Backend service overview, quick start, project layout, and documentation hub links

[![Backend CI](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/backend-ci.yml/badge.svg)](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/backend-ci.yml)
[![AI Service CI](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/ai-service-ci.yml/badge.svg)](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/ai-service-ci.yml)
[![Secret Scan](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/secret-scan.yml/badge.svg)](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/secret-scan.yml)
[![Dependency Audit](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/dependency-audit.yml/badge.svg)](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/dependency-audit.yml)
[![CodeQL SAST](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/codeql.yml/badge.svg)](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/codeql.yml)
[![Container Scan](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/container-scan.yml/badge.svg)](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/container-scan.yml)

HealthDastaan Backend is the API gateway, clinical data store, and interoperability hub for the HealthDastaan Personal Health Record (PHR) platform (**synthetic data only**; pre-release). It is built as a **Modular Monolith** using NestJS 10, Prisma 6, and PostgreSQL 16 (with `pgvector` and `pgcrypto`), paired with an internal Python FastAPI AI service and an external HL7 FHIR R4 server (`HAPI FHIR`).

This repository also serves as the **central documentation hub** for all four HealthDastaan repositories (`healthdastaanbackend`, `healthdastaanweb`, `healthdastaanadmin`, and `healthdastaanmobileapp`).

---

## Tech Stack

| Component | Technology | Purpose |
|---|---|---|
| **API Framework** | NestJS `10.4.x` (TypeScript) | Modular monolith REST API under `/v1`, Swagger OpenAPI at `/v1/docs` |
| **ORM & Database** | Prisma `6.3.x` + PostgreSQL `16` (Neon / Docker `pgvector`) | 48-model relational schema, 17 SQL migrations, fail-closed Row-Level Security (RLS) |
| **Auth & Security** | Passport JWT, Bcrypt, Helmet, `@nestjs/throttler`, AES-256-GCM + HMAC-SHA256 | Dual-role JWTs, refresh token family rotation, CNIC encryption + lookup fingerprint |
| **Interoperability** | Custom HL7 FHIR R4 Mappers + `fhir_sync_outbox` + HAPI FHIR | Maps 8 FHIR R4 resource types and exports `$everything` bundles |
| **Object Storage** | Cloudflare R2 / MinIO (S3 API via `@aws-sdk/client-s3`) | Clinical document uploads (`multipart/form-data`) with magic-byte validation |
| **Transactional Email** | Resend REST API (`MailModule`) | OTP, welcome, consent, organization status, and security alert emails (with simulation mode) |
| **AI Microservice** | Python `3.12` + FastAPI (`ai-service/`) | Internal-only service (`healthdastaan-net`) for health probe and planned AI workflows |

---

## Quick Start

### Prerequisites

- **Node.js**: `22.x` LTS
- **npm**: `10.x` or `11.x`
- **Docker & Docker Compose**: v2.20+ (for local PostgreSQL + MinIO + AI service)
- **Python**: `3.12+` (only if developing `ai-service/` outside Docker)

### 1. Environment Setup

```bash
cp .env.example .env
```

Fill in `.env` (or keep safe local placeholders for development/test). See [docs/06-operations/ENVIRONMENTS.md](docs/06-operations/ENVIRONMENTS.md) for the full variable reference.

### 2. Start Supporting Services (Docker Compose)

```bash
docker compose up --build -d
docker compose ps
```

This starts PostgreSQL (`pgvector/pgvector:pg16`), MinIO (`9000`/`9001`), `minio-init`, `ai-service` (internal port `8000`), and `backend` (`3000`).

### 3. Migrate, Seed, and Run Locally

```bash
npm ci
npx prisma generate
npm run db:deploy        # applies prisma/migrations/ safely (never use db push in pipelines)
npm run prisma:seed      # seeds system organization, demo facility, feature flags, super admin
npm run start:dev
```

Verify the running service:

- Liveness probe: `GET http://localhost:3000/v1/health`
- Readiness probe: `GET http://localhost:3000/v1/health/ready`
- Swagger UI (non-production or `ENABLE_SWAGGER=true`): `http://localhost:3000/v1/docs`

### 4. Run Tests & Contract Checks

```bash
npm run lint
npm test                 # Jest unit tests
npm run build
npm run openapi:export   # Exports OpenAPI spec to docs/03-api/openapi.json
npm run test:e2e         # Integration & zero-trust contract parity suite (isolated test DB)
```

> **Note on RLS Database Tests:** `test/database/database-rls.e2e-spec.ts` runs against `DATABASE_URL_APP` (`NOBYPASSRLS`) when `RUN_DB_TESTS=true` is set. See [docs/05-quality/TEST_STRATEGY.md](docs/05-quality/TEST_STRATEGY.md).

---

## Project Structure

```text
healthdastaanbackend/
├── src/
│   ├── main.ts                  # Bootstrap (/v1 prefix, CORS, Helmet, ValidationPipe, Swagger)
│   ├── app.module.ts            # Root module (Config, Pino logger, Throttler, domain modules)
│   ├── swagger.config.ts        # OpenAPI DocumentBuilder configuration
│   ├── common/                  # Guards, decorators, DTO envelopes, filters, interceptors, validators
│   ├── config/                  # Typed config + Zod fail-fast env validation
│   ├── database/                # PrismaService, transaction context (withContext) for RLS
│   └── modules/                 # Domain modules: auth, phr, shared, consent, fhir, identity,
│                                #   organizations, practitioners, admin, audit, mail,
│                                #   feature-flags, health, plus planned stubs:
│                                #   appointments, mental-health, notifications
├── prisma/
│   ├── schema.prisma            # 48 models, 54 enums
│   ├── migrations/              # 17 SQL migrations + migration_lock.toml
│   ├── seed.ts                  # Idempotent foundational seed script
│   └── sql/create_app_role.sql  # NOBYPASSRLS runtime role setup script
├── ai-service/                  # Private FastAPI microservice (health endpoint + test suite)
├── scripts/
│   └── export-openapi.ts        # Generates docs/03-api/openapi.json
├── test/                        # E2E suites (incl. zero-trust.e2e-spec.ts & database-rls.e2e-spec.ts)
└── docs/                        # Documentation Hub (see docs/README.md)
```

---

## Documentation Hub

All architecture, requirements, API contracts, data dictionary, quality reports, operations, and ADRs are indexed in **[docs/README.md](docs/README.md)**.

Key entry points:

- **[Documentation Hub Index](docs/README.md)** — Complete map of all docs, statuses, and "Where to find what"
- **[Project Overview](docs/00-project/OVERVIEW.md)** & **[Roadmap](docs/00-project/ROADMAP.md)**
- **[Requirements & Use Cases](docs/01-requirements/USE_CASES.md)** · **[UNIFIED_SRS_v6.md](docs/01-requirements/UNIFIED_SRS_v6.md)**
- **[System Architecture](docs/02-architecture/SYSTEM.md)** · **[Database](docs/02-architecture/DATABASE.md)** · **[Security](docs/02-architecture/SECURITY.md)** · **[Interoperability](docs/02-architecture/INTEROPERABILITY.md)**
- **[API Reference & Guides](docs/03-api/README.md)** · **[API Catalogue](docs/03-api/API_CATALOGUE.md)** · **[OpenAPI JSON](docs/03-api/openapi.json)**
- **[Data Dictionary](docs/04-data/DATA_DICTIONARY.md)**
- **[Test Strategy](docs/05-quality/TEST_STRATEGY.md)** · **[Defects](docs/05-quality/DEFECTS.md)** · **[RTM](docs/05-quality/REQUIREMENTS_TRACEABILITY_MATRIX.md)**
- **[Deployment](docs/06-operations/DEPLOYMENT.md)** · **[Environments](docs/06-operations/ENVIRONMENTS.md)** · **[Runbook](docs/06-operations/RUNBOOK.md)**
- **[Architecture Decisions (ADRs)](docs/07-decisions/DECISIONS.md)**
- **[Changelog](CHANGELOG.md)** · **[Contributing Guide](CONTRIBUTING.md)** · **[Engineering Rules](AGENTS.md)**
