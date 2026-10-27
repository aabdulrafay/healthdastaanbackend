# HealthDastaan Backend - Complete Project Walkthrough & Architecture Guide

Welcome to **HealthDastaan Backend**! This document provides a complete, beginner-friendly yet technically thorough explanation of everything your friend (Abdul Rafay) has built so far, the architectural decisions behind it, and a clear step-by-step roadmap for how you can smoothly continue developing the backend.

---

## 1. High-Level Project Overview

**HealthDastaan** is an interoperable Personal Health Record (PHR) system tailored for regional healthcare (with default localization for Pakistan, `en-PK` / `Asia/Karachi`). It follows international healthcare standards (**HL7 FHIR Release 4**) and integrates:
1. **Core PHR & Clinical Records** (Patient records, observations, encounters, lab results, prescriptions).
2. **Mental Health Tracking** (Assessments, moods, crisis detection).
3. **AI-driven Recommendations** (Retrieval-Augmented Generation / RAG and crisis response triage).

### The System Topology
```
[Flutter Mobile App]            [Next.js Web Client]
        │                                │
        └──────────────┬─────────────────┘
                       │ HTTP / REST (Prefix: /v1)
                       ▼
      ┌─────────────────────────────────┐
      │  HealthDastaan Backend (NestJS) │ (Public Port 3000)
      │  Modular Monolith Architecture  │
      │  - Auth       - PHR (FHIR R4)   │
      │  - Consent    - Appointments    │
      │  - Mental-H   - Notifications   │
      │  - Health Probe                 │
      └────────┬───────────────┬────────┘
               │               │ Internal Docker Network
               ▼               ▼
      ┌────────────────┐ ┌──────────────────────────────┐
      │ Neon / Postgres│ │ Private AI Service (FastAPI) │
      │  (pgvector 16) │ │ (Internal Port 8000 only)    │
      └────────────────┘ └──────────────┬───────────────┘
                                        │
                                        ▼
                                 ┌──────────────┐
                                 │ Ollama / LLM │
                                 └──────────────┘
```

---

## 2. Background: From Legacy Prototype to Clean Architecture

In August 2026, the project started as a quick prototype using basic Express.js and raw SQL migration files. 

Between **October 24 and October 27, 2026**, Abdul Rafay performed a complete architectural rewrite to transform this into an **enterprise-grade, production-ready system**:
- **Discarded** the raw Express scripts and unstructured migrations.
- **Adopted NestJS 10 (TypeScript with strict mode)** configured as a **Modular Monolith**.
- **Adopted Prisma 6 (ORM)** with PostgreSQL extensions (`pgvector` for AI embeddings, `pgcrypto` for UUIDs and cryptography).
- **Added a separate Python FastAPI service** (`ai-service`) for AI workloads, kept completely private on an internal network.
- **Configured Cloudflare R2 / S3 storage** and **Neon PostgreSQL connection pooling** in the latest commit (`3e35346`).

---

## 3. Tech Stack Breakdown

| Layer / Component | Technology | Purpose |
|---|---|---|
| **Core Framework** | **NestJS 10 (TypeScript)** | Modular, scalable enterprise backend |
| **Database ORM** | **Prisma 6** | Schema modeling, migrations, type-safe queries |
| **Primary Database** | **PostgreSQL 16 (Neon / pgvector)** | Relational data + Vector embeddings for AI RAG |
| **AI Microservice** | **Python 3.12 + FastAPI** | Dedicated service for crisis detection, patient intake & RAG |
| **Object Storage** | **Cloudflare R2 / MinIO** | S3-compatible medical document & attachment storage |
| **Validation** | **Zod** (config) & **class-validator** (DTOs) | Fail-fast boot validation & strict endpoint input checking |
| **Logging** | **Pino (`nestjs-pino`)** | High-performance JSON logging with PII/secret redaction |
| **Security** | **Helmet**, **Throttler**, **HMAC SHA-256** | HTTP headers, rate limiting, and encrypted CNIC storage |
| **Documentation** | **Swagger / OpenAPI** | Auto-generated interactive API docs at `/v1/docs` |
| **Containerization** | **Docker & Docker Compose** | Multi-stage production and local dev environments |
| **CI/CD** | **GitHub Actions** | Automated lint, format, test, and type-check on PRs |

---

## 4. Key Work Done by Your Friend

Here is a breakdown of what Abdul Rafay has implemented and where each piece lives in the codebase:

### A. Environment Configuration & Validation (`src/config/`)
- [src/config/env.validation.ts](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/src/config/env.validation.ts):
  - Uses **Zod** to validate all environment variables when the server starts.
  - **Fail-Fast**: If any required secret or URL is missing or malformed, the app refuses to boot with an explicit error message.
- [src/config/configuration.ts](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/src/config/configuration.ts):
  - Organizes variables into a clean configuration object (`app.database`, `app.jwt`, `app.security`, `app.storage`, `app.aiService`).
  - **Recent Commit Update**: Added dual database URL support for **Neon PostgreSQL** (`DATABASE_URL` with connection pooler and `DATABASE_URL_UNPOOLED` direct URL) and **Cloudflare R2 / S3** credentials alongside local MinIO.

