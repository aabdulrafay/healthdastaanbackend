# HealthDastaan Backend — Full Architecture Details & Current System State

> **Last Updated**: November 17, 2026  
> **Status**: Production-Ready Authentication, Dual Role Support, Unified 44-Table Database Schema, Full Implementation of Architectural Decisions & Security Roadmap (ADR-001 through ADR-030), Module M5 (FHIR Repository + Core Mappers + HAPI FHIR Client Bridge), Hardened Row-Level Security (RLS) on Consents & Audit Tables, Zero-Trust Clinical Data Access Gating via ConsentService, Automated Consent Expiration Tasks, Multi-Tier Rate Limiting, Anti-Enumeration Timing Equalization, Reusable Cross-Cutting Security Components, 8 Automated CI/CD Pipelines with Gitleaks Security Scanning, 100% Passing Unit Tests (22 suites / 154 tests) & Full E2E Test Coverage (PHR, Organizations, Consent, Admin, Auth) on Live Neon PostgreSQL.
> **Status**: Production-Ready Authentication, Dual Role Support, Unified 44-Table Database Schema, Full Implementation of Architectural Decisions & Security Roadmap (ADR-001 through ADR-030), M3 Identity Matching & Merge Module (Master Patient Index, Duplicate Detection with Conflicting Identifiers Penalty, Review Tasks with Atomic Resolution, Patient Merge & Complete Reversible Undo, Mislinked Record Relinking, Row-Level Deterministic Lock Serialization, Consent Collision Preservation), Hardened Row-Level Security (RLS) on Consents & Audit Tables, Zero-Trust Clinical Data Access Gating via ConsentService, Automated Consent Expiration Tasks, Multi-Tier Rate Limiting, Anti-Enumeration Timing Equalization, Reusable Cross-Cutting Security Components, 8 Automated CI/CD Pipelines, 100% Passing Unit Tests (20 suites / 173 tests) & E2E Integration Tests (38/38 M3 E2E tests) on Live Neon PostgreSQL.

---

## 1. High-Level Project Overview

**HealthDastaan** is an enterprise-grade, interoperable Personal Health Record (PHR) and mental health platform adhering to the **HL7 FHIR Release 4** standard, integrated with semantic AI recommendations and multi-tenant clinic/hospital integration. Default system regional localization is configured for Pakistan (`en-PK` / `Asia/Karachi`).

### 1.1 Core Pillars

1. **Core PHR & Clinical Records**: Master longitudinal health records across encounters, observations, lab reports, conditions, allergies, and prescriptions.
2. **Dual-Role Identity & Access**: Single user accounts supporting simultaneous Patient and Practitioner roles with E.164 phone normalization and HMAC-SHA256 national identity hashing.
3. **Multi-Tenant Healthcare Facilities**: Comprehensive organization onboarding, administrative review, staff role binding (`owner`, `admin`, `staff`), and machine-to-machine OAuth2 client credentials for EHR/LIS integrations.
4. **Mental Health Tracking**: Standardized psychometric screening (PHQ-9, GAD-7), longitudinal mood tracking, and crisis signal detection.
5. **AI-Driven Clinical Recommendations**: Semantic RAG search using 384-dimensional vector embeddings (`pgvector`) with private network isolation.
6. **Defense-in-Depth Security**: Strict DTO whitelisting, multi-tier rate limiting, constant-time authentication timing equalization, stored XSS prevention with magic byte sniffing, outbound SSRF defense, and database-level RLS.
7. **Algorithmic Efficiency & High-Concurrency Scalability (ADR-021)**: Code complexity analysis ($O(1)$ lookups, pagination, connection pooling, $N+1$ avoidance) to ensure sub-50ms API responsiveness under high user traffic, paired with mandatory zero-client-trust server-side validation.

### 1.2 System Topology

```
[Flutter Mobile App]                  [Next.js Web Client]
        │                                      │
        └──────────────────┬───────────────────┘
                           │ HTTPS / JSON (Prefix: /v1)
                           │ Swagger: /v1/docs
                           ▼
          ┌──────────────────────────────────┐
          │   HealthDastaan Backend (NestJS) │ (Public Port 3000)
          │   Modular Monolith Architecture  │
          │   - auth           - phr         │
          │   - consent        - appointments│
          │   - mental-health  - notification│
          │   - organizations  - admin       │
          │   - identity       - health      │
          │   - database                     │
          └──────────────┬─────────────┬─────┘
                         │             │ Internal Docker Network (healthdastaan-net)
                         ▼             ▼
          ┌────────────────┐ ┌────────────────────────────────┐
          │ Neon PostgreSQL│ │  Private AI Microservice       │
          │ (pgvector 16)  │ │  (Python 3.12 / FastAPI)       │
          │ 42 Tables + RLS│ │  (Internal Port 8000 only)     │
          └────────────────┘ └───────────────┬────────────────┘
                                             │
                                             ▼
                                     ┌───────────────┐
                                     │ Ollama / LLM  │
                                     │ (Port 11434)  │
                                     └───────────────┘
```

---

## 2. Tech Stack Breakdown

| Layer / Component       | Technology                    | Version         | Purpose                                                                                                             |
| ----------------------- | ----------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------- |
| **Core Framework**      | **NestJS (TypeScript)**       | `10.4.15`       | Strict TypeScript modular monolith backend                                                                          |
| **Database ORM**        | **Prisma ORM**                | `6.3.0`         | Type-safe queries, migrations, connection management                                                                |
| **Primary Database**    | **PostgreSQL**                | `16.x`          | Hosted on Neon with pooled & direct URLs                                                                            |
| **Database Extensions** | **`pgvector` & `pgcrypto`**   | Latest          | 384-dim vector embeddings & cryptographic hashing                                                                   |
| **AI Microservice**     | **Python / FastAPI**          | `3.12`          | Private crisis detection, RAG & patient intake                                                                      |
| **Object Storage**      | **Cloudflare R2 / MinIO**     | S3 API          | Diagnostic reports, prescriptions & PMDC licenses                                                                   |
| **Validation**          | **Zod & class-validator**     | `3.24` / `0.14` | Fail-fast boot env validation & HTTP DTO sanitization                                                               |
| **Structured Logging**  | **Pino (`nestjs-pino`)**      | `9.6`           | JSON logs with automated PII & secret redaction                                                                     |
| **Security & Guards**   | **Helmet, Throttler, Bcrypt** | Latest          | HTTP security headers, rate limiting, password hashing                                                              |
| **Authentication**      | **Passport JWT & Crypto**     | `0.7` / `4.0`   | Dual-role JWT access tokens, token family rotation                                                                  |
| **API Documentation**   | **Swagger / OpenAPI**         | `8.1.1`         | Interactive documentation mounted at `/v1/docs` (automatically disabled in production unless `ENABLE_SWAGGER=true`) |
| **Containerization**    | **Docker & Docker Compose**   | Multi-stage     | Non-root Alpine production images with health checks                                                                |
| **CI/CD Automation**    | **GitHub Actions**            | v4              | Automated linting, tests, migrations & GHCR deploy                                                                  |

---

## 3. Current Architecture & Code Organization

The application enforces strict architectural boundaries across all modules under `src/modules/`:

