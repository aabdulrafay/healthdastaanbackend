# HealthDastaan Backend

[![Backend CI](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/backend-ci.yml/badge.svg)](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/backend-ci.yml)
[![AI Service CI](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/ai-service-ci.yml/badge.svg)](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/ai-service-ci.yml)
[![Secret Scan](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/secret-scan.yml/badge.svg)](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/secret-scan.yml)
[![Dependency Audit](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/dependency-audit.yml/badge.svg)](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/dependency-audit.yml)
[![CodeQL SAST](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/codeql.yml/badge.svg)](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/codeql.yml)
[![Container Scan](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/container-scan.yml/badge.svg)](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/container-scan.yml)
[![Node.js LTS](https://img.shields.io/badge/node-22.14.0-brightgreen.svg)](https://nodejs.org/)
[![NestJS](https://img.shields.io/badge/framework-NestJS%2010-red.svg)](https://nestjs.com/)
[![Prisma](https://img.shields.io/badge/orm-Prisma%206-blue.svg)](https://www.prisma.io/)
[![FastAPI](https://img.shields.io/badge/ai-FastAPI%203.12-teal.svg)](https://fastapi.tiangolo.com/)

HealthDastaan is an enterprise-grade, interoperable Personal Health Record (PHR) platform adhering to the **HL7 FHIR R4** standard, integrated with a mental health assessment module and an AI-driven Retrieval-Augmented Generation (RAG) clinical recommender.

This repository hosts the backend system engineered as a high-performance **Modular Monolith** in NestJS (TypeScript, strict mode) paired with an isolated, internal **Python FastAPI AI microservice**. Frontends (Flutter mobile app and Next.js web application) communicate exclusively with the NestJS API gateway.

---

## Architecture Sketch

```
[Flutter Mobile App]       [Next.js Web Client]       [Hospital EHR / EMR]
        │                           │                           │
        └─────────────┬─────────────┴───────────────────────────┘
                      │ HTTPS / REST (Prefix: /v1) + Swagger (/v1/docs)
                      ▼
     ┌────────────────────────────────────────────────────────┐
     │              HealthDastaan Backend (NestJS)            │
     │                      (Port 3000)                       │
     │ ┌────────────────────────────────────────────────────┐ │
     │ │ Modules:                                           │ │
     │ │  • auth             • phr (FHIR R4 longitudinal)   │ │
     │ │  • admin            • organizations & clinics      │ │
     │ │  • audit            • consent & cross-access       │ │
     │ │  • identity (MPI)   • fhir (HL7 R4 + HAPI bridge)  │ │
     │ │  • mail (Resend)    • feature-flags                │ │
     │ │  • appointments     • mental-health                │ │
     │ │  • notifications    • health & database (RLS ctx)  │ │
     │ └────────────────────────────────────────────────────┘ │
     └───────┬───────────────────┬─────────────────────┬──────┘
             │                   │                     │
             ▼                   ▼                     ▼
    ┌────────────────┐   ┌───────────────────┐   ┌──────────────────────┐
    │   PostgreSQL   │   │ Cloudflare R2 /   │   │  Private AI Service  │
    │  (pgvector 16) │   │ S3 Storage        │   │       (FastAPI)      │
    │  (Port 5432)   │   │ (Clinical Docs)   │   │ (Internal Port 8000) │
    └────────────────┘   └───────────────────┘   └──────────┬───────────┘
                                                            │
                                                            ▼
                                                   ┌──────────────────┐
                                                   │  Ollama / Models │
                                                   │  (Port 11434)    │
                                                   └──────────────────┘
```

---

## 📚 Core Documentation Index

- **[System Architecture Blueprint](docs/Architecture/System.md)**: End-to-end component topology, modular monolith module interactions, security layers, and data flow specifications.
- **[Database Architecture & RLS Specification](docs/Architecture/Database.md)**: Comprehensive 44-table relational catalog, Row-Level Security (RLS) policies, session context variables, and indexing strategy.
- **[Architecture Decision Records (ADRs)](docs/DECISIONS.md)**: Master log of 30 binding architectural decisions (ADR-001 through ADR-030) governing data privacy, FHIR standards, multi-tenancy, and Zero Trust.
- **[System State & Progress Log](docs/Backend_Full_Details&CurrentState.md)**: Full current system state, schema inventory, security components, and module readiness.
- **[Personal Health Record (PHR) APIs](docs/API/PHR_APIS.md)**: 24 FHIR R4-aligned endpoints covering encounters, observations, conditions, medication requests, medication statements, allergies, documents, and demographic profiles.
- **[Consent & Access Log APIs](docs/API/CONSENT_APIS.md)**: Granular patient consent granting and revocation, polymorphic grantee authorization, RLS context federation, and patient access audit logs.
- **[Authentication APIs](docs/API/AUTH_APIS.md)**: Patient and practitioner registration, dual-role linking, OTP verification, login, cryptographic token family rotation, and session management.
- **[Hospital & Clinic APIs](docs/API/HOSPITAL_AND_CLINIC_APIS.md)**: Healthcare organization onboarding, platform approval, staff role management, and OAuth2 Client Credentials machine-to-machine integrations.
- **[Admin & Platform Control APIs](docs/API/ADMIN_AND_CONTROL_APIS.md)**: Account status enforcement (suspend/block), multi-admin RBAC, dynamic HTTP 503 feature flags, and audit log querying.
- **[Web & Mobile Validation Specification](docs/Validation/WEB_AND_APP_VALIDATION_SPECIFICATION.md)**: Field-by-field validation matrix with copy-paste ready Next.js (Zod) schemas and Flutter (Dart) validators.
- **[Production Deployment Guide](docs/DEPLOYMENT.md)**: Multi-stage Docker builds, Cloudflare reverse proxy configuration, Neon PostgreSQL connection poolers, and deployment steps.

---

## Layering & Architectural Boundaries

Within each domain module, the application enforces a strict **4-tier unidirectional dependency rule**:

```
Guards / Interceptors ──► Controller (HTTP/Validation) ──► Service (Business Logic) ──► Repository (Prisma + RLS)
```

1. **Controllers**: Handle HTTP routing, input sanitization via `ValidationPipe`, OpenAPI Swagger annotations, and status codes. Never query the database directly.
2. **Services**: Encapsulate domain business logic, cryptographic operations, transactions, and event orchestrations. Inter-module communication occurs **strictly via domain services**, never through foreign repositories.
3. **Repositories**: Encapsulate all database interaction via `PrismaService`. Every patient-facing query executes within an RLS transaction using `prisma.withContext(ctx, tx => ...)`.
4. **Context Passing**: Client claims are decoded into an authenticated principal; clinical operations require a tenant-scoped `DbContext` containing `app.current_user_id` and `app.current_organization_id`.

---

## Core Security & Architecture Principles

All database interactions, API endpoints, and client communications must strictly adhere to the following principles:

1. **Universal Zero-Client-Trust (ADR-023)**: The client application is treated as untrusted. Client-supplied IDs, roles, or claims in payloads are ignored in favor of cryptographically verified server-side session principals extracted from JWTs or database records.
2. **Cryptographic Refresh Token Rotation & Token Family Revocation (ADR-024)**: Refresh tokens are single-use cryptographically random hashes stored with lineage tracking. Token reuse triggers immediate invalidation of the entire token family.
3. **Protected Health Information (PHI) Zero-Leakage (ADR-025)**: CNIC numbers, passwords, OTPs, and access tokens are strictly masked in logs and observability pipelines. CNIC numbers are reversibly encrypted with authenticated AES-256-GCM (with unique 12-byte nonces), while a separate keyed HMAC-SHA256 fingerprint is used for duplicate detection.
4. **Anti-Enumeration & Constant-Time Security Operations (ADR-026)**: Authentication and account recovery endpoints return uniform generic responses and run constant-time dummy bcrypt hashing to thwart timing attacks and user enumeration.
5. **Direct-to-Storage Presigned Uploads & Magic Byte Interceptors (ADR-027)**: File uploads require magic byte file signature validation (checking true file headers for PDF/JPEG/PNG) and strict rejection of active content (e.g., SVG, HTML) to prevent stored XSS.
6. **Lifelong Clinical Data Retention & Immutability (ADR-028)**: Clinical records (observations, conditions, allergies, documents) follow HL7 FHIR R4 immutability and are never permanently deleted from database storage. Corrections utilize `isActive: false` or `status: superseded` with complete audit trails.
7. **Database Connection Budgeting (ADR-029)**: The application utilizes dual connection URLs (`DATABASE_URL` with connection pooling for short-lived queries, and `DATABASE_URL_UNPOOLED` for migrations and listeners).
8. **Row-Level Security (RLS)**: PostgreSQL session variables enforce row-level tenant and patient isolation at the database engine level.

---

## Modular CI/CD & DevSecOps Workflows

The repository employs 8 dedicated, single-responsibility GitHub Actions workflows under `.github/workflows/`:

| Pipeline Workflow | Workflow File | Scope & Execution |
|---|---|---|
| **Backend CI** | [`.github/workflows/backend-ci.yml`](.github/workflows/backend-ci.yml) | Runs ESLint, Jest unit tests, Prisma migration checks, foundational seeds, TypeScript build, and full E2E integration test suite against PostgreSQL + pgvector. |
| **AI Service CI** | [`.github/workflows/ai-service-ci.yml`](.github/workflows/ai-service-ci.yml) | Python 3.12 CI verifying code formatting and style with Ruff and executing automated test suites with Pytest. |
| **Docker Build Check** | [`.github/workflows/docker-build.yml`](.github/workflows/docker-build.yml) | Validates Docker multi-stage build integrity for both the NestJS Backend and Python AI Service. |
| **Secret Leak Scanner** | [`.github/workflows/secret-scan.yml`](.github/workflows/secret-scan.yml) | Runs Gitleaks across full repository git history to prevent accidental credential or API key leakage. |
| **CodeQL SAST** | [`.github/workflows/codeql.yml`](.github/workflows/codeql.yml) | Deep static application security analysis (SAST) for TypeScript and Python codebases with SARIF report archiving. |
| **Dependency Audit** | [`.github/workflows/dependency-audit.yml`](.github/workflows/dependency-audit.yml) | Scans Node.js (`npm audit --audit-level=critical`) and Python (`pip-audit`) dependencies for known CVEs. |
| **Container Scan** | [`.github/workflows/container-scan.yml`](.github/workflows/container-scan.yml) | Scans container images for high and critical OS vulnerabilities using AquaSecurity Trivy. |
| **Production CD** | [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) | Automated build and push of production Docker images to GitHub Packages (GHCR) and deployment trigger. |

---

## Network & Port Allocations

| Service | Internal Port | Host Port | Accessibility | Purpose |
|---|---|---|---|---|
| **backend** (NestJS) | `3000` | `3000` | Public / Gateway | Main API & Interactive Swagger UI (`/v1/docs`) |
| **ai-service** (FastAPI) | `8000` | *None* | **Private (Docker network only)** | Crisis detection & RAG clinical recommendations |
| **postgres** (pgvector) | `5432` | `5432` (dev) | Local / Docker | Primary relational store with pgvector embeddings |
| **minio / R2** (Storage) | `9000` | `9000` | S3 API | S3-compatible document storage (MinIO locally, Cloudflare R2 in prod) |
| **minio console** | `9001` | `9001` | Developer browser | Local object storage web administration UI |
| **ollama** (Optional) | `11434` | `11434` | Local / AI Service | Local LLM / embedding inference server |

---

## Prerequisites

- **Node.js**: `22.x` LTS (recommended: `v22.14.0`)
- **npm**: `10.x` or `11.x`
- **Docker & Docker Compose**: v2.20+
- **Python**: `3.12+` (for local AI microservice development)

---

## Quickstart in 5 Steps

```bash
# 1. Copy the environment template
cp .env.example .env

# 2. Start database, object storage, backend, and AI service
docker compose up --build -d

# 3. Verify container health status
docker compose ps

# 4. Probe the system health endpoint
curl http://localhost:3000/v1/health

# 5. Access the interactive Swagger OpenAPI documentation
# Open in browser: http://localhost:3000/v1/docs
```

---

## Environment Variables Reference

| Variable | Description | Default / Example |
|---|---|---|
| `NODE_ENV` | Runtime environment (`development`, `production`, `test`) | `development` |
| `PORT` | NestJS HTTP server port | `3000` |
| `DATABASE_URL` | Pooled connection URI for transactional queries | `postgresql://...` |
| `DATABASE_URL_UNPOOLED` | Direct unpooled connection URI for migrations & DDL | `postgresql://...` |
| `DATABASE_URL_APP` | Application connection string | `postgresql://...` |
| `JWT_ACCESS_SECRET` | Signing secret for short-lived access tokens (min 32 chars) | `dev_jwt_access_secret_min_32_chars` |
| `JWT_ACCESS_EXPIRATION`| Lifespan of access token | `15m` |
| `JWT_REFRESH_SECRET` | Signing secret for refresh tokens (min 32 chars) | `dev_jwt_refresh_secret_min_32_chars` |
| `JWT_REFRESH_EXPIRATION`| Lifespan of refresh token | `7d` |
| `CNIC_ENCRYPTION_KEY` | 32-byte key for AES-256-GCM authenticated reversible CNIC encryption | `dev_cnic_encryption_key_32_bytes_long!!` |
| `CNIC_HMAC_SECRET` | Key for computing keyed HMAC hashes of CNIC values (min 32 chars) | `dev_cnic_hmac_secret_min_32_chars` |
| `CORS_ALLOWED_ORIGINS`| Permitted client origins | `http://localhost:3000` |
| `THROTTLE_TTL` | Rate limiting sliding window in seconds | `60` |
| `THROTTLE_LIMIT` | Maximum requests per IP within sliding window | `100` |
| `S3_ENDPOINT` | Cloudflare R2 / MinIO S3 API endpoint URL | `https://<account>.r2.cloudflarestorage.com` |
| `S3_REGION` | S3 storage region | `auto` |
| `S3_BUCKET_NAME` | Target document storage bucket | `healthdastaan-docs` |
| `S3_ACCESS_KEY_ID` | Storage access key credential | `your-access-key` |
| `S3_SECRET_ACCESS_KEY`| Storage secret access key credential | `your-secret-key` |
| `S3_USE_SSL` | Enable TLS/SSL for storage requests | `true` |
| `AI_SERVICE_URL` | Private network URL for NestJS to reach FastAPI | `http://ai-service:8000` |
| `LLM_MODEL` | Swappable LLM model name | `llama3.2` |
| `EMBEDDING_MODEL` | Swappable embedding model name | `nomic-embed-text` |
| `OLLAMA_BASE_URL` | Inference host URL | `http://ollama:11434` |
| `HAPI_FHIR_BASE_URL` | External HAPI FHIR server base endpoint | `https://fhir.healthdastaan.com` |
| `HAPI_FHIR_USERNAME` | Basic auth username for HAPI FHIR server | `admin` |
| `HAPI_FHIR_PASSWORD` | Basic auth password for HAPI FHIR server | `password` |
| `HAPI_FHIR_API_KEY` | Optional API key token for FHIR gateway | `your-fhir-api-key` |
| `EMAIL_API_KEY` | Resend API key (omitted/empty activates simulation mode) | `re_your_resend_api_key` |
| `EMAIL_FROM` | Transactional email sender display & address | `HealthDastaan <noreply@healthdastaan.com>` |
| `FRONTEND_URL` | Web portal base URL for email action links | `https://healthdastaan.com` |
| `DEFAULT_LOCALE` | System regional locale | `en-PK` |
| `DEFAULT_TIMEZONE` | System default timezone | `Asia/Karachi` |

---

## Development & Testing Commands

```bash
# Install Node.js dependencies
npm ci

# Run Prisma schema migrations
npm run db:migrate

# Seed foundational database records (system org, demo hospital, super admin)
npm run prisma:seed

# Start backend in local development mode
npm run start:dev

# Run unit tests across all domain modules
npm test

# Run end-to-end integration test suite
npm run test:e2e

# Run linter and formatting checks
npm run lint
npm run format

# Audit Python dependencies for CVEs
pip-audit -r ai-service/requirements.txt

# Run Python AI service tests (from /ai-service)
cd ai-service && pytest && ruff check .
```

---

## License

Proprietary & Confidential — All Rights Reserved. HealthDastaan Team.
