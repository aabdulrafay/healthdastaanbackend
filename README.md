# HealthDastaan Backend

[![CI Pipeline](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/ci.yml/badge.svg)](https://github.com/aabdulrafay/HealthDastaanBackend/actions/workflows/ci.yml)
[![Node.js LTS](https://img.shields.io/badge/node-22.14.0-brightgreen.svg)](https://nodejs.org/)
[![NestJS](https://img.shields.io/badge/framework-NestJS%2010-red.svg)](https://nestjs.com/)
[![Prisma](https://img.shields.io/badge/orm-Prisma%206-blue.svg)](https://www.prisma.io/)
[![FastAPI](https://img.shields.io/badge/ai-FastAPI%203.12-teal.svg)](https://fastapi.tiangolo.com/)

HealthDastaan is an interoperable Personal Health Record (PHR) platform adhering to the **HL7 FHIR R4** standard, integrated with a mental-health module and an AI-driven RAG recommender.

This repository hosts the backend system designed as a high-performance **Modular Monolith** in NestJS (TypeScript, strict mode) paired with a private, internal **Python FastAPI AI service**. Frontends (Flutter mobile app and Next.js web application) communicate exclusively with the NestJS API.

---

## Architecture Sketch

```
[Flutter Mobile App]       [Next.js Web Client]
        │                           │
        └─────────────┬─────────────┘
                      │ (HTTP/REST + Swagger /v1/docs)
                      ▼
     ┌───────────────────────────────────┐
     │   HealthDastaan Backend (NestJS)  │
     │      (Port 3000 / Prefix: /v1)    │
     │ ┌───────────────────────────────┐ │
     │ │ Modules (auth, admin, audit,  │ │
     │ │ feature-flags, organizations, │ │
     │ │ phr, consent, appointments,   │ │
     │ │ mental-health, notifications, │ │
     │ │ health)                       │ │
     │ └───────────────────────────────┘ │
     └───────┬───────────────────┬───────┘
             │                   │
             ▼                   ▼
    ┌────────────────┐   ┌──────────────────────────────┐
    │   PostgreSQL   │   │  Private AI Service (FastAPI)│
    │  (pgvector 16) │   │    (Internal Port 8000)      │
    └────────────────┘   └──────────────┬───────────────┘
                                        │
                                        ▼
                               ┌──────────────────┐
                               │  Ollama / Models │
                               │  (Port 11434)    │
                               └──────────────────┘
```

---

## 📚 Core Documentation Index

- **[System Architecture & Current State](docs/Backend_Full_Details&CurrentState.md)**: Full architecture breakdown, 42-table schema catalog, dual-role system, multi-admin RBAC, and deployment state.
- **[Hospital & Clinic APIs](docs/API/HOSPITAL_AND_CLINIC_APIS.md)**: Healthcare organization registration, platform approval, facility members, and OAuth2 Client Credentials machine-to-machine integrations.
- **[Authentication APIs](docs/API/AUTH_APIS.md)**: Patient and practitioner registration, dual-role linking, OTP verification, login, token family rotation, and session management.
- **[Admin & API Control APIs](docs/API/ADMIN_AND_CONTROL_APIS.md)**: User status control (block/suspend), multi-admin management, dynamic feature flags (HTTP 503), and audit log querying.
- **[Web & Mobile Validation Specification](docs/Validation/WEB_AND_APP_VALIDATION_SPECIFICATION.md)**: Field-by-field validation matrix with copy-paste ready Next.js (Zod) schemas and Flutter (Dart) validators.
- **[Production Deployment Guide](docs/DEPLOYMENT.md)**: Environment configuration, Docker multi-stage build, Neon PostgreSQL migrations, and CI/CD operations.

---

## Layering & Architectural Boundaries

Within each module, the application enforces strict one-way dependency boundaries:

```
Guards / Interceptors -> Controller (validation only) -> Service (business rules) -> Repository (ORM only)
```

- **Controllers**: Handle HTTP routing, input validation via `ValidationPipe` and DTOs. Never query the database directly.
- **Services**: Encapsulate all business logic and domain workflows. Modules communicate with other modules **strictly via domain services**, never through repositories or foreign tables.
- **Repositories**: Encapsulate Prisma queries.

---

## Database Rules

All database models and operations must adhere to these non-negotiable principles:

1. **UUID Primary Keys**: Every database model uses UUID (`@id @default(uuid())`) as its primary key.
2. **Organization & Patient Scoping**: All patient-related records require composite scoping via `organization_id` and `patient_id`.
3. **Row-Level Security (RLS)**: Organization-level RLS policies will be enforced on domain tables.
4. **Every Change is a Migration**: Never mutate the database schema manually or run `db push` in production; all alterations must be migrations created with `npm run db:migrate`.
5. **CNIC Stored Only as Keyed Hash (HMAC)**: National identity numbers (CNIC) must never be stored in plaintext. They are stored as keyed SHA-256 HMACs using `CNIC_HMAC_SECRET`.
6. **Synthetic Data Only**: Real patient information or PII is strictly forbidden across all environments, seed scripts, and tests.

---

## Network & Port Allocations

| Service | Internal Port | Host Port | Accessibility | Purpose |
|---|---|---|---|---|
| **backend** (NestJS) | `3000` | `3000` | Public / Gateway | Main API & Swagger UI (`/v1/docs`) |
| **ai-service** (FastAPI) | `8000` | *None* | **Private (Docker network only)** | Crisis detection & RAG recommendations |
| **postgres** (pgvector) | `5432` | `5432` (dev) | Docker / Local tools | Primary relational store with vector embeddings |
| **minio** (Storage) | `9000` | `9000` | Local / Client | S3-compatible document storage |
| **minio console** | `9001` | `9001` | Developer browser | Object storage administration UI |
| **ollama** (Optional) | `11434` | `11434` | Local / AI Service | Local LLM / embedding inference server |

---

## Prerequisites

- **Node.js**: `22.x` LTS (pinned in `.nvmrc`)
- **npm**: `10.x` or `11.x`
- **Docker & Docker Compose**: v2.20+
- **Python**: `3.12+` (for local AI service development)

---

## First Run in 5 Commands

```bash
# 1. Copy the environment file template
cp .env.example .env

# 2. Start the core services (PostgreSQL, MinIO, Backend, AI Service)
docker compose up --build -d

# 3. Verify that all containers are healthy
docker compose ps

# 4. Probe the system health endpoint
curl http://localhost:3000/v1/health

# 5. Access the interactive Swagger OpenAPI docs
# Open in your browser: http://localhost:3000/v1/docs
```

---

## Environment Variables Reference

| Variable | Default Value | Description |
|---|---|---|
| `NODE_ENV` | `development` | Runtime environment (`development`, `production`, `test`) |
| `PORT` | `3000` | NestJS HTTP server port |
| `DATABASE_URL` | `postgresql://...` | Connection URI for PostgreSQL database |
| `JWT_ACCESS_SECRET` | *(Safe dev placeholder)* | Secret for signing short-lived access tokens (min 16 chars) |
| `JWT_ACCESS_EXPIRATION`| `15m` | Access token lifespan |
| `JWT_REFRESH_SECRET` | *(Safe dev placeholder)* | Secret for signing refresh tokens (min 16 chars) |
| `JWT_REFRESH_EXPIRATION`| `7d` | Refresh token lifespan |
| `CNIC_HMAC_SECRET` | *(Safe dev placeholder)* | Key for computing keyed HMAC hashes of CNIC values |
| `CORS_ALLOWED_ORIGINS`| `http://localhost:3000`| Comma-separated list of allowed origins |
| `THROTTLE_TTL` | `60` | Rate limiting sliding window in seconds |
| `THROTTLE_LIMIT` | `100` | Maximum requests per client within rate limit window |
| `MINIO_ENDPOINT` | `localhost` / `minio` | MinIO hostname |
| `MINIO_PORT` | `9000` | MinIO S3 API port |
| `MINIO_BUCKET_NAME` | `healthdastaan-docs` | Target bucket auto-created during bootstrap |
| `AI_SERVICE_URL` | `http://ai-service:8000`| URL for backend to reach internal AI service |
| `LLM_MODEL` | `llama3.2` | Swappable LLM model name |
| `EMBEDDING_MODEL` | `nomic-embed-text` | Swappable embedding model name |
| `OLLAMA_BASE_URL` | `http://ollama:11434` | Ollama inference API endpoint |
| `DEFAULT_LOCALE` | `en-PK` | System regional locale |
| `DEFAULT_TIMEZONE` | `Asia/Karachi` | Default timezone |

---

## How to Add a New Module

To add a new modular monolith domain module (e.g., `telemedicine`):

1. **Create directory structure** under `src/modules/<module-name>/`:
   ```
   src/modules/telemedicine/
   ├── dto/
   │   └── index.ts
   ├── telemedicine.controller.ts
   ├── telemedicine.service.ts
   ├── telemedicine.repository.ts
   ├── telemedicine.module.ts
   └── telemedicine.controller.spec.ts
   ```

2. **Implement following the layering rule**:
   - `telemedicine.repository.ts`: Inject `PrismaService`, declare database queries.
   - `telemedicine.service.ts`: Inject `TelemedicineRepository` and any external module services.
   - `telemedicine.controller.ts`: Inject `TelemedicineService`, declare route handlers with DTO validation.
   - `telemedicine.module.ts`: Export `TelemedicineService` if other modules need to interact with it.

3. **Register the module** in `src/app.module.ts` under `imports`.

4. **Add unit and integration tests** ensuring test coverage.

---

## Development & Testing Commands

```bash
# Install dependencies
npm ci

# Run database migrations
npm run db:migrate

# Seed master super admin & foundational records
npm run prisma:seed

# Start backend in watch mode
npm run start:dev

# Run unit tests
npm test

# Run e2e tests
npm run test:e2e

# Code formatting & linting
npm run lint
npm run format

# Run Python AI service tests (from /ai-service)
cd ai-service && pytest && ruff check .
```