```
src/
├── app.module.ts              # Root application module with Pino, Throttler, Config
├── main.ts                    # Bootstrap: /v1 prefix, Swagger, ValidationPipe, CORS, Helmet
├── common/                    # Cross-cutting concerns & Reusable Security Suite
│   ├── decorators/            # @CurrentUser(), @Roles(), @RequireFeatureFlag()
│   ├── dto/                   # Unified ApiResponseDto & ErrorResponseDto
│   ├── filters/               # GlobalExceptionFilter (Prisma P2002/P2025/P2003 mapping & prod masking)
│   ├── guards/                # JwtAuthGuard, RolesGuard, FeatureFlagsGuard, ThrottlerGuard
│   ├── interceptors/          # PayloadNormalizationInterceptor, SanitizeLogInterceptor
│   ├── middleware/            # RequestIdMiddleware (x-request-id tracing)
│   ├── services/              # SsrfFilterService (DNS & RFC 1918 / Cloud metadata IP blocks)
│   ├── utils/                 # verifyWebhookSignature (constant-time HMAC-SHA256)
│   └── validators/            # FileUploadValidator, IsStrongPassword, RequireAtLeastOne, IsPastDate
├── config/                    # Configuration management
│   ├── configuration.ts       # Typed config tree
│   └── env.validation.ts      # Fail-fast boot validation using Zod
├── database/                  # Prisma service layer
│   ├── prisma.service.ts      # Client lifecycle hooks, isHealthy() probe
│   └── prisma.service.spec.ts # Unit tests for database connectivity
└── modules/                   # Domain Modules (4-Tier Architecture)
    ├── auth/                  # Dual-Role Authentication & Token Rotation (Rate-Limited 5 req/min)
    ├── phr/                   # Clinical Core & PHR records (Encounters, Vitals, Conditions, Documents)
    ├── fhir/                  # M5: Independent HL7 FHIR R4 Module, Mappers, Local Repo & HAPI FHIR Bridge
    ├── consent/               # Dynamic patient consent & provider access control
    ├── appointments/          # Doctor availability slots & patient bookings
    ├── mental-health/         # Mood logging, PHQ assessments, AI signals
    ├── notifications/         # Multi-platform device push notification registry
    ├── organizations/         # Multi-tenant Hospital/Clinic governance & OAuth2 API Clients
    ├── admin/                 # RBAC Admin controls, User Blocking/Suspension, Audit Log views
    ├── identity/              # M3 Master Patient Index, Duplicate Detection, Review Tasks, Patient Merge & Complete Undo, Mislinked Record Relinking
    ├── feature-flags/         # Dynamic API Kill-Switch & Maintenance Mode
    └── health/                # System probe checking DB and AI microservice
```

### The 4-Tier Layer Rule

Inside every domain module:

```
Guards / Interceptors
        │
        ▼
   Controller       (HTTP routing, Swagger docs & DTO validation ONLY — NO direct DB queries)
        │
        ▼
      Service         (Business rules, encryption, orchestration, transaction management)
        │
        ▼
     Repository       (Prisma queries ONLY — NO business logic)
```

- **Inter-Module Communication**: Modules communicate **exclusively via exported Domain Services**, never by querying foreign database tables or repositories directly.

---

## 4. Reusable Cross-Cutting Security Components (`src/common/`)

The backend provides a standardized, tested suite of security components designed for cross-cutting usage across all present and future modules:

| Component                             | Path                                                           | Description & Security Protection                                                                                                                                                                                         |
| ------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`PayloadNormalizationInterceptor`** | `src/common/interceptors/payload-normalization.interceptor.ts` | Recursively strips empty strings `""` and `null` from optional DTO fields and trims string values, preventing class-validator regex errors on blank form submissions.                                                     |
| **`SanitizeLogInterceptor`**          | `src/common/interceptors/sanitize-log.interceptor.ts`          | Masks sensitive fields (`password`, `token`, `secret`, `accessToken`, `refreshToken`, `authorization`, Pakistani CNIC `42101-*******-1`, phone numbers) from HTTP logs.                                                   |
| **`FileUploadValidator`**             | `src/common/validators/file-upload.validator.ts`               | Enforces 5 MB limit, strict MIME whitelist (`application/pdf`, `image/jpeg`, `image/png`), unconditional SVG rejection (stored XSS defense), and binary magic byte sniffing for PDF, JPEG, and PNG.                       |
| **`ClinicalFileUploadInterceptor`**   | `src/modules/phr/upload.interceptor.ts`                        | Intercepts multipart file uploads to perform automated validation via `FileUploadValidator`.                                                                                                                              |
| **`SsrfFilterService`**               | `src/common/services/ssrf-filter.service.ts`                   | Resolves DNS and blocks outbound calls to RFC 1918 private IPs (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), loopbacks (`127.0.0.1`, `::1`), and cloud metadata (`169.254.169.254`).                                 |
| **`verifyWebhookSignature`**          | `src/common/utils/webhook-signature.util.ts`                   | Constant-time HMAC-SHA256 signature verification helper using `crypto.timingSafeEqual` to eliminate timing attacks.                                                                                                       |
| **`GlobalExceptionFilter`**           | `src/common/filters/global-exception.filter.ts`                | Maps Prisma errors (`P2002` $\rightarrow$ 409 Conflict, `P2025` $\rightarrow$ 404 Not Found, `P2003` $\rightarrow$ 400 Bad Request) and masks internal errors to `'An unexpected internal error occurred'` in production. |

---

## 5. Current Database State & Schema Specifications

The database schema is managed via Prisma migrations and is synchronized with **Neon PostgreSQL**.

### 5.1 Applied Migrations (`prisma/migrations/`)

1. `20261024000000_enable_extensions`: Enables `pgcrypto` and `vector`.
2. `20261027112613_init_core_schema`: Creates foundational tables.
3. `20261027112746_constraints_indexes_triggers`: Check constraints, GIN JSON index, HNSW vector indexes, append-only triggers on `audit_log` and `patient_merge_history`.
4. `20261027113037_row_level_security`: Enforces tenant-based Row-Level Security with `NOBYPASSRLS`.
5. `20261028072220_add_dual_role_and_nationality`: Adds `users.nationality_code`, `practitioners.registration_country`, and `practitioners.verified`.
6. `20261028082044_add_admin_system_and_feature_flags`: Adds `AdminProfile`, `AdminRole`, `system_feature_flags`, and user suspension controls.
7. `20261028122758_add_organization_address_and_rejected_status`: Adds `organizations.address` and `rejected` enum value to `OrganizationStatus`.
8. `20261116183000_consent_and_audit_security`: Enables & forces RLS on `consents` and `audit_log` tables, adds `app_practitioner_id()` and `app_is_context_set()`, adds partial unique index `consents_active_unique_idx`, and adds performance composite index `idx_consents_check_perf`.

### 5.2 Unified 42-Table Catalog

| Domain                      | Tables                                                                                                                                                                                                                                                          | Description                                                                      |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| **Identity & Access**       | `users`, `refresh_tokens`, `verification_codes`, `patients`, `patient_identifiers`, `patient_merge_history`, `identity_review_tasks`, `organizations`, `organization_members`, `api_clients`, `practitioners`, `practitioner_credentials`, `practitioner_roles` | Core accounts, token family rotation, multi-role profiles, PMDC credential files |
| **Clinical Core (FHIR R4)** | `encounters`, `observations`, `conditions`, `medication_requests`, `medication_statements`, `allergy_intolerances`, `document_references`                                                                                                                       | Consultations, LOINC vitals/labs, ICD-10 diagnoses, prescriptions, R2 file links |
| **Governance & Interop**    | `consents`, `audit_log`, `fhir_resources`, `idempotency_keys`                                                                                                                                                                                                   | Dynamic data access policies, immutable audit trail, native FHIR JSONB store     |
| **Scheduling**              | `availability_slots`, `appointments`                                                                                                                                                                                                                            | Telehealth/in-person slots and active booking statuses                           |
| **Mental Health & AI**      | `mood_entries`, `assessments`, `ai_conversations`, `care_plans`, `goals`, `recommendations`, `recommendation_feedback`, `knowledge_chunks`, `patient_embeddings`                                                                                                | Daily mood/energy, PHQ-9/GAD-7, AI extracted signals, 384-dim HNSW embeddings    |
| **Extended Clinical**       | `immunizations`, `procedures`, `extraction_queue`, `ratings`, `reminders`, `lifestyle_log`, `device_tokens`                                                                                                                                                     | Vaccine logs, surgical procedures, OCR queue, FCM push tokens                    |