### B. Core Infrastructure & Middlewares (`src/common/`)
- **Request Tracing ([src/common/middleware/request-id.middleware.ts](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/src/common/middleware/request-id.middleware.ts))**:
  - Automatically reads or generates a unique UUID `x-request-id` header for every single HTTP request.
  - Returned to the client in response headers and injected into every log message.
- **Global Error Envelope ([src/common/filters/global-exception.filter.ts](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/src/common/filters/global-exception.filter.ts))**:
  - Formats all HTTP and server errors into a single standardized shape:
    ```json
    {
      "statusCode": 404,
      "errorCode": "NOT_FOUND",
      "message": "Resource not found",
      "requestId": "550e8400-e29b-41d4-a716-446655440000"
    }
    ```
- **Logging with PII Protection ([src/app.module.ts](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/src/app.module.ts#L28-L75))**:
  - Configured with `nestjs-pino`.
  - Automatically redacts headers (`Authorization`, `Cookie`, `x-api-key`).
  - Explicitly suppresses request and response body logging so that sensitive health data and passwords are never written to disk or logs.
- **Rate Limiting & Security**:
  - Global rate limiter via `@nestjs/throttler` (default: 100 requests per 60 seconds).
  - Security headers via `helmet`.
  - Global URI versioning with prefix `v1` (`/v1/*`).
  - Swagger documentation mounted at `/v1/docs`.

### C. Database Layer & Prisma (`prisma/` & `src/database/`)
- [prisma/schema.prisma](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/prisma/schema.prisma):
  - Configured with PostgreSQL provider, pooled and direct URLs, and extensions: `vector` and `pgcrypto`.
  - First migration created: [prisma/migrations/20261024000000_enable_extensions/migration.sql](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/prisma/migrations/20261024000000_enable_extensions/migration.sql).
- [src/database/prisma.service.ts](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/src/database/prisma.service.ts):
  - Extends `PrismaClient` with lifecycle hooks (`onModuleInit`, `onModuleDestroy`).
  - Provides an `isHealthy()` method running `SELECT 1` to verify DB status.
- [prisma/seed.ts](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/prisma/seed.ts):
  - Stub seed script ready for synthetic test data.

### D. System Health Check Probe (`src/modules/health/`)
- [src/modules/health/health.controller.ts](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/src/modules/health/health.controller.ts) & [health.service.ts](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/src/modules/health/health.service.ts):
  - Fully working endpoint: `GET /v1/health`.
  - Actively probes both:
    1. PostgreSQL database connectivity (`SELECT 1`).
    2. Python AI Service HTTP health status (`GET /health`).
  - Covered with end-to-end tests in [test/app.e2e-spec.ts](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/test/app.e2e-spec.ts).

### E. Private AI Microservice (`ai-service/`)
- [ai-service/app/main.py](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/ai-service/app/main.py):
  - Python FastAPI microservice.
  - Dockerized with no public host ports exposed—accessible only internally via the Docker network `healthdastaan-net`.
  - Endpoints stubbed:
    - `GET /health` (Healthy)
    - `POST /v1/crisis-check` (HTTP 501 Not Implemented skeleton)
    - `POST /v1/intake` (HTTP 501 Not Implemented skeleton)
    - `POST /v1/recommend` (HTTP 501 Not Implemented skeleton)
  - Unit-tested with `pytest` in `ai-service/tests/test_main.py`.

### F. Domain Modules Skeletons (`src/modules/`)
Rafay set up all the core domain modules matching the modular monolith specification. Each module contains the complete 4-tier layer files:
1. **`auth/`**: [auth.controller.ts](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/src/modules/auth/auth.controller.ts), [auth.service.ts](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/src/modules/auth/auth.service.ts), [auth.repository.ts](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/src/modules/auth/auth.repository.ts), [auth.module.ts](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/src/modules/auth/auth.module.ts).
2. **`phr/`**: Personal Health Record module with FHIR R4 repository specification ([fhir-repository/README.md](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/src/modules/phr/fhir-repository/README.md)).
3. **`consent/`**: Patient consent management for doctor/provider data access.
4. **`appointments/`**: Appointment booking and doctor scheduling.
5. **`mental-health/`**: Mental wellness tracking, mood logging, and PHQ assessments.
6. **`notifications/`**: Alerts, reminders, and push notifications.

### G. Docker, Nginx & DevOps
- [docker-compose.yml](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/docker-compose.yml): Orchestrates `postgres` (pgvector 16), `minio` (S3 object storage), `minio-init` (bucket creator), `ai-service`, `backend`, and optional `ollama`.
- [docker-compose.dev.yml](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/docker-compose.dev.yml): Volume bindings for local hot-reloading.
- [nginx/nginx.conf](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/nginx/nginx.conf): Reverse proxy setup for SSL termination and load balancing.
- [Makefile](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/Makefile): Convenience commands (`make up`, `make migrate`, `make test`, `make build`).
- [.github/workflows/ci.yml](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/.github/workflows/ci.yml): Automated CI testing on GitHub.

---

## 5. Non-Negotiable Architectural Rules Established

When you write code in this repository, you must follow these rules created by Rafay:

### 1. The 4-Tier Layer Rule
Inside every module (`src/modules/<name>/`), maintain strict one-way dependencies:
```
Guards / Interceptors
        │
        ▼
   Controller       (HTTP routes & DTO validation ONLY — NO direct DB queries)
        │
        ▼
    Service         (Business logic, domain validations, orchestration)
        │
        ▼
   Repository       (Prisma ORM queries ONLY — NO business logic)
```

### 2. Strict Inter-Module Communication Rule
- Modules must communicate **exclusively via exported Domain Services**, NEVER through each other's database tables or repositories.
- *Example*: If the `AppointmentsService` needs patient data, it injects and calls `PhrService.getPatient(...)`. It must **never** import `PhrRepository` or run Prisma queries against PHR tables directly.

### 3. Database Rules
- **UUID Primary Keys**: Every table must use `@id @default(uuid())`. Auto-incrementing integers (`1, 2, 3`) are strictly forbidden.
- **Tenant & Patient Scoping**: Any table storing patient data must include `organization_id` and `patient_id`.
- **CNIC Security**: National Identity Cards (CNIC) must **NEVER** be stored in plaintext. Always hash them using SHA-256 HMAC with `CNIC_HMAC_SECRET`.
- **Synthetic Data Only**: Never store or seed real patient data. Always use fake/synthetic data.
- **Migrations Only**: Never use `prisma db push` in production. Always create migrations using `npm run db:migrate`.

---

## 6. What Is Implemented vs. What Is Pending

### Already Done & Ready
- Core NestJS application setup, configs, and lifecycle.
- Fail-fast environment variable validation with Zod.
- Structured Pino logging with automatic redaction.
- Request ID tracing middleware (`x-request-id`).
- Standard error response filter (`GlobalExceptionFilter`).
- Rate limiting and security middlewares (`helmet`, `@nestjs/throttler`).
- PostgreSQL configuration with Neon pooling and `vector` + `pgcrypto` extensions enabled.
- System health check probe (`GET /v1/health`) testing DB and AI service.
- Python FastAPI AI microservice skeleton with health probe and tests.
- Docker multi-stage setups and Compose manifests.
- CI pipeline in GitHub Actions.
- All module directory structures and skeletons created.

### What Needs to Be Done (Your Work Ahead)
1. **Define Database Models in `prisma/schema.prisma`**:
   - `User`, `Role`, `RefreshToken`
   - `Organization`, `Provider`, `Patient`
   - FHIR R4 clinical tables (`Observation`, `Condition`, `Encounter`, `MedicationRequest`, etc.)
   - `Consent`, `Appointment`, `MentalHealthAssessment`, `Notification`
2. **Implement the Auth Module**:
   - Patient / Provider / Admin registration and login.
   - Password hashing with `bcrypt` / `argon2`.
   - JWT Access Token & Refresh Token issuance and rotation.
   - Auth Guards (`JwtAuthGuard`, `RolesGuard`, `PermissionsGuard`).
3. **Implement the PHR Module (FHIR R4)**:
   - CRUD for Patient profile and demographics.
   - Uploading medical documents to Cloudflare R2 / MinIO.
   - Recording clinical observations, lab reports, and vitals.
4. **Implement Consent Management**:
   - Granting / revoking doctor access to patient records.
5. **Implement Appointments & Notifications**:
   - Booking, rescheduling, and status updates.
6. **Implement AI Service Features**:
   - RAG pipeline with `pgvector` embeddings in FastAPI.
   - Crisis triage detection for mental health check-ins.

---

## 7. How to Run the Project Locally

### Step 1: Install Dependencies
```bash
npm install
```

### Step 2: Set Up Environment Variables
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```
*(The defaults in `.env.example` already include valid placeholder secrets and Neon test DB URLs for development).*

### Step 3: Run Database Migrations
```bash
npm run db:migrate
```

### Step 4: Run the Backend
```bash
npm run start:dev
```
The server will start on port `3000`. You can check:
- **Health Check**: `http://localhost:3000/v1/health`
- **Swagger Documentation**: `http://localhost:3000/v1/docs`

### Step 5: Run Tests
```bash
# Unit tests
npm test

# End-to-end tests
npm run test:e2e
```

### Alternatively: Run with Docker Compose
```bash
docker compose up --build -d
```
Verify all containers:
```bash
docker compose ps
```

---

## 8. Recommended Next Step: Building the Database Models & Auth

The logical place to start coding is:
1. Add the **Core Identity & User Models** (`User`, `Patient`, `Provider`, `Organization`, `RefreshToken`) into [prisma/schema.prisma](file:///c:/Users/dell/Desktop/FYP/GitHub_Code/healthdastaanbackend/prisma/schema.prisma).
2. Run `npm run db:migrate` to generate the new migration.
3. Build the endpoints in `src/modules/auth/` (`/v1/auth/register`, `/v1/auth/login`, `/v1/auth/refresh`).

You are now in a prime position to start coding cleanly without breaking any established architectural patterns!