---

## 6. Authentication, Security & Anti-Enumeration

The Authentication module (`src/modules/auth/`) is complete, hardened, and verified with live tests.

### 6.1 Multi-Tier Rate Limiting (ADR-BE-003)

- Global rate limiting: 100 requests per minute per IP via `ThrottlerGuard`.
- Dedicated authentication rate limiting on `POST /v1/auth/login`: **5 requests per 60 seconds per IP** enforced via `@Throttle({ default: { limit: 5, ttl: 60000 } })` (relaxed in automated testing environments). Exceeding the window triggers `429 Too Many Requests`.

### 6.2 Anti-Enumeration & Constant-Time Verification (ADR-BE-004)

- **Generic Error Contract**: All login credential failures return an identical `401 Unauthorized` with message:
  ```json
  {
    "statusCode": 401,
    "errorCode": "UNAUTHORIZED",
    "message": "Invalid email or password",
    "requestId": "123e4567-e89b-12d3-a456-426614174000"
  }
  ```
- **Timing Equalization**: If an identifier does not exist in `users`, `AuthService` executes a dummy `bcrypt.compare(dto.password, DUMMY_BCRYPT_HASH)` to ensure constant CPU execution time, defeating timing analysis attacks.

### 6.3 Dual Role & Identity Lifecycle

- **Central Identity**: `users` table holds login credentials, email, phone, and nationality code.
- **Dynamic Role Derivation**: Evaluates presence of associated `patients` and `practitioners` records (`["patient"]`, `["practitioner"]`, or `["patient", "practitioner"]`).
- **National Identity Hashing**: Pakistani CNICs are normalized and hashed using keyed HMAC-SHA256 (`CNIC_HMAC_SECRET`). Plaintext CNICs are never persisted in the database.
- **Phone Normalization**: Numbers are normalized to E.164 (e.g. `+923001234567`) and saved in `patient_identifiers`.
- **Token Family Rotation**: 15-minute access tokens and 7-day refresh tokens with cryptographic SHA-256 storage and immediate family-wide revocation upon reuse detection.

---

## 7. Organizations & Facilities Governance (ADR-BE-002)

### 7.1 Organization Verification States

- States: `pending`, `verified`, `suspended`, `rejected`.
- Administrative review via `PATCH /v1/admin/organizations/:id/status` requiring administrative `reason` (min 5 characters).

### 7.2 Automatic Cascade OAuth2 Token Revocation

Setting an organization to `suspended` or `rejected` executes an automated database kill-switch:

1. Updates organization status in `organizations`.
2. Marks all active OAuth2 client credentials in `api_clients` as `status: 'revoked'` with `revokedAt = NOW()`.
3. Appends an immutable `ORGANIZATION_STATUS_UPDATED` record into `audit_log`.

---

## 8. Current Testing & Quality Assurance Status

### 8.1 Automated Test Execution Results

```
========================= TEST SUITES SUMMARY =========================
Unit Tests (npm test):
  Test Suites: 23 passed, 23 total
  Tests:       159 passed, 159 total
  Duration:    ~35s (100% green coverage)

E2E Integration Tests (npm run test:e2e):
  Test Suites: 6 passed (consent.e2e-spec.ts, phr.e2e-spec.ts, admin.e2e-spec.ts, organizations.e2e-spec.ts, auth.e2e-spec.ts, fhir.e2e-spec.ts)
  Tests:       113+ passed (including 24 FHIR unit & 9 FHIR live integration tests against HAPI FHIR + Neon PostgreSQL)
  Duration:    Executed against live Neon PostgreSQL instance
========================================================================
```

### 8.2 Unit Test Suites Breakdown

1. `src/modules/admin/admin.service.spec.ts` (Admin creation, role hierarchy, user status toggles)
2. `src/modules/auth/auth.service.spec.ts` (Login, registration, dual-role linking, replay defense, lockout)
3. `src/modules/auth/auth.controller.spec.ts` (Auth HTTP endpoints)
4. `src/modules/organizations/organizations.service.spec.ts` (Registration, review, API client creation & revocation)
5. `src/modules/feature-flags/feature-flags.guard.spec.ts` (503 maintenance mode interception)
6. `src/common/filters/global-exception.filter.spec.ts` (Prisma P2002/P2025/P2003 mapping & prod masking)
7. `src/common/validators/custom-validators.spec.ts` (Password complexity, cross-field presence, past dates)
8. `src/common/validators/file-upload.validator.spec.ts` (Size limits, MIME whitelist, magic bytes, SVG rejection)
9. `src/common/interceptors/security-interceptors.spec.ts` (Payload normalization, log redaction)
10. `src/common/services/ssrf-filter.service.spec.ts` (Outbound SSRF filtering & constant-time webhook signatures)
11. `src/database/prisma.service.spec.ts` (Connection lifecycle)
12. `src/modules/phr/phr.service.spec.ts` (PHR clinical service: profile, encounters, observations, conditions, medications, allergies, R2 upload, zero-trust consent gating)
13. `src/modules/phr/phr.controller.spec.ts` (PHR HTTP endpoints & standard response wrapping)
14. `src/modules/consent/consent.service.spec.ts` (Consent service: grant, withdraw, vector purge hook, list, hasActiveConsent, getAuthorizedPatientIds, access-log)
15. `src/modules/consent/consent.controller.spec.ts` (Consent & AccessLog HTTP handlers & response envelopes)
16. `src/modules/appointments/appointments.controller.spec.ts` (Appointments controller skeleton)
17. `src/modules/mental-health/mental-health.controller.spec.ts` (Mental health controller skeleton)
18. `src/modules/notifications/notifications.controller.spec.ts` (Notifications controller skeleton)
19. `src/common/utils/envelope.util.spec.ts` (Standard response envelope wrapper & pagination metadata hoisting)
20. `src/modules/fhir/mappers/mappers.spec.ts` (FHIR R4 bi-directional mappers for Patient, Observation, Encounter, Condition, DocumentReference, Bundle)
21. `src/modules/fhir/fhir.repository.spec.ts` (FHIR R4 resource persistence, auto-versioning, history retrieval)
22. `src/modules/fhir/fhir.service.spec.ts` (FHIR business logic, consent gating via `verifyClinicalAccess`, bundle creation)
23. `src/modules/fhir/fhir.controller.spec.ts` (FHIR HTTP endpoints returning raw `application/fhir+json`)

---

## 9. System Governance, Scalability & Security Mandates (ADR-020 to ADR-030)

### 9.1 Continuous Documentation & API Secrets Policy (ADR-020)

- **Mandatory Documentation Synchronization**:
  - Any modification to database schemas, Prisma models, migrations, modules, or configurations MUST immediately update this file (`docs/Backend_Full_Details&CurrentState.md`).
  - **Architecture Synchronization**:
    - Any database schema, model, migration, or constraint change MUST synchronously update [`docs/Architecture/Database.md`](./Architecture/Database.md) (44 models).
    - Any system topology, security guard, module boundary, or pipeline change MUST synchronously update [`docs/Architecture/System.md`](./Architecture/System.md).
  - Any API endpoint created, updated, or removed MUST be documented synchronously in `docs/API/` (`AUTH_APIS.md`, `ADMIN_AND_CONTROL_APIS.md`, `HOSPITAL_AND_CLINIC_APIS.md`, `PHR_APIS.md`, `CONSENT_APIS.md`).
- **🔒 CRITICAL SECURITY MANDATE — Zero API Secrets Leakage**:
  - NEVER write, leak, or commit real API secrets, database passwords, private keys, HMAC secret peppers, or tokens in documentation, markdown files, logs, or comments.
  - All documentation examples MUST use sanitized mock placeholders (e.g., `<SUPER_ADMIN_JWT>`, `hd_sec_[REDACTED]`, `Bearer *****`).

### 9.2 High-Traffic Algorithmic Efficiency & Server-Side Validation (ADR-021)

- **Algorithmic Complexity**: Prioritize $O(1)$ HashSets/HashMaps and $O(n \log n)$ algorithms over nested loops; keep hot authentication and feature-flag paths in zero-latency memory.
- **High-Traffic Optimization**: Mandatory indexing on foreign keys and filter fields; avoid $N+1$ queries using Prisma `include` with selective field projection (`select: { id: true, name: true }`); mandatory pagination (`page`, `limit \le 100`) on all listing endpoints.
- **Zero Client Trust & Mandatory Server-Side Validation**: Client validation in Flutter/Next.js is purely ergonomic. The backend validates 100% of all DTOs, parameters, regex patterns, cross-field invariants, and role permissions server-side, failing closed immediately on invalid input.

---

### 9.3 Mandatory Automated & E2E Testing Verification (ADR-022)

- **Mandatory Testing Gate**: Whenever an API endpoint is created, modified, or updated, comprehensive automated unit (`*.spec.ts`) and end-to-end (`*.e2e-spec.ts`) tests MUST be executed and pass before merging or releasing.
- **Multi-Tier Test Verification**:
  - Unit tests verify service logic, DTO validation, edge cases, and error branches.
  - E2E tests (`supertest`) verify the full HTTP request-response cycle, authentication guards, DTO whitelisting, and response envelopes.
  - Zero TypeScript build errors (`npm run build`).
- **Regression Prevention**: Guaranteed zero breaking changes or regressions across web (`admin.healthdastaan.com`, `healthdastaan.com`) and mobile applications.

### 9.4 Expanded Architecture Decision Catalog (ADR-023 to ADR-030)

- **ADR-023**: Universal Zero-Client-Trust & Server-Authoritative Identity Principle (Mandatory server-side session resolution).
- **ADR-024**: Cryptographic Refresh Token Rotation (RTR) & Stolen Token Family Invalidation.
- **ADR-025**: Protected Health Information (PHI) & PII Zero-Leakage in Observability Pipelines.
- **ADR-026**: Anti-Enumeration & Constant-Time Security Operations (Timing equalization & dummy bcrypt execution).
- **ADR-027**: Direct-to-Storage Presigned Clinical Uploads & Streaming Gateway Bypass.
- **ADR-028**: Lifelong Clinical Data Retention, Immutability & Audit-Backed Soft Deletions.
- **ADR-029**: Database Connection Budgeting & Serverless Pooler Resilience.
- **ADR-030**: HL7 FHIR R4 Idempotent Resource Federation & Cross-Institutional MRN Harmonization.

---

## 10. API Summary Reference

| Method   | Endpoint                               | Auth          | Rate Limit    | Description                                                                 |
| -------- | -------------------------------------- | ------------- | ------------- | --------------------------------------------------------------------------- |
| `POST`   | `/v1/auth/register/patient`            | None          | Global        | Register patient account & dispatch OTP                                     |
| `POST`   | `/v1/auth/register/practitioner`       | None          | Global        | Register practitioner account & dispatch OTP                                |
| `POST`   | `/v1/auth/verify-otp`                  | None          | Global        | Verify 6-digit OTP to activate account or approve password reset            |
| `POST`   | `/v1/auth/login`                       | None          | **5 req/min** | Authenticate with email/phone & password (anti-enumeration protected)       |
| `GET`    | `/v1/auth/me`                          | Bearer        | Global        | Retrieve profile of authenticated user (returns `roles: string[]`)          |
| `POST`   | `/v1/auth/forgot-password`             | None          | Global        | Request password reset 6-digit OTP code                                     |
| `POST`   | `/v1/auth/reset-password`              | None          | Global        | Reset password using verified OTP code                                      |
| `POST`   | `/v1/auth/refresh`                     | None          | Global        | Rotate refresh token for a new token pair                                   |
| `POST`   | `/v1/auth/logout`                      | Bearer        | Global        | Revoke refresh token and terminate session                                  |
| `POST`   | `/v1/organizations/register`           | None          | Global        | Register healthcare facility (Hospital/Clinic/Lab) & admin                  |
| `GET`    | `/v1/organizations/me/api-clients`     | Bearer        | Global        | List provisioned API clients for organization                               |
| `POST`   | `/v1/organizations/me/api-clients`     | Bearer        | Global        | Provision new OAuth2 API client credentials                                 |
| `DELETE` | `/v1/organizations/me/api-clients/:id` | Bearer        | Global        | Revoke OAuth2 API client credentials                                        |
| `POST`   | `/v1/auth/client-credentials`          | Client Secret | Global        | Exchange API client credentials for machine-to-machine JWT                  |
| `GET`    | `/v1/admin/organizations`              | Admin Bearer  | Global        | Paginated list of healthcare organizations with filters                     |
| `GET`    | `/v1/admin/organizations/:id`          | Admin Bearer  | Global        | Complete organization dossier & provisioned API clients                     |
| `PATCH`  | `/v1/admin/organizations/:id/status`   | Admin Bearer  | Global        | Update status (`verified`, `suspended`, `rejected`) with cascade revocation |
| `GET`    | `/v1/admin/users`                      | Admin Bearer  | Global        | List registered users with status & search filters                          |
| `GET`    | `/v1/admin/users/:id`                  | Admin Bearer  | Global        | Retrieve full user profile & block audit history                            |
| `PATCH`  | `/v1/admin/users/:id/status`           | Admin Bearer  | Global        | Block, suspend, or re-activate user account                                 |
| `POST`   | `/v1/admin/users/:id/revoke-tokens`    | Admin Bearer  | Global        | Batch revoke all active refresh tokens for user                             |
| `GET`    | `/v1/admin/admins`                     | Super Admin   | Global        | List system administrators                                                  |
| `POST`   | `/v1/admin/admins`                     | Super Admin   | Global        | Create privileged admin account (with phone/password regex)                 |
| `PATCH`  | `/v1/admin/admins/:id`                 | Super Admin   | Global        | Update administrator roles, privileges, or department                       |
| `DELETE` | `/v1/admin/admins/:id`                 | Super Admin   | Global        | Delete admin account (with self & last super admin protection)              |
| `GET`    | `/v1/admin/feature-flags`              | Admin Bearer  | Global        | List system feature flags & maintenance states                              |
| `PATCH`  | `/v1/admin/feature-flags/:key`         | Admin Bearer  | Global        | Enable or disable system feature flag / API                                 |
| `GET`    | `/v1/admin/audit-logs`                 | Admin Bearer  | Global        | Filter immutable regulatory audit trail                                     |
| `GET`    | `/v1/health`                           | None          | Global        | System probe checking database and AI microservice                          |
| `GET`    | `/v1/phr/me`                           | Bearer        | Global        | Retrieve authenticated patient's profile & identifiers                      |
| `PATCH`  | `/v1/phr/me`                           | Bearer        | Global        | Update patient demographics (gender, bloodType, etc.)                       |
| `POST`   | `/v1/phr/me/identifiers`               | Bearer        | Global        | Register national identity credential (CNIC HMAC hashing)                   |
| `GET`    | `/v1/phr/me/identifiers`               | Bearer        | Global        | List registered patient identifiers                                         |
| `POST`   | `/v1/phr/encounters`                   | Bearer        | Global        | Record new clinical encounter / visit                                       |
| `GET`    | `/v1/phr/encounters`                   | Bearer        | Global        | List clinical encounters (paginated & filtered)                             |
| `GET`    | `/v1/phr/encounters/:id`               | Bearer        | Global        | Get single encounter details with nested clinical records                   |
| `PATCH`  | `/v1/phr/encounters/:id`               | Bearer        | Global        | Update encounter status or closing period                                   |
| `POST`   | `/v1/phr/observations`                 | Bearer        | Global        | Log vitals or laboratory observation                                        |
| `GET`    | `/v1/phr/observations`                 | Bearer        | Global        | List observations (filtered by category, code, date)                        |
| `GET`    | `/v1/phr/observations/:id`             | Bearer        | Global        | Retrieve single observation by UUID                                         |
| `PATCH`  | `/v1/phr/observations/:id`             | Bearer        | Global        | Update observation or soft delete (`isActive: false`)                       |
| `POST`   | `/v1/phr/conditions`                   | Bearer        | Global        | Record health condition / diagnosis                                         |
| `GET`    | `/v1/phr/conditions`                   | Bearer        | Global        | List conditions (filter by clinical/verification status)                    |
| `GET`    | `/v1/phr/conditions/:id`               | Bearer        | Global        | Retrieve single condition record                                            |
| `PATCH`  | `/v1/phr/conditions/:id`               | Bearer        | Global        | Update condition clinical status or abatement date                          |
| `POST`   | `/v1/phr/medication-requests`          | Bearer        | Global        | Log prescribed medication order                                             |
| `GET`    | `/v1/phr/medication-requests`          | Bearer        | Global        | List prescribed medications                                                 |
| `GET`    | `/v1/phr/medication-requests/:id`      | Bearer        | Global        | Retrieve single prescription record                                         |
| `PATCH`  | `/v1/phr/medication-requests/:id`      | Bearer        | Global        | Update prescription status (active, completed, stopped)                     |
| `POST`   | `/v1/phr/medication-statements`        | Bearer        | Global        | Log patient-reported over-the-counter or herbal drug                        |
| `GET`    | `/v1/phr/medication-statements`        | Bearer        | Global        | List patient-reported medications                                           |
| `GET`    | `/v1/phr/medication-statements/:id`    | Bearer        | Global        | Retrieve single medication statement                                        |
| `PATCH`  | `/v1/phr/medication-statements/:id`    | Bearer        | Global        | Update medication statement                                                 |
| `POST`   | `/v1/phr/allergies`                    | Bearer        | Global        | Record allergy intolerance                                                  |
| `GET`    | `/v1/phr/allergies`                    | Bearer        | Global        | List allergy intolerances                                                   |
| `GET`    | `/v1/phr/allergies/:id`                | Bearer        | Global        | Retrieve single allergy record                                              |
| `PATCH`  | `/v1/phr/allergies/:id`                | Bearer        | Global        | Update allergy clinical status (active, resolved)                           |
| `POST`   | `/v1/phr/documents`                    | Bearer        | Global        | Upload clinical report (PDF/JPEG/PNG) to Cloudflare R2                      |
| `GET`    | `/v1/phr/documents`                    | Bearer        | Global        | List document references                                                    |
| `GET`    | `/v1/phr/documents/:id`                | Bearer        | Global        | Get single document metadata                                                |
| `PATCH`  | `/v1/phr/documents/:id`                | Bearer        | Global        | Update description or supersede document reference                          |
| `POST`   | `/v1/consents`                         | Bearer        | Global        | Grant clinical data access consent to practitioner or organization          |
| `GET`    | `/v1/consents/me`                      | Bearer        | Global        | List all consents granted by the authenticated patient                      |
| `POST`   | `/v1/consents/:id/withdraw`            | Bearer        | Global        | Withdraw active consent & purge associated vector embeddings                |
| `GET`    | `/v1/consents/received`                | Bearer        | Global        | List consents where caller or facility is the authorized grantee            |
| `GET`    | `/v1/access-log/me`                    | Bearer        | Global        | View patient access audit log (forensic event trail)                        |
| `GET`    | `/v1/consents/access-log/me`           | Bearer        | Global        | View patient access audit log (alias route)                                 |
| `GET`    | `/v1/fhir/health`                      | None          | Global        | FHIR system & external HAPI FHIR server health probe (`https://fhir.healthdastaan.com`) |
| `GET`    | `/v1/fhir/patients/:id/$everything`    | Bearer        | Global        | Export full patient longitudinal history as FHIR R4 Bundle (`application/fhir+json`) |
| `GET`    | `/v1/fhir/:resourceType/:id`           | Bearer        | Global        | Retrieve single FHIR R4 resource (Patient, Observation, Encounter, etc.)   |
| `POST`   | `/v1/fhir/patients/:id/sync`           | Bearer        | Global        | Synchronize patient FHIR resources to central HAPI FHIR server              |
| Method | Endpoint | Auth | Rate Limit | Description |
|---|---|---|---|---|
| `POST` | `/v1/auth/register/patient` | None | Global | Register patient account & dispatch OTP |
| `POST` | `/v1/auth/register/practitioner` | None | Global | Register practitioner account & dispatch OTP |
| `POST` | `/v1/auth/verify-otp` | None | Global | Verify 6-digit OTP to activate account or approve password reset |
| `POST` | `/v1/auth/login` | None | **5 req/min** | Authenticate with email/phone & password (anti-enumeration protected) |
| `GET`  | `/v1/auth/me` | Bearer | Global | Retrieve profile of authenticated user (returns `roles: string[]`) |
| `POST` | `/v1/auth/forgot-password` | None | Global | Request password reset 6-digit OTP code |
| `POST` | `/v1/auth/reset-password` | None | Global | Reset password using verified OTP code |
| `POST` | `/v1/auth/refresh` | None | Global | Rotate refresh token for a new token pair |
| `POST` | `/v1/auth/logout` | Bearer | Global | Revoke refresh token and terminate session |
| `POST` | `/v1/organizations/register` | None | Global | Register healthcare facility (Hospital/Clinic/Lab) & admin |
| `GET`  | `/v1/organizations/me/api-clients` | Bearer | Global | List provisioned API clients for organization |
| `POST` | `/v1/organizations/me/api-clients` | Bearer | Global | Provision new OAuth2 API client credentials |
| `DELETE`| `/v1/organizations/me/api-clients/:id` | Bearer | Global | Revoke OAuth2 API client credentials |
| `POST` | `/v1/auth/client-credentials` | Client Secret | Global | Exchange API client credentials for machine-to-machine JWT |
| `GET`  | `/v1/admin/organizations` | Admin Bearer | Global | Paginated list of healthcare organizations with filters |
| `GET`  | `/v1/admin/organizations/:id` | Admin Bearer | Global | Complete organization dossier & provisioned API clients |
| `PATCH`| `/v1/admin/organizations/:id/status` | Admin Bearer | Global | Update status (`verified`, `suspended`, `rejected`) with cascade revocation |
| `GET`  | `/v1/admin/users` | Admin Bearer | Global | List registered users with status & search filters |
| `GET`  | `/v1/admin/users/:id` | Admin Bearer | Global | Retrieve full user profile & block audit history |
| `PATCH`| `/v1/admin/users/:id/status` | Admin Bearer | Global | Block, suspend, or re-activate user account |
| `POST` | `/v1/admin/users/:id/revoke-tokens` | Admin Bearer | Global | Batch revoke all active refresh tokens for user |
| `GET`  | `/v1/admin/admins` | Super Admin | Global | List system administrators |
| `POST` | `/v1/admin/admins` | Super Admin | Global | Create privileged admin account (with phone/password regex) |
| `PATCH`| `/v1/admin/admins/:id` | Super Admin | Global | Update administrator roles, privileges, or department |
| `DELETE`| `/v1/admin/admins/:id` | Super Admin | Global | Delete admin account (with self & last super admin protection) |
| `GET`  | `/v1/admin/feature-flags` | Admin Bearer | Global | List system feature flags & maintenance states |
| `PATCH`| `/v1/admin/feature-flags/:key` | Admin Bearer | Global | Enable or disable system feature flag / API |
| `GET`  | `/v1/admin/audit-logs` | Admin Bearer | Global | Filter immutable regulatory audit trail |
| `GET`  | `/v1/health` | None | Global | System probe checking database and AI microservice |
| `GET`  | `/v1/phr/me` | Bearer | Global | Retrieve authenticated patient's profile & identifiers |
| `PATCH`| `/v1/phr/me` | Bearer | Global | Update patient demographics (gender, bloodType, etc.) |
| `POST` | `/v1/phr/me/identifiers` | Bearer | Global | Register national identity credential (CNIC HMAC hashing) |
| `GET`  | `/v1/phr/me/identifiers` | Bearer | Global | List registered patient identifiers |
| `POST` | `/v1/phr/encounters` | Bearer | Global | Record new clinical encounter / visit |
| `GET`  | `/v1/phr/encounters` | Bearer | Global | List clinical encounters (paginated & filtered) |
| `GET`  | `/v1/phr/encounters/:id` | Bearer | Global | Get single encounter details with nested clinical records |
| `PATCH`| `/v1/phr/encounters/:id` | Bearer | Global | Update encounter status or closing period |
| `POST` | `/v1/phr/observations` | Bearer | Global | Log vitals or laboratory observation |
| `GET`  | `/v1/phr/observations` | Bearer | Global | List observations (filtered by category, code, date) |
| `GET`  | `/v1/phr/observations/:id` | Bearer | Global | Retrieve single observation by UUID |
| `PATCH`| `/v1/phr/observations/:id` | Bearer | Global | Update observation or soft delete (`isActive: false`) |
| `POST` | `/v1/phr/conditions` | Bearer | Global | Record health condition / diagnosis |
| `GET`  | `/v1/phr/conditions` | Bearer | Global | List conditions (filter by clinical/verification status) |
| `GET`  | `/v1/phr/conditions/:id` | Bearer | Global | Retrieve single condition record |
| `PATCH`| `/v1/phr/conditions/:id` | Bearer | Global | Update condition clinical status or abatement date |
| `POST` | `/v1/phr/medication-requests` | Bearer | Global | Log prescribed medication order |
| `GET`  | `/v1/phr/medication-requests` | Bearer | Global | List prescribed medications |
| `GET`  | `/v1/phr/medication-requests/:id` | Bearer | Global | Retrieve single prescription record |
| `PATCH`| `/v1/phr/medication-requests/:id` | Bearer | Global | Update prescription status (active, completed, stopped) |
| `POST` | `/v1/phr/medication-statements`| Bearer | Global | Log patient-reported over-the-counter or herbal drug |
| `GET`  | `/v1/phr/medication-statements` | Bearer | Global | List patient-reported medications |
| `GET`  | `/v1/phr/medication-statements/:id`| Bearer | Global | Retrieve single medication statement |
| `PATCH`| `/v1/phr/medication-statements/:id`| Bearer | Global | Update medication statement |
| `POST` | `/v1/phr/allergies` | Bearer | Global | Record allergy intolerance |
| `GET`  | `/v1/phr/allergies` | Bearer | Global | List allergy intolerances |
| `GET`  | `/v1/phr/allergies/:id` | Bearer | Global | Retrieve single allergy record |
| `PATCH`| `/v1/phr/allergies/:id` | Bearer | Global | Update allergy clinical status (active, resolved) |
| `POST` | `/v1/phr/documents` | Bearer | Global | Upload clinical report (PDF/JPEG/PNG) to Cloudflare R2 |
| `GET`  | `/v1/phr/documents` | Bearer | Global | List document references |
| `GET`  | `/v1/phr/documents/:id` | Bearer | Global | Get single document metadata |
| `PATCH`| `/v1/phr/documents/:id` | Bearer | Global | Update description or supersede document reference |
| `POST` | `/v1/consents` | Bearer | Global | Grant clinical data access consent to practitioner or organization |
| `GET`  | `/v1/consents/me` | Bearer | Global | List all consents granted by the authenticated patient |
| `POST` | `/v1/consents/:id/withdraw` | Bearer | Global | Withdraw active consent & purge associated vector embeddings |
| `GET`  | `/v1/consents/received` | Bearer | Global | List consents where caller or facility is the authorized grantee |
| `GET`  | `/v1/access-log/me` | Bearer | Global | View patient access audit log (forensic event trail) |
| `GET`  | `/v1/consents/access-log/me` | Bearer | Global | View patient access audit log (alias route) |
| `GET`  | `/v1/identity/review-tasks` | Admin Bearer | Global | List open/resolved identity review tasks |
| `GET`  | `/v1/identity/review-tasks/:id` | Admin Bearer | Global | Get single identity review task detail with candidate profiles |
| `POST` | `/v1/identity/review-tasks/:id/resolve` | Admin Bearer | Global | Resolve task (confirm same / different / dismiss, triggers merge if confirmed same) |
| `POST` | `/v1/identity/detect-duplicates` | Super Admin | Global | Run deterministic duplicate detection engine (score 0-100) |
| `POST` | `/v1/identity/merge` | Super Admin | Global | Safely merge two patient records with append-only history and comprehensive snapshot |
| `GET`  | `/v1/identity/patients/:id/merge-history` | Admin Bearer | Global | Retrieve complete merge history of a patient |
| `POST` | `/v1/identity/merge/:historyId/undo` | Super Admin | Global | Fully undo merge with complete transactional reversal of clinical records, identifiers, account, and superseded consents |
| `POST` | `/v1/identity/move-record` | Admin Bearer | Global | Reassign mislinked clinical record to correct patient with encounter child cascade |


---

## 11. M3 Admin Web Frontend Implementation & Verification

> **Frontend Module**: Master Patient Index & Identity Management (`/identity`) in `healthdastaanadmin`
> **Status**: Production-Ready, 100% Passing Unit Tests (55/55 across 13 suites), 0 TypeScript Errors, 0 Linter Warnings, Standalone Next.js 16.4.3 Optimized Build.

### 11.1 Architecture & Component Hierarchy

The HealthDastaan Admin Portal implements the frontend user interfaces and administrative workflows for M3 Identity Matching & Merging, connecting directly to the backend `/v1/identity` endpoints via the authenticated reverse proxy (`/api/proxy/identity/*`):

1. **Review Tasks Queue (`components/identity/ReviewTasksQueue.tsx`)**:
   - Server-side paginated table consuming `GET /identity/review-tasks`
   - Real-time filters: `status` (`open`, `resolved_merge`, `resolved_different`, `dismissed`), `patientId` search
   - Color-coded match confidence badges: High Match (≥ 80, Emerald), Medium Match (50–79, Amber), Low Match (< 50, Slate)
   - Plain-language scoring notice: Demographic & identifier signal strength (0-100), not mathematical probability
   - Matching signal tags (`Same CNIC`, `Same Phone`, `Same Passport`, `Demographics`)
   - Quick action to run duplicate detection scan

2. **Side-by-Side Comparison & Resolution Modal (`components/identity/ComparisonModal.tsx`)**:
   - Consumes `GET /identity/review-tasks/:id`
   - Dual-column comparison: Demographics, masked national identifiers (`42101-*******-1`, `+92-300-***-1234`), match signals
   - Three resolution actions via `POST /identity/review-tasks/:id/resolve`:
     - `confirmed_same`: Prompts surviving patient selection (`Source` vs `Target`), collects mandatory operational reason, triggers atomic merge
     - `confirmed_different`: Dismisses false positive with required administrative justification
     - `dismissed`: Closes task without merge or classification

3. **Patient Merge Tool (`components/identity/MergePatientsModal.tsx`)**:
   - Consumes `POST /identity/merge`
   - Source and surviving target patient selection with 1-click candidate swap button
   - Data safety impact warning detailing clinical re-linking across 10 resource types and account migration
   - Required operational justification note and explicit confirmation dialog

4. **Reversible Merge Undo Tool (`components/identity/MergeHistoryModal.tsx`)**:
   - Consumes `GET /identity/patients/:id/merge-history` and `POST /identity/merge/:historyId/undo`
   - Read-only historical timeline of merge, undo, and move operations
   - Privileged "Undo Merge" trigger restricted strictly to `super_admin` users

5. **Mislinked Clinical Record Movement Tool (`components/identity/MoveRecordModal.tsx`)**:
   - Consumes `POST /identity/move-record`
   - Reassigns incorrectly linked clinical records across 10 clinical resource types: `Encounter`, `Observation`, `Condition`, `MedicationRequest`, `MedicationStatement`, `AllergyIntolerance`, `DocumentReference`, `CarePlan`, `Immunization`, `Procedure`
   - Encounter Cascade Warning: Alerts administrator that moving an Encounter cascades child records
   - Mandatory operational justification note and confirmation

6. **Algorithmic Duplicate Detection Trigger (`components/identity/DetectDuplicatesModal.tsx`)**:
   - Consumes `POST /identity/detect-duplicates`
   - Triggers global database scan or targeted single-patient scan

### 11.2 Role-Based Access Control (RBAC) Gating

- **Route Clearance**: `/identity` accessible by `super_admin`, `verification_admin`, `support_admin`, and `compliance_admin`.
- **Privilege Separation**: Mutating merge, undo, and duplicate detection actions require privileged authorization (`super_admin`), enforced by backend Zero-Client-Trust guards.
- **Sidebar Navigation**: `Identity & Merges` item registered with `Fingerprint` icon and real-time open task counter badge.

### 11.3 Verification Matrix

| Verification Aspect | Tool / Suite | Result | Status |
| :--- | :--- | :--- | :--- |
| **Unit Tests (Identity Service)** | `services/__tests__/identityService.test.ts` | 8 / 8 passed | PASS |
| **Unit Tests (Identity UI)** | `components/__tests__/IdentityModule.test.tsx` | 7 / 7 passed | PASS |
| **Unit Tests (Sidebar Navigation)** | `components/__tests__/Sidebar.test.tsx` | 2 / 2 passed | PASS |
| **Full Unit Test Suite** | Vitest (`npm run test`) | 55 / 55 passed (13 suites) | PASS |
| **Type Checking** | TypeScript (`npm run typecheck`) | 0 errors | PASS |
| **Code Linting** | ESLint (`npm run lint`) | 0 errors, 0 warnings | PASS |
| **Code Formatting** | Prettier (`npm run format:check`) | 100% compliant | PASS |
| **E2E Smoke Suite** | Playwright (`npx playwright test`) | 3 passed, 2 skipped, 0 failed | PASS |
| **Production Build** | Next.js (`npm run build`) | Exit code 0, standalone output | PASS |


### 11.4 End-to-End Browser Workflow Verification & Contract Hardening

Following comprehensive integration audit, the frontend identity contracts were aligned with the backend NestJS DTO specifications and verified via live Playwright browser automation:

1. **DTO Contract & Resolution Direction Hardening**:
   - `ResolveReviewTaskDto`: Aligned request body from `resolutionNotes` to `reason` (string, max 500 chars), preventing HTTP 400 `forbidNonWhitelisted` validation rejections.
   - **Merge Direction Handling**:
     - *Standard Direction* (Primary Patient Survives): `resolveReviewTask` triggers backend `mergePatientsInternal`, reassigning all candidate records into primary and marking the review task `confirmed_same` atomically.
     - *Reversed Direction* (Candidate Patient Survives): `handleResolveTask` executes `mergePatients` with `reviewTaskId`, enabling surviving candidate selection while atomically resolving the task within the merge transaction.
   - **Data Normalization Layer**: `identityService.ts` normalizes backend fields (`patientId`, `candidatePatientId`, `patient`, `candidatePatient`) and parses deterministic match reasons into structured signal indicators (`cnicMatch`, `phoneMatch`, `passportMatch`, `demographicMatch`, `cnicConflict`).

2. **Playwright E2E Integration Suite Results**:
   - `e2e/identity.spec.ts`: 6 / 6 workflows passed (Queue inspection, Comparison modal resolution, Direct merge tool, Mislinked clinical record movement with encounter cascade, Identity history lookup & undo, Duplicate detection trigger).
   - `e2e/smoke.spec.ts`: 5 / 5 smoke tests passed (Health probe, Login branding, Protected route gating, Authenticated dashboard, Module navigation).
   - **Total E2E Tests**: 11 passed, 0 failed, 0 skipped (~40.3s runtime).


### 11.5 Security Hardening, Next.js Upgrade & Verification Taxonomy

In response to production readiness and security audit requirements, the following updates were executed and verified:

1. **Next.js Runtime Security Update**:
   - Upgraded core frontend dependencies from Next.js `16.4.3` to `16.4.6` (and `eslint-config-next` to `16.4.6`), successfully resolving the Next.js security advisory and eliminating the build-time `SecurityFatalError` interruption while preserving Turbopack, React 19, and Tailwind CSS v4 configurations.

2. **Testing Taxonomy & Environment Isolation**:
   - **Hermetic Browser E2E Suite (`healthdastaanadmin/e2e/`)**: 11 / 11 tests passed in ~37.8s across 2 test suites (`identity.spec.ts`, `smoke.spec.ts`). Validates all 6 user-facing administrative identity workflows, client-side routing, modals, and input formatting using hermetic route interception (`page.route`).
   - **Live Database Backend E2E Suite (`healthdastaanbackend/test/identity.e2e-spec.ts`)**: 38 / 38 tests passed in 132s using Jest, Supertest, and isolated Neon PostgreSQL with synthetic patient records (Alpha/Beta). Validates real RLS, advisory locks, PostgreSQL trigger-enforced audit immutability, consent transfer/restoration across merge and undo, and dual-active account conflict detection.
   - **Backend Service Spec Suite (`healthdastaanbackend/src/modules/identity/identity.service.spec.ts`)**: 38 / 38 unit and service integration tests passed in 28s.

3. **Credential Governance & Zero-Trust Hardening**:
   - Removed all hardcoded administrative test passwords from source code, unit tests, and documentation across both repositories. Replaced with dynamic environment variable injection (`TEST_ADMIN_EMAIL`, `TEST_ADMIN_PASSWORD`).
   - Documented the credential rotation requirement for staging/development authentication accounts previously referenced in version control.

---

## 12. Admin Module Security, RBAC & Lifecycle Hardening (November 19, 2026)

### 12.1 Security & RBAC Scoping Updates
Following comprehensive security audit of administrative workflows, the following backend enhancements were implemented and verified:

1. **Practitioner Verification Authorization (`ADMIN-AUD-001`)**:
   - Expanded `@Roles('super_admin', 'support_admin', 'verification_admin')` on `AdminController.listUsers`, `getUserById`, and `updateUserStatus`.
   - Enforced least-privilege scoping in `AdminService`: When an authenticated caller possesses exclusively the `verification_admin` role, queries and mutations are strictly restricted to `role=practitioner` records. Unscoped queries or attempts to view/mutate patient or admin accounts trigger immediate `403 Forbidden` exceptions.

2. **Authoritative Admin Deactivation & Immediate Token Revocation (`ADMIN-AUD-002`)**:
   - Added `status?: 'active' | 'deactivated' | 'suspended'` to `UpdateAdminDto`.
   - In `AdminService.updateAdmin`: Deactivating an administrator updates the authoritative `User.status` to `suspended`, records the blocking administrator and timestamp, and immediately revokes all active refresh tokens in the database, preventing subsequent authentication.
   - Enforced safety guards: Administrators cannot deactivate their own accounts (`400 Bad Request`), and the system prevents deactivating the last active `super_admin`.

### 12.2 Verification & Test Results
- **Unit & Integration Suite**: `src/modules/admin/admin.service.spec.ts` passed 14/14 tests in 18.6s (Exit code: 0).
- **Backend Build**: `nest build` completed successfully with zero compilation errors (Exit code: 0).


---

## 13. Patient Identity Resilient Fallback & Acceptance Verification (November 19, 2026)

### 13.1 Patient Resource ID Resilient Lookup (`identity.repository.ts`)
To prevent identity correction and merge rejections when administrative callers provide a patient's core user UUID rather than their clinical patient entity UUID:
1. `findPatientById(id)` now evaluates `prisma.patient.findUnique({ where: { id } })`.
2. If null, it executes a fallback query `prisma.patient.findUnique({ where: { userId: id } })`.
3. Ensures complete interoperability between user directory records and clinical identity records while strictly preserving patient entity boundary constraints and relational integrity.

### 13.2 RBAC Scoping & Admin Audit Integrity
- Verified all 5 administrative roles (`super_admin`, `verification_admin`, `support_admin`, `compliance_admin`, `api_control_admin`).
- Verified that `verification_admin` queries are filtered strictly to `role=practitioner` records at the repository/service layer.
- Verified that `audit_log` records are written directly to PostgreSQL via `audit.service.ts` with no client-side mock logging.

### 13.3 Test Suite & Build Verification
- `npm test -- src/modules/identity`: 38 / 38 unit & service tests passed (Exit code: 0).
- `npm test -- src/modules/admin`: 14 / 14 unit & service tests passed (Exit code: 0).
- `npm run build`: `nest build` completed with zero errors (Exit code: 0).


---

## 14. Final Acceptance Verification & Targeted Engineering Corrections (November 21, 2026)

### 14.1 Unsafe User ID Fallback Removal (`identity.repository.ts`)
To enforce strict FHIR entity boundaries and prevent ambiguous or unauthorized patient identity resolutions:
1. Removed the fallback query `prisma.patient.findUnique({ where: { userId: id } })` from `findPatientById(id)`.
2. All clinical operations (`merge`, `undoMerge`, `moveRecord`, `getPatientRecords`) strictly require and validate the FHIR-level `Patient.id` UUID (`prisma.patient.findUnique({ where: { id } })`).
3. If a patient lookup fails or if an invalid entity UUID is supplied, the service immediately throws a `NotFoundException` or `BadRequestException`, preventing cross-boundary account mutation.

### 14.2 Clinical Record Selection Endpoint (`identity.controller.ts`, `identity.service.ts`, `identity.repository.ts`)
To eliminate administrative manual entry guesswork and prevent data entry mistakes during record reassignment:
1. Implemented `GET /v1/identity/patients/:id/records?resourceType=...` in `IdentityController`.
2. Guarded with `@Roles('super_admin', 'verification_admin')`.
3. `IdentityService.getPatientRecords(patientId, resourceType)` validates patient existence and confirms non-merged status.
4. `IdentityRepository.getMovableRecordsByPatientId(patientId, resourceType)` queries the underlying clinical tables across all 11 supported resource types, projecting minimal non-sensitive summaries (`id`, `resourceType`, `display`, `date`, `status`), strictly avoiding unnecessary PHI exposure while providing authoritative ownership verification.

### 14.3 Clinical Resource Types Reconciliation & Restoration
1. Restored `CarePlan` (`care_plan`) to the `MovableClinicalResourceType` enum and mapped it to Prisma's `carePlan` model (`src/modules/identity/dto/move-record.dto.ts` and `identity.repository.ts`).
2. Retained `appointment` for backward compatibility, bringing the complete roster of supported movable clinical resource types to 11:
   - `encounter`, `observation`, `condition`, `medication_request`, `medication_statement`, `allergy_intolerance`, `document_reference`, `appointment`, `care_plan`, `immunization`, `procedure`.

### 14.4 Authoritative API Contracts
Reconciled and verified all backend controller endpoints against documentation and frontend clients:
- **Session Revocation**: `POST /v1/admin/users/:id/revoke-tokens` (invalidates all active refresh tokens in database).
- **Organization Status Mutation**: `PATCH /v1/admin/organizations/:id/status` (updates status with audit log).
- **Practitioner Verification Status Mutation**: `PATCH /v1/admin/users/:id/status` (supports approved/rejected transitions with audit log).
- **Dashboard Metrics**: Aggregated on frontend via `Promise.all` across authoritative domain endpoints (`/users`, `/feature-flags`, `/audit-logs`, `/organizations`).
- **Merge Undo**: `POST /v1/identity/merge/:historyId/undo` (reverses patient merge, restores soft-deprecated patient, and relinks transferred clinical records).

### 14.5 Session Security Lifecycle & Live PostgreSQL Acceptance Testing
1. **Admin Session Security Suite (`test/admin.e2e-spec.ts`)**:
   - 18 / 18 tests passed (59.1s runtime, Exit code: 0).
   - Validated complete deactivation flow:
     - Admin token rejection upon user suspension (`401 Unauthorized`).
     - Refresh token rejection upon session revocation (`401 Unauthorized`).
     - Subsequent login attempt rejection (`403 Forbidden`).
     - Refresh tokens completely purged from database.
     - Self-deactivation prevention guard (`400 Bad Request`).
     - Last active `super_admin` protection guard (`400 Bad Request`).
2. **Identity & MPI Live E2E Suite (`test/identity.e2e-spec.ts`)**:
   - 38 / 38 tests passed against live PostgreSQL test database (128.9s runtime, Exit code: 0).
   - Validated RBAC authorization guards (401/403), duplicate detection, review task resolution, transactional patient merge, soft-deprecation, merge reversal/undo, single clinical record reassignment, encounter cascading, dual active user account conflict (409), DTO validations, concurrency locks, PostgreSQL trigger audit immutability, and consent lifecycle.
3. **Backend Unit & Service Suites (`npm test -- src/`)**:
   - 24 test suites, 203 passed, 0 failed (78.6s runtime, Exit code: 0).
4. **Production Build**:
   - `nest build` completed successfully with 0 errors (Exit code: 0).
