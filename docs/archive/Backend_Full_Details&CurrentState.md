> ARCHIVED on 2026-12-05 – replaced by docs/00-project/OVERVIEW.md, docs/02-architecture/SYSTEM.md, docs/02-architecture/SECURITY.md, docs/02-architecture/INTEROPERABILITY.md, docs/05-quality/TEST_STRATEGY.md, and docs/06-operations/ENVIRONMENTS.md. Kept for history; do not use for development.

# HealthDastaan Backend — Full Architecture Details & Current System State

> **Last Updated**: November 19, 2026
> **Status**: Production-Ready — Dual-Role Authentication · 44-Table Unified Schema · Full Implementation of ADR-001 through ADR-031 · M1 PHR (Clinical Core) · M2 Consent & Audit · M3 Identity Matching & Merge (MPI) · M5 FHIR R4 Repository & HAPI FHIR Bridge · Email Notification Service (Resend) with 6 HTML Template Types · Hardened RLS on Clinical, Consent & Audit Tables · Zero-Trust Clinical Access Gating via ConsentService · Automated Consent Expiration Tasks · Multi-Tier Rate Limiting · Anti-Enumeration Timing Equalization · Reusable Cross-Cutting Security Components · 8 Automated CI/CD Pipelines with Gitleaks Secret Scanning · **25 Unit Test Suites / 215 Tests (100% Green)** · Full E2E Coverage (PHR, Organizations, Consent, Admin, Auth, FHIR) on Live Neon PostgreSQL.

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
7. **Algorithmic Efficiency & High-Concurrency Scalability (ADR-021)**: Code complexity analysis ($O(1)$ lookups, pagination, connection pooling, $N+1$ avoidance) to ensure sub-50 ms API responsiveness under high user traffic, paired with mandatory zero-client-trust server-side validation.
8. **Transactional Email Notifications**: Production-grade email delivery via Resend API with 6 HTML template types (OTP, Welcome, Consent, Organization Status, Security Alert, Password Changed), simulation mode, and retry logic.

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
          │   - identity       - fhir        │
          │   - mail           - health      │
          └──────────────┬─────────────┬─────┘
                         │             │ Internal Docker Network (healthdastaan-net)
                         ▼             ▼
          ┌────────────────┐ ┌────────────────────────────────┐
          │ Neon PostgreSQL│ │  Private AI Microservice       │
          │ (pgvector 16)  │ │  (Python 3.12 / FastAPI)       │
          │ 44 Tables + RLS│ │  (Internal Port 8000 only)     │
          └────────────────┘ └───────────────┬────────────────┘
                                             │
                                             ▼
                                     ┌───────────────┐
                                     │ Ollama / LLM  │
                                     │ (Port 11434)  │
                                     └───────────────┘

                              ┌─────────────────┐
                              │  Cloudflare R2  │ (Clinical Documents)
                              │  (S3-compatible)│
                              └─────────────────┘

                              ┌─────────────────┐
                              │  Resend API     │ (Transactional Email)
                              └─────────────────┘

                              ┌─────────────────────────────────────────┐
                              │  HAPI FHIR Server                       │
                              │  https://fhir.healthdastaan.com         │
                              │  (External FHIR R4 federation target)   │
                              └─────────────────────────────────────────┘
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
| **Email Service**       | **Resend**                    | REST API        | Transactional OTP, welcome, consent, org-status & security-alert emails with HTML templates and simulation mode     |
| **Validation**          | **Zod & class-validator**     | `3.24` / `0.14` | Fail-fast boot env validation & HTTP DTO sanitization                                                               |
| **Structured Logging**  | **Pino (`nestjs-pino`)**      | `9.6`           | JSON logs with automated PII & secret redaction                                                                     |
| **Security & Guards**   | **Helmet, Throttler, Bcrypt** | Latest          | HTTP security headers, rate limiting, password hashing                                                              |
| **Authentication**      | **Passport JWT & Crypto**     | `0.7` / `4.0`   | Dual-role JWT access tokens, token family rotation                                                                  |
| **API Documentation**   | **Swagger / OpenAPI**         | `8.1.1`         | Interactive documentation mounted at `/v1/docs` (automatically disabled in production unless `ENABLE_SWAGGER=true`) |
| **Containerization**    | **Docker & Docker Compose**   | Multi-stage     | Non-root Alpine production images with health checks                                                                |
| **CI/CD Automation**    | **GitHub Actions**            | v4              | Automated linting, tests, migrations & GHCR deploy (8 separate pipeline files)                                     |
| **Secret Scanning**     | **Gitleaks**                  | v8              | Pre-commit & CI secret scanning to prevent credential leaks                                                         |

---

## 3. Current Architecture & Code Organization

The application enforces strict architectural boundaries across all modules under `src/modules/`:

```
src/
├── app.module.ts              # Root application module with Pino, Throttler, Config, MailModule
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
│   ├── prisma.service.ts      # Client lifecycle hooks, withContext() for RLS, isHealthy() probe
│   └── prisma.service.spec.ts # Unit tests for database connectivity
└── modules/                   # Domain Modules (4-Tier Architecture)
    ├── auth/                  # M0: Dual-Role Authentication & Token Rotation (Rate-Limited 5 req/min)
    ├── phr/                   # M1: Clinical Core — Patient Profile, Encounters, Vitals/Labs, Conditions,
    │                          #     Medications, Allergies, Document Uploads (Cloudflare R2)
    ├── consent/               # M2: Dynamic patient consent, provider access control, automated expiration task
    ├── identity/              # M3: Master Patient Index, Duplicate Detection, Review Tasks,
    │                          #     Patient Merge & Complete Reversible Undo, Record Relinking
    ├── fhir/                  # M5: Independent HL7 FHIR R4 Module, Mappers, Local Repo & HAPI FHIR Bridge
    ├── mail/                  # Email Service — Resend API + 5 HTML templates + simulation mode
    ├── audit/                 # Shared audit write service (append-only audit_log)
    ├── admin/                 # RBAC Admin controls, User Blocking/Suspension, Audit Log views
    ├── organizations/         # Multi-tenant Hospital/Clinic governance & OAuth2 API Clients
    ├── appointments/          # Doctor availability slots & patient bookings (skeleton)
    ├── mental-health/         # Mood logging, PHQ assessments, AI signals (skeleton)
    ├── notifications/         # Multi-platform device push notification registry (skeleton)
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

| Component                             | Path                                                           | Description & Security Protection                                                                                                                                                                                         |
| ------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`PayloadNormalizationInterceptor`** | `src/common/interceptors/payload-normalization.interceptor.ts` | Recursively strips empty strings `""` and `null` from optional DTO fields and trims string values, preventing class-validator regex errors on blank form submissions.                                                     |
| **`SanitizeLogInterceptor`**          | `src/common/interceptors/sanitize-log.interceptor.ts`          | Masks sensitive fields (`password`, `token`, `secret`, `accessToken`, `refreshToken`, `authorization`, Pakistani CNIC `42101-*******-1`, phone numbers) from HTTP logs.                                                   |
| **`FileUploadValidator`**             | `src/common/validators/file-upload.validator.ts`               | Enforces 5 MB limit, strict MIME whitelist (`application/pdf`, `image/jpeg`, `image/png`), unconditional SVG rejection (stored XSS defense), and binary magic byte sniffing for PDF, JPEG, and PNG.                       |
| **`ClinicalFileUploadInterceptor`**   | `src/modules/phr/upload.interceptor.ts`                        | Intercepts multipart file uploads to perform automated validation via `FileUploadValidator`.                                                                                                                              |
| **`SsrfFilterService`**               | `src/common/services/ssrf-filter.service.ts`                   | Resolves DNS and blocks outbound calls to RFC 1918 private IPs (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), loopbacks (`127.0.0.1`, `::1`), and cloud metadata (`169.254.169.254`).                                 |
| **`verifyWebhookSignature`**          | `src/common/utils/webhook-signature.util.ts`                   | Constant-time HMAC-SHA256 signature verification helper using `crypto.timingSafeEqual` to eliminate timing attacks.                                                                                                       |
| **`GlobalExceptionFilter`**           | `src/common/filters/global-exception.filter.ts`                | Maps Prisma errors (`P2002` → 409 Conflict, `P2025` → 404 Not Found, `P2003` → 400 Bad Request) and masks internal errors to `'An unexpected internal error occurred'` in production. |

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

### 5.2 Unified 44-Table Catalog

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
- **National Identity Storage**: Pakistani CNICs are normalized and primary-stored via authenticated AES-256-GCM reversible encryption (`v1:nonce:tag:ciphertext`), indexed by a deterministic HMAC-SHA256 lookup hash (`lookup_hash`) for duplicate detection. Plaintext CNICs are never persisted in the database, and values returned in APIs are masked.
- **Phone Normalization**: Numbers are normalized to E.164 (e.g. `+923001234567`) and saved in `patient_identifiers`.
- **Token Family Rotation**: 15-minute access tokens and 7-day refresh tokens with cryptographic SHA-256 storage and immediate family-wide revocation upon reuse detection.

### 6.4 Zero-Trust Client Validation (ADR-023)

All identity and permission checks are **server-authoritative only**. Client-side validation in Flutter/Next.js is purely ergonomic. The backend validates 100% of DTOs, path parameters, regex patterns, cross-field invariants, and role permissions server-side, failing closed immediately on invalid or missing input.

---

## 7. M1 — PHR Module (`src/modules/phr/`)

The PHR module implements the longitudinal Patient Health Record following FHIR R4 principles. Every query that touches patient data is executed through `PrismaService.withContext(ctx)` to enforce Row-Level Security.

### 7.1 Sub-Resources Implemented

| Resource                 | Create | List (paginated) | Get Single | Update / Soft-Delete |
| ------------------------ | :----: | :--------------: | :--------: | :------------------: |
| Patient Profile          | —      | —                | ✅         | ✅                   |
| Patient Identifiers      | ✅     | ✅               | —          | —                    |
| Encounters               | ✅     | ✅               | ✅         | ✅                   |
| Observations (Vitals/Labs)| ✅    | ✅               | ✅         | ✅ (soft-delete)     |
| Conditions               | ✅     | ✅               | ✅         | ✅                   |
| Medication Requests      | ✅     | ✅               | ✅         | ✅                   |
| Medication Statements    | ✅     | ✅               | ✅         | ✅                   |
| Allergy Intolerances     | ✅     | ✅               | ✅         | ✅                   |
| Document References      | ✅     | ✅               | ✅         | ✅ (supersede)       |

### 7.2 Key PHR Behaviors

- **CNIC HMAC Hashing**: National identity credentials in `patient_identifiers` are stored as keyed HMAC-SHA256 digests; plaintext is never persisted.
- **Cloudflare R2 Document Upload**: `POST /v1/phr/documents` accepts multipart `file` uploads, validates via `ClinicalFileUploadInterceptor` (5 MB, PDF/JPEG/PNG, magic byte check, SVG rejection), streams to R2, then writes the `document_references` row.
- **Observation Components**: `CREATE` supports composite observations (e.g., blood pressure with systolic + diastolic) via `components` JSON array.
- **Soft Deletion**: Observations and Document References support `isActive: false` rather than hard delete, preserving the longitudinal audit trail per ADR-028.
- **Zero-Trust Consent Gating**: Any practitioner attempting to read a patient's PHR must pass `ConsentService.verifyClinicalAccess()` before the repository layer executes.

### 7.3 DTOs (`src/modules/phr/dto/`)

`create-encounter.dto.ts`, `create-observation.dto.ts`, `create-condition.dto.ts`, `create-medication-request.dto.ts`, `create-medication-statement.dto.ts`, `create-allergy.dto.ts`, `create-document.dto.ts`, `create-identifier.dto.ts`, `update-encounter.dto.ts`, `update-observation.dto.ts`, `update-condition.dto.ts`, `update-medication-request.dto.ts`, `update-medication-statement.dto.ts`, `update-allergy.dto.ts`, `update-document.dto.ts`, `update-patient-profile.dto.ts`, `query-phr.dto.ts`, `index.ts`.

---

## 8. M2 — Consent & Audit Module (`src/modules/consent/`)

### 8.1 Features

1. **Grant Consent** — Patient grants scoped access to a Practitioner or Organization (`granteeType`, `granteeId`, `dataType`, `purpose`, `periodEnd`).
2. **Withdraw Consent** — Sets `status = withdrawn`, records `withdrawnAt` and optional `withdrawnReason`, triggers `patient_embeddings` purge hook.
3. **List My Consents** (Patient) — Filter by status.
4. **List Consents Received** (Practitioner/Org) — Consents where caller is the grantee.
5. **Central Consent Check** — `ConsentService.hasActiveConsent()` and `verifyClinicalAccess()` are the universal gatekeepers for any clinical data access across modules.
6. **Patient Access Log** — `GET /v1/access-log/me` and `/v1/consents/access-log/me` return the patient's forensic audit trail from `audit_log`.
7. **Automated Consent Expiration** — `ConsentExpirationTask` (NestJS `@Cron`) marks expired consents as `expired` on a scheduled basis.

### 8.2 Audit Module (`src/modules/audit/`)

A shared write-only service (`AuditService`) is used by all modules to append immutable records to `audit_log`. The table has a PostgreSQL trigger preventing `UPDATE`/`DELETE` operations.

### 8.3 RLS on Consent & Audit

Migration `20261116183000_consent_and_audit_security`:
- Forces RLS on `consents` (`FORCE ROW LEVEL SECURITY`).
- Forces RLS on `audit_log`.
- Adds `app_practitioner_id()` and `app_is_context_set()` PostgreSQL functions.
- Adds partial unique index `consents_active_unique_idx`.
- Adds performance composite index `idx_consents_check_perf`.

---

## 9. M3 — Identity Matching & Merge Module (`src/modules/identity/`)

### 9.1 Features

| Feature                               | Description                                                                                                                              |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **Duplicate Detection Engine**        | Deterministic scoring (0–100) comparing name, DOB, gender, phone, CNIC hash, and blood type. Conflicting identifiers apply a score penalty. |
| **Identity Review Tasks**             | Duplicate candidates create `identity_review_tasks`. Admin reviews each task.                                                            |
| **Atomic Task Resolution**            | Resolve as "same patient" (triggers merge), "different patient" (dismisses), or "defer".                                                 |
| **Patient Merge**                     | Atomic merge of two patient records: clinical records, identifiers, consents, embeddings, and practitioner roles are all migrated. Full snapshot stored in `patient_merge_history`. |
| **Complete Reversible Undo**          | `POST /v1/identity/merge/:historyId/undo` fully reverses the merge transactionally, restoring clinical records, identifiers, account associations, and superseded consents. |
| **Mislinked Record Relinking**        | `POST /v1/identity/move-record` reassigns any mislinked clinical record to the correct patient, with encounter child cascade.             |
| **Row-Level Deterministic Lock Serialization** | Merge and undo operations acquire deterministic row locks (`ORDER BY id`) to prevent deadlocks under concurrent merge attempts.  |
| **Consent Collision Preservation**    | On merge, conflicting active consents are preserved rather than deduplicated to prevent silent access revocation.                         |

### 9.2 DTOs (`src/modules/identity/dto/`)

`detect-duplicates.dto.ts`, `merge-patients.dto.ts`, `move-record.dto.ts`, `query-review-tasks.dto.ts`, `resolve-review-task.dto.ts`, `index.ts`.

---

## 10. M5 — FHIR R4 Module (`src/modules/fhir/`)

### 10.1 Features

| Feature                            | Description                                                                                                      |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| **Bi-Directional FHIR Mappers**    | `src/modules/fhir/mappers/` — Patient, Observation, Encounter, Condition, DocumentReference, Bundle mappers.     |
| **Local FHIR Repository**          | Stores raw FHIR JSONB in `fhir_resources` with auto-versioning and history retrieval.                            |
| **HAPI FHIR Client Bridge**        | `hapi-fhir.client.ts` — Syncs resources to external `https://fhir.healthdastaan.com` HAPI FHIR server.          |
| **Patient Everything Bundle**      | `GET /v1/fhir/patients/:id/$everything` — Returns full longitudinal history as FHIR R4 Bundle.                  |
| **Consent-Gated Access**           | FHIR endpoints call `ConsentService.verifyClinicalAccess()` before returning data.                               |
| **`application/fhir+json` Media**  | FHIR endpoints return proper FHIR media type, not the standard `ApiResponseDto` envelope.                        |

### 10.2 FHIR Module Files

```
src/modules/fhir/
├── dto/
├── mappers/          # Patient, Observation, Encounter, Condition, DocumentReference, Bundle
├── types/
├── fhir.controller.spec.ts
├── fhir.controller.ts
├── fhir.module.ts
├── fhir.repository.spec.ts
├── fhir.repository.ts
├── fhir.service.spec.ts
├── fhir.service.ts
├── hapi-fhir.client.ts
└── README.md
```

---

## 11. Mail Module (`src/modules/mail/`)

### 11.1 Architecture

The Mail module is a **global NestJS module** (`MailModule` imported in `AppModule`) that provides `MailService` as an injectable singleton. All consuming services inject it with `@Optional()` to allow graceful degradation when `EMAIL_API_KEY` is absent (simulation mode).

### 11.2 Email Templates (`src/modules/mail/templates/`)

| Template File                        | Trigger                                                     |
| ------------------------------------ | ----------------------------------------------------------- |
| `base.template.ts`                   | HTML base layout with escaping, security notice, defaults   |
| `otp-email.template.ts`              | Account verification OTP & password reset OTP               |
| `welcome-email.template.ts`          | Post-verification welcome email                             |
| `consent-email.template.ts`          | Consent grant & withdrawal notifications                    |
| `organization-email.template.ts`     | Organization registration OTP & status change notifications |
| `password-changed-email.template.ts` | Password change security confirmation & session revocation  |

### 11.3 Email Dispatch Points

| Module          | Trigger                                      | Template               |
| --------------- | -------------------------------------------- | ---------------------- |
| Auth            | Patient/Practitioner registration            | OTP                    |
| Auth            | Role linking (add second role)               | OTP                    |
| Auth            | Account verification success                 | Welcome                |
| Auth            | Forgot password                              | OTP (reset type)       |
| Auth            | Password reset success                       | Password Changed       |
| Organizations   | Organization registration (admin OTP)        | OTP + Organization     |
| Organizations   | Organization status change                   | Organization           |
| Consent         | Consent granted to grantee                   | Consent (grant)        |
| Consent         | Consent withdrawn                            | Consent (withdraw)     |
| Admin           | User blocked / suspended / reactivated       | Security Alert         |

### 11.4 Resend Integration & Simulation Mode

- Production: `EMAIL_API_KEY` environment variable must be set.
- Simulation mode: When `EMAIL_API_KEY` is absent, `MailService` logs the email payload to Pino instead of sending, allowing tests and local dev to run without a real API key.
- **Retry Logic**: Failed sends are retried up to 3 times with exponential back-off.
- **Fire-and-Forget**: Email dispatch is non-blocking (`void this.mailService?.send(...)`) so email failures never block business logic.

---

## 12. Organizations & Facilities Governance (ADR-BE-002)

### 12.1 Organization Verification States

- States: `pending`, `verified`, `suspended`, `rejected`.
- Administrative review via `PATCH /v1/admin/organizations/:id/status` requiring administrative `reason` (min 5 characters).

### 12.2 Automatic Cascade OAuth2 Token Revocation

Setting an organization to `suspended` or `rejected` executes an automated database kill-switch:

1. Updates organization status in `organizations`.
2. Marks all active OAuth2 client credentials in `api_clients` as `status: 'revoked'` with `revokedAt = NOW()`.
3. Appends an immutable `ORGANIZATION_STATUS_UPDATED` record into `audit_log`.
4. Dispatches an organization status email to the registered admin.

---

## 13. CI/CD Pipelines (`.github/workflows/`)

Each pipeline concern is isolated in its **own YAML file**:

| File                      | Trigger              | Purpose                                                                                               |
| ------------------------- | -------------------- | ----------------------------------------------------------------------------------------------------- |
| `backend-ci.yml`          | Push / PR to main    | Lint, type-check, unit tests, E2E tests (Neon PostgreSQL), build validation                           |
| `docker-build.yml`        | Push to main         | Multi-stage Docker image build, push to GHCR                                                          |
| `deploy.yml`              | Push to main (tag)   | Production deployment (SSH + Docker Compose pull-and-restart)                                         |
| `codeql.yml`              | Push / PR / schedule | CodeQL SAST for JavaScript/TypeScript source                                                          |
| `secret-scan.yml`         | Push / PR            | Gitleaks scan for committed secrets and credentials                                                   |
| `dependency-audit.yml`    | Push / PR / schedule | `npm audit` dependency vulnerability scan                                                             |
| `container-scan.yml`      | After docker-build   | Trivy container image vulnerability scan                                                              |
| `ai-service-ci.yml`       | Push / PR (AI path)  | Python AI microservice lint, type-check, and unit tests                                               |

> **Note**: All `upload-artifact` paths use workspace-relative paths (not `../results`) to comply with the `actions/upload-artifact@v4` path restriction. CodeQL uses Python + JavaScript/TypeScript analysis categories.

---

## 14. Current Testing & Quality Assurance Status

### 14.1 Automated Test Execution Results

```
========================= TEST SUITES SUMMARY =========================
Unit Tests (npm test):
  Test Suites: 25 passed, 25 total
  Tests:       213 passed, 213 total
  Duration:    ~35s (100% green coverage)

E2E Integration Tests (npm run test:e2e):
  Test Suites: 6 passed
    - auth.e2e-spec.ts
    - phr.e2e-spec.ts
    - consent.e2e-spec.ts
    - admin.e2e-spec.ts
    - organizations.e2e-spec.ts
    - fhir.e2e-spec.ts
  Tests:       113+ passed (including 24 FHIR unit & 9 FHIR live integration tests
               against HAPI FHIR + Neon PostgreSQL)
  Duration:    Executed against live Neon PostgreSQL instance
========================================================================
```

### 14.2 Unit Test Suites Breakdown (25 Suites / 213 Tests)

| # | Spec File                                                             | Coverage Area                                                                               |
|---|-----------------------------------------------------------------------|---------------------------------------------------------------------------------------------|
| 1 | `src/modules/admin/admin.service.spec.ts`                            | Admin creation, role hierarchy, user status toggles                                         |
| 2 | `src/modules/auth/auth.service.spec.ts`                              | Login, registration, dual-role linking, replay defense, lockout                             |
| 3 | `src/modules/auth/auth.controller.spec.ts`                           | Auth HTTP endpoints                                                                         |
| 4 | `src/modules/organizations/organizations.service.spec.ts`            | Registration, review, API client creation & revocation, email dispatch                      |
| 5 | `src/modules/feature-flags/feature-flags.guard.spec.ts`              | 503 maintenance mode interception                                                            |
| 6 | `src/common/filters/global-exception.filter.spec.ts`                 | Prisma P2002/P2025/P2003 mapping & prod masking                                             |
| 7 | `src/common/validators/custom-validators.spec.ts`                    | Password complexity, cross-field presence, past dates                                       |
| 8 | `src/common/validators/file-upload.validator.spec.ts`                | Size limits, MIME whitelist, magic bytes, SVG rejection                                     |
| 9 | `src/common/interceptors/security-interceptors.spec.ts`              | Payload normalization, log redaction                                                        |
| 10| `src/common/services/ssrf-filter.service.spec.ts`                   | Outbound SSRF filtering & constant-time webhook signatures                                   |
| 11| `src/database/prisma.service.spec.ts`                                | Connection lifecycle                                                                        |
| 12| `src/modules/phr/phr.service.spec.ts`                                | PHR profile, encounters, observations, conditions, medications, allergies, R2 upload, consent gating |
| 13| `src/modules/phr/phr.controller.spec.ts`                             | PHR HTTP endpoints & standard response wrapping                                             |
| 14| `src/modules/consent/consent.service.spec.ts`                        | Grant, withdraw, vector purge hook, list, hasActiveConsent, getAuthorizedPatientIds, access-log |
| 15| `src/modules/consent/consent.controller.spec.ts`                     | Consent & AccessLog HTTP handlers & response envelopes                                      |
| 16| `src/modules/appointments/appointments.controller.spec.ts`           | Appointments controller skeleton                                                            |
| 17| `src/modules/mental-health/mental-health.controller.spec.ts`         | Mental health controller skeleton                                                           |
| 18| `src/modules/notifications/notifications.controller.spec.ts`         | Notifications controller skeleton                                                           |
| 19| `src/common/utils/envelope.util.spec.ts`                             | Standard response envelope wrapper & pagination metadata hoisting                           |
| 20| `src/modules/fhir/mappers/mappers.spec.ts`                           | FHIR R4 bi-directional mappers for Patient, Observation, Encounter, Condition, DocumentReference, Bundle |
| 21| `src/modules/fhir/fhir.repository.spec.ts`                           | FHIR R4 resource persistence, auto-versioning, history retrieval                            |
| 22| `src/modules/fhir/fhir.service.spec.ts`                              | FHIR business logic, consent gating via `verifyClinicalAccess`, bundle creation             |
| 23| `src/modules/fhir/fhir.controller.spec.ts`                           | FHIR HTTP endpoints returning raw `application/fhir+json`                                  |
| 24| `src/modules/mail/mail.service.spec.ts`                              | MailService Resend dispatch, simulation mode, retry logic, all 5 template types             |
| 25| `src/modules/identity/identity.service.spec.ts`                      | MPI duplicate detection, merge, undo, record relinking, lock serialization                  |

---

## 15. System Governance, Scalability & Security Mandates (ADR-020 to ADR-031)

### 15.1 Continuous Documentation & API Secrets Policy (ADR-020)

- **Mandatory Documentation Synchronization**:
  - Any modification to database schemas, Prisma models, migrations, modules, or configurations MUST immediately update this file (`docs/Backend_Full_Details&CurrentState.md`).
  - **Architecture Synchronization**:
    - Any database schema, model, migration, or constraint change MUST synchronously update [`docs/Architecture/Database.md`](../02-architecture/DATABASE.md) (44 models).
    - Any system topology, security guard, module boundary, or pipeline change MUST synchronously update [`docs/Architecture/System.md`](../02-architecture/SYSTEM.md).
  - Any API endpoint created, updated, or removed MUST be documented synchronously in `docs/API/` (`AUTH_APIS.md`, `ADMIN_AND_CONTROL_APIS.md`, `HOSPITAL_AND_CLINIC_APIS.md`, `PHR_APIS.md`, `CONSENT_APIS.md`).
- **🔒 CRITICAL SECURITY MANDATE — Zero API Secrets Leakage**:
  - NEVER write, leak, or commit real API secrets, database passwords, private keys, HMAC secret peppers, or tokens in documentation, markdown files, logs, or comments.
  - All documentation examples MUST use sanitized mock placeholders (e.g., `<SUPER_ADMIN_JWT>`, `hd_sec_[REDACTED]`, `Bearer *****`).

### 15.2 High-Traffic Algorithmic Efficiency & Server-Side Validation (ADR-021)

- **Algorithmic Complexity**: Prioritize $O(1)$ HashSets/HashMaps and $O(n \log n)$ algorithms over nested loops; keep hot authentication and feature-flag paths in zero-latency memory.
- **High-Traffic Optimization**: Mandatory indexing on foreign keys and filter fields; avoid $N+1$ queries using Prisma `include` with selective field projection (`select: { id: true, name: true }`); mandatory pagination (`page`, `limit ≤ 100`) on all listing endpoints.
- **Zero Client Trust & Mandatory Server-Side Validation**: Client validation in Flutter/Next.js is purely ergonomic. The backend validates 100% of all DTOs, parameters, regex patterns, cross-field invariants, and role permissions server-side, failing closed immediately on invalid input.

### 15.3 Mandatory Automated & E2E Testing Verification (ADR-022)

- **Mandatory Testing Gate**: Whenever an API endpoint is created, modified, or updated, comprehensive automated unit (`*.spec.ts`) and end-to-end (`*.e2e-spec.ts`) tests MUST be executed and pass before merging or releasing.
- **Multi-Tier Test Verification**:
  - Unit tests verify service logic, DTO validation, edge cases, and error branches.
  - E2E tests (`supertest`) verify the full HTTP request-response cycle, authentication guards, DTO whitelisting, and response envelopes.
  - Zero TypeScript build errors (`npm run build`).
- **Regression Prevention**: Guaranteed zero breaking changes or regressions across web (`admin.healthdastaan.com`, `healthdastaan.com`) and mobile applications.

### 15.4 Expanded Architecture Decision Catalog (ADR-023 to ADR-031)

- **ADR-023**: Universal Zero-Client-Trust & Server-Authoritative Identity Principle (Mandatory server-side session resolution).
- **ADR-024**: Cryptographic Refresh Token Rotation (RTR) & Stolen Token Family Invalidation.
- **ADR-025**: Protected Health Information (PHI) & PII Zero-Leakage in Observability Pipelines.
- **ADR-026**: Anti-Enumeration & Constant-Time Security Operations (Timing equalization & dummy bcrypt execution).
- **ADR-027**: Direct-to-Storage Presigned Clinical Uploads & Streaming Gateway Bypass.
- **ADR-028**: Lifelong Clinical Data Retention, Immutability & Audit-Backed Soft Deletions.
- **ADR-029**: Database Connection Budgeting & Serverless Pooler Resilience.
- **ADR-030**: HL7 FHIR R4 Idempotent Resource Federation & Cross-Institutional MRN Harmonization.
- **ADR-031**: Client Portals, Application Ecosystem & Target User Boundaries (`admin.healthdastaan.com` for internal platform admins; `healthdastaan.com` for doctors & organizations; mobile app for patients & doctors; backend for all).

---

## 16. Full API Endpoint Reference

### 16.1 Authentication (`/v1/auth`)

| Method   | Endpoint                             | Auth          | Rate Limit    | Description                                                                 |
| -------- | ------------------------------------ | ------------- | ------------- | --------------------------------------------------------------------------- |
| `POST`   | `/v1/auth/register/patient`          | None          | Global        | Register patient account & dispatch OTP verification email                  |
| `POST`   | `/v1/auth/register/practitioner`     | None          | Global        | Register practitioner account & dispatch OTP verification email             |
| `POST`   | `/v1/auth/verify-otp`                | None          | Global        | Verify 6-digit OTP to activate account or approve password reset            |
| `POST`   | `/v1/auth/login`                     | None          | **5 req/min** | Authenticate with email/phone & password (anti-enumeration protected)       |
| `GET`    | `/v1/auth/me`                        | Bearer        | Global        | Retrieve profile of authenticated user (returns `roles: string[]`)          |
| `POST`   | `/v1/auth/forgot-password`           | None          | Global        | Request password reset 6-digit OTP code (sends OTP email)                  |
| `POST`   | `/v1/auth/reset-password`            | None          | Global        | Reset password using verified OTP code                                      |
| `POST`   | `/v1/auth/refresh`                   | None          | Global        | Rotate refresh token for a new token pair                                   |
| `POST`   | `/v1/auth/logout`                    | Bearer        | Global        | Revoke refresh token and terminate session                                  |
| `POST`   | `/v1/auth/client-credentials`        | Client Secret | Global        | Exchange API client credentials for machine-to-machine JWT                  |

### 16.2 Organizations (`/v1/organizations`)

| Method   | Endpoint                               | Auth    | Description                                                              |
| -------- | -------------------------------------- | ------- | ------------------------------------------------------------------------ |
| `POST`   | `/v1/organizations/register`           | None    | Register healthcare facility (Hospital/Clinic/Lab) & admin — sends OTP  |
| `GET`    | `/v1/organizations/me/api-clients`     | Bearer  | List provisioned API clients for organization                            |
| `POST`   | `/v1/organizations/me/api-clients`     | Bearer  | Provision new OAuth2 API client credentials                              |
| `DELETE` | `/v1/organizations/me/api-clients/:id` | Bearer  | Revoke OAuth2 API client credentials                                     |

### 16.3 Admin (`/v1/admin`)

| Method   | Endpoint                               | Auth        | Description                                                                 |
| -------- | -------------------------------------- | ----------- | --------------------------------------------------------------------------- |
| `GET`    | `/v1/admin/organizations`              | Admin Bearer | Paginated list of healthcare organizations with filters                    |
| `GET`    | `/v1/admin/organizations/:id`          | Admin Bearer | Complete organization dossier & provisioned API clients                    |
| `PATCH`  | `/v1/admin/organizations/:id/status`   | Admin Bearer | Update status (`verified`, `suspended`, `rejected`) with cascade revocation |
| `GET`    | `/v1/admin/users`                      | Admin Bearer | List registered users with status & search filters                         |
| `GET`    | `/v1/admin/users/:id`                  | Admin Bearer | Retrieve full user profile & block audit history                           |
| `PATCH`  | `/v1/admin/users/:id/status`           | Admin Bearer | Block, suspend, or re-activate user account (sends security alert email)   |
| `POST`   | `/v1/admin/users/:id/revoke-tokens`    | Admin Bearer | Batch revoke all active refresh tokens for user                            |
| `GET`    | `/v1/admin/admins`                     | Super Admin  | List system administrators                                                 |
| `POST`   | `/v1/admin/admins`                     | Super Admin  | Create privileged admin account (with phone/password regex)                |
| `PATCH`  | `/v1/admin/admins/:id`                 | Super Admin  | Update administrator roles, privileges, or department                      |
| `DELETE` | `/v1/admin/admins/:id`                 | Super Admin  | Delete admin account (with self & last super admin protection)             |
| `GET`    | `/v1/admin/feature-flags`              | Admin Bearer | List system feature flags & maintenance states                             |
| `PATCH`  | `/v1/admin/feature-flags/:key`         | Admin Bearer | Enable or disable system feature flag / API                                |
| `GET`    | `/v1/admin/audit-logs`                 | Admin Bearer | Filter immutable regulatory audit trail                                    |

### 16.4 PHR — M1 (`/v1/phr`)

| Method   | Endpoint                               | Auth    | Description                                                              |
| -------- | -------------------------------------- | ------- | ------------------------------------------------------------------------ |
| `GET`    | `/v1/phr/me`                           | Bearer  | Retrieve authenticated patient's profile & identifiers                   |
| `PATCH`  | `/v1/phr/me`                           | Bearer  | Update patient demographics (gender, bloodType, dob, etc.)              |
| `POST`   | `/v1/phr/me/identifiers`               | Bearer  | Register national identity credential (CNIC HMAC hashing)               |
| `GET`    | `/v1/phr/me/identifiers`               | Bearer  | List registered patient identifiers                                      |
| `POST`   | `/v1/phr/encounters`                   | Bearer  | Record new clinical encounter / visit                                    |
| `GET`    | `/v1/phr/encounters`                   | Bearer  | List clinical encounters (paginated & filtered by date/status)           |
| `GET`    | `/v1/phr/encounters/:id`               | Bearer  | Get single encounter details with nested clinical records                |
| `PATCH`  | `/v1/phr/encounters/:id`               | Bearer  | Update encounter status or closing period                                |
| `POST`   | `/v1/phr/observations`                 | Bearer  | Log vitals or laboratory observation (supports components for BP etc.)   |
| `GET`    | `/v1/phr/observations`                 | Bearer  | List observations (filtered by category, code, date range)              |
| `GET`    | `/v1/phr/observations/:id`             | Bearer  | Retrieve single observation by UUID                                      |
| `PATCH`  | `/v1/phr/observations/:id`             | Bearer  | Update observation or soft delete (`isActive: false`)                    |
| `POST`   | `/v1/phr/conditions`                   | Bearer  | Record health condition / ICD-10 diagnosis                               |
| `GET`    | `/v1/phr/conditions`                   | Bearer  | List conditions (filter by clinical/verification status)                 |
| `GET`    | `/v1/phr/conditions/:id`               | Bearer  | Retrieve single condition record                                         |
| `PATCH`  | `/v1/phr/conditions/:id`               | Bearer  | Update condition clinical status or abatement date                       |
| `POST`   | `/v1/phr/medication-requests`          | Bearer  | Log prescribed medication order                                          |
| `GET`    | `/v1/phr/medication-requests`          | Bearer  | List prescribed medications                                              |
| `GET`    | `/v1/phr/medication-requests/:id`      | Bearer  | Retrieve single prescription record                                      |
| `PATCH`  | `/v1/phr/medication-requests/:id`      | Bearer  | Update prescription status (active, completed, stopped)                  |
| `POST`   | `/v1/phr/medication-statements`        | Bearer  | Log patient-reported over-the-counter or herbal drug                     |
| `GET`    | `/v1/phr/medication-statements`        | Bearer  | List patient-reported medications                                        |
| `GET`    | `/v1/phr/medication-statements/:id`    | Bearer  | Retrieve single medication statement                                     |
| `PATCH`  | `/v1/phr/medication-statements/:id`    | Bearer  | Update medication statement                                              |
| `POST`   | `/v1/phr/allergies`                    | Bearer  | Record allergy intolerance                                               |
| `GET`    | `/v1/phr/allergies`                    | Bearer  | List allergy intolerances                                                |
| `GET`    | `/v1/phr/allergies/:id`                | Bearer  | Retrieve single allergy record                                           |
| `PATCH`  | `/v1/phr/allergies/:id`                | Bearer  | Update allergy clinical status (active, resolved)                        |
| `POST`   | `/v1/phr/documents`                    | Bearer  | Upload clinical report (PDF/JPEG/PNG) to Cloudflare R2                   |
| `GET`    | `/v1/phr/documents`                    | Bearer  | List document references                                                 |
| `GET`    | `/v1/phr/documents/:id`                | Bearer  | Get single document metadata                                             |
| `PATCH`  | `/v1/phr/documents/:id`                | Bearer  | Update description or supersede document reference                       |

### 16.5 Consent — M2 (`/v1/consents`, `/v1/access-log`)

| Method   | Endpoint                               | Auth    | Description                                                              |
| -------- | -------------------------------------- | ------- | ------------------------------------------------------------------------ |
| `POST`   | `/v1/consents`                         | Bearer  | Grant clinical data access consent to practitioner or organization       |
| `GET`    | `/v1/consents/me`                      | Bearer  | List all consents granted by the authenticated patient                   |
| `POST`   | `/v1/consents/:id/withdraw`            | Bearer  | Withdraw active consent & purge associated vector embeddings             |
| `GET`    | `/v1/consents/received`                | Bearer  | List consents where caller or facility is the authorized grantee         |
| `GET`    | `/v1/access-log/me`                    | Bearer  | View patient access audit log (forensic event trail)                     |
| `GET`    | `/v1/consents/access-log/me`           | Bearer  | View patient access audit log (alias route)                              |

### 16.6 Identity — M3 (`/v1/identity`)

| Method   | Endpoint                                        | Auth        | Description                                                               |
| -------- | ----------------------------------------------- | ----------- | ------------------------------------------------------------------------- |
| `GET`    | `/v1/identity/review-tasks`                     | Admin Bearer | List open/resolved identity review tasks                                 |
| `GET`    | `/v1/identity/review-tasks/:id`                 | Admin Bearer | Get single identity review task detail with candidate profiles            |
| `POST`   | `/v1/identity/review-tasks/:id/resolve`         | Admin Bearer | Resolve task (confirm same / different / dismiss, triggers merge if confirmed same) |
| `POST`   | `/v1/identity/detect-duplicates`                | Super Admin  | Run deterministic duplicate detection engine (score 0–100)               |
| `POST`   | `/v1/identity/merge`                            | Super Admin  | Safely merge two patient records with append-only history and snapshot    |
| `GET`    | `/v1/identity/patients/:id/merge-history`       | Admin Bearer | Retrieve complete merge history of a patient                             |
| `POST`   | `/v1/identity/merge/:historyId/undo`            | Super Admin  | Fully undo merge with complete transactional reversal                     |
| `POST`   | `/v1/identity/move-record`                      | Admin Bearer | Reassign mislinked clinical record to correct patient (encounter cascade) |

### 16.7 FHIR — M5 (`/v1/fhir`)

| Method   | Endpoint                               | Auth    | Description                                                                    |
| -------- | -------------------------------------- | ------- | ------------------------------------------------------------------------------ |
| `GET`    | `/v1/fhir/health`                      | None    | FHIR system & external HAPI FHIR server health probe                           |
| `GET`    | `/v1/fhir/patients/:id/$everything`    | Bearer  | Export full patient longitudinal history as FHIR R4 Bundle (`application/fhir+json`) |
| `GET`    | `/v1/fhir/:resourceType/:id`           | Bearer  | Retrieve single FHIR R4 resource (Patient, Observation, Encounter, etc.)       |
| `POST`   | `/v1/fhir/patients/:id/sync`           | Bearer  | Synchronize patient FHIR resources to central HAPI FHIR server                |

### 16.8 System (`/v1/health`)

| Method | Endpoint     | Auth | Description                                        |
| ------ | ------------ | ---- | -------------------------------------------------- |
| `GET`  | `/v1/health` | None | System probe checking database and AI microservice |

---

## 17. Environment Variables Reference

| Variable                | Required    | Description                                                                 |
| ----------------------- | ----------- | --------------------------------------------------------------------------- |
| `DATABASE_URL`          | ✅ Required  | Neon PostgreSQL direct connection URL (for migrations)                      |
| `DATABASE_URL_POOLED`   | ✅ Required  | Neon PostgreSQL pooled connection URL (for runtime)                         |
| `JWT_SECRET`            | ✅ Required  | HMAC-SHA256 secret for JWT signing (min 32 chars)                           |
| `JWT_EXPIRES_IN`        | Optional    | Access token TTL (default: `15m`)                                           |
| `JWT_REFRESH_SECRET`    | ✅ Required  | Separate secret for refresh token signing                                   |
| `JWT_REFRESH_EXPIRES_IN`| Optional    | Refresh token TTL (default: `7d`)                                           |
| `CNIC_HMAC_SECRET`      | ✅ Required  | Keyed HMAC-SHA256 pepper for CNIC hashing                                   |
| `R2_ACCOUNT_ID`         | ✅ Required  | Cloudflare R2 account ID for clinical document storage                      |
| `R2_ACCESS_KEY_ID`      | ✅ Required  | R2 S3-compatible access key                                                 |
| `R2_SECRET_ACCESS_KEY`  | ✅ Required  | R2 S3-compatible secret key                                                 |
| `R2_BUCKET_NAME`        | ✅ Required  | R2 bucket name for clinical documents                                       |
| `EMAIL_API_KEY`         | Optional    | Resend API key — omit to run in simulation/log-only mode                    |
| `EMAIL_FROM`            | Optional    | Sender address (default: `noreply@healthdastaan.com`)                       |
| `AI_SERVICE_URL`        | Optional    | Internal Python AI microservice base URL (default: `http://localhost:8000`) |
| `HAPI_FHIR_BASE_URL`    | Optional    | External HAPI FHIR server URL (default: `https://fhir.healthdastaan.com`)   |
| `ENABLE_SWAGGER`        | Optional    | Set to `true` to enable Swagger UI in production                            |
| `NODE_ENV`              | Optional    | `development` / `test` / `production`                                       |
| `PORT`                  | Optional    | HTTP server port (default: `3000`)                                          |

---

## 18. M3 Admin Web Frontend Implementation & Verification

> **Frontend Module**: Master Patient Index & Identity Management (`/identity`) in `healthdastaanadmin`
> **Status**: Production-Ready, 100% Passing Unit Tests (55/55 across 13 suites), 0 TypeScript Errors, 0 Linter Warnings, Standalone Next.js 16.4.3 Optimized Build.

### 18.1 Architecture & Component Hierarchy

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

### 18.2 Role-Based Access Control (RBAC) Gating

- **Route Clearance**: `/identity` accessible by `super_admin`, `verification_admin`, `support_admin`, and `compliance_admin`.
- **Privilege Separation**: Mutating merge, undo, and duplicate detection actions require privileged authorization (`super_admin`), enforced by backend Zero-Client-Trust guards.
- **Sidebar Navigation**: `Identity & Merges` item registered with `Fingerprint` icon and real-time open task counter badge.

### 18.3 Verification Matrix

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


### 18.4 End-to-End Browser Workflow Verification & Contract Hardening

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


### 18.5 Security Hardening, Next.js Upgrade & Verification Taxonomy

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

## 19. Admin Module Security, RBAC & Lifecycle Hardening (November 19, 2026)

### 19.1 Security & RBAC Scoping Updates
Following comprehensive security audit of administrative workflows, the following backend enhancements were implemented and verified:

1. **Practitioner Verification Authorization (`ADMIN-AUD-001`)**:
   - Expanded `@Roles('super_admin', 'support_admin', 'verification_admin')` on `AdminController.listUsers`, `getUserById`, and `updateUserStatus`.
   - Enforced least-privilege scoping in `AdminService`: When an authenticated caller possesses exclusively the `verification_admin` role, queries and mutations are strictly restricted to `role=practitioner` records. Unscoped queries or attempts to view/mutate patient or admin accounts trigger immediate `403 Forbidden` exceptions.

2. **Authoritative Admin Deactivation & Immediate Token Revocation (`ADMIN-AUD-002`)**:
   - Added `status?: 'active' | 'deactivated' | 'suspended'` to `UpdateAdminDto`.
   - In `AdminService.updateAdmin`: Deactivating an administrator updates the authoritative `User.status` to `suspended`, records the blocking administrator and timestamp, and immediately revokes all active refresh tokens in the database, preventing subsequent authentication.
   - Enforced safety guards: Administrators cannot deactivate their own accounts (`400 Bad Request`), and the system prevents deactivating the last active `super_admin`.

### 19.2 Verification & Test Results
- **Unit & Integration Suite**: `src/modules/admin/admin.service.spec.ts` passed 14/14 tests in 18.6s (Exit code: 0).
- **Backend Build**: `nest build` completed successfully with zero compilation errors (Exit code: 0).


---

## 20. Patient Identity Resilient Fallback & Acceptance Verification (November 19, 2026)

### 20.1 Patient Resource ID Resilient Lookup (`identity.repository.ts`)
To prevent identity correction and merge rejections when administrative callers provide a patient's core user UUID rather than their clinical patient entity UUID:
1. `findPatientById(id)` now evaluates `prisma.patient.findUnique({ where: { id } })`.
2. If null, it executes a fallback query `prisma.patient.findUnique({ where: { userId: id } })`.
3. Ensures complete interoperability between user directory records and clinical identity records while strictly preserving patient entity boundary constraints and relational integrity.

### 20.2 RBAC Scoping & Admin Audit Integrity
- Verified all 5 administrative roles (`super_admin`, `verification_admin`, `support_admin`, `compliance_admin`, `api_control_admin`).
- Verified that `verification_admin` queries are filtered strictly to `role=practitioner` records at the repository/service layer.
- Verified that `audit_log` records are written directly to PostgreSQL via `audit.service.ts` with no client-side mock logging.

### 20.3 Test Suite & Build Verification
- `npm test -- src/modules/identity`: 38 / 38 unit & service tests passed (Exit code: 0).
- `npm test -- src/modules/admin`: 14 / 14 unit & service tests passed (Exit code: 0).
- `npm run build`: `nest build` completed with zero errors (Exit code: 0).


---

## 21. Final Acceptance Verification & Targeted Engineering Corrections (November 21, 2026)

### 21.1 Unsafe User ID Fallback Removal (`identity.repository.ts`)
To enforce strict FHIR entity boundaries and prevent ambiguous or unauthorized patient identity resolutions:
1. Removed the fallback query `prisma.patient.findUnique({ where: { userId: id } })` from `findPatientById(id)`.
2. All clinical operations (`merge`, `undoMerge`, `moveRecord`, `getPatientRecords`) strictly require and validate the FHIR-level `Patient.id` UUID (`prisma.patient.findUnique({ where: { id } })`).
3. If a patient lookup fails or if an invalid entity UUID is supplied, the service immediately throws a `NotFoundException` or `BadRequestException`, preventing cross-boundary account mutation.

### 21.2 Clinical Record Selection Endpoint (`identity.controller.ts`, `identity.service.ts`, `identity.repository.ts`)
To eliminate administrative manual entry guesswork and prevent data entry mistakes during record reassignment:
1. Implemented `GET /v1/identity/patients/:id/records?resourceType=...` in `IdentityController`.
2. Guarded with `@Roles('super_admin', 'verification_admin')`.
3. `IdentityService.getPatientRecords(patientId, resourceType)` validates patient existence and confirms non-merged status.
4. `IdentityRepository.getMovableRecordsByPatientId(patientId, resourceType)` queries the underlying clinical tables across all 11 supported resource types, projecting minimal non-sensitive summaries (`id`, `resourceType`, `display`, `date`, `status`), strictly avoiding unnecessary PHI exposure while providing authoritative ownership verification.

### 21.3 Clinical Resource Types Reconciliation & Restoration
1. Restored `CarePlan` (`care_plan`) to the `MovableClinicalResourceType` enum and mapped it to Prisma's `carePlan` model (`src/modules/identity/dto/move-record.dto.ts` and `identity.repository.ts`).
2. Retained `appointment` for backward compatibility, bringing the complete roster of supported movable clinical resource types to 11:
   - `encounter`, `observation`, `condition`, `medication_request`, `medication_statement`, `allergy_intolerance`, `document_reference`, `appointment`, `care_plan`, `immunization`, `procedure`.

### 21.4 Authoritative API Contracts
Reconciled and verified all backend controller endpoints against documentation and frontend clients:
- **Session Revocation**: `POST /v1/admin/users/:id/revoke-tokens` (invalidates all active refresh tokens in database).
- **Organization Status Mutation**: `PATCH /v1/admin/organizations/:id/status` (updates status with audit log).
- **Practitioner Verification Status Mutation**: `PATCH /v1/admin/users/:id/status` (supports approved/rejected transitions with audit log).
- **Dashboard Metrics**: Aggregated on frontend via `Promise.all` across authoritative domain endpoints (`/users`, `/feature-flags`, `/audit-logs`, `/organizations`).
- **Merge Undo**: `POST /v1/identity/merge/:historyId/undo` (reverses patient merge, restores soft-deprecated patient, and relinks transferred clinical records).

### 21.5 Session Security Lifecycle & Live PostgreSQL Acceptance Testing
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

---

## 22. P2 Auth, OTP-First Registration & RBAC Stabilization (December 4, 2026 — `fix/p2-auth-rbac`)

### 22.1 Implemented P2 Fixes
1. **OTP-First Registration & MPI Resolution (`UC-01`, `UC-03`, `FR-001`, `BR-M1-01`)**:
   - Added `pending_registrations` migration (`20261203120000_add_pending_registrations`). Zero permanent `User`, `Patient`, `Practitioner`, `Organization`, or `PatientIdentifier` rows are created prior to OTP verification.
   - Passwords are stored bcrypt-hashed and Pakistani CNICs AES-256-GCM encrypted + HMAC-indexed inside `pending_registrations.payload_json`. Expired challenges are cleaned up automatically and never block subsequent registrations.
   - `POST /v1/auth/verify-otp` atomically claims the challenge under PostgreSQL advisory locks (`pg_advisory_xact_lock`), resolves/links or checks duplicates against MPI (`IdentityService`), creates permanent records inside one transaction, and preserves compatibility for existing `pending_verification` users via `verification_codes`.
   - Added `POST /v1/auth/roles/practitioner` (`@Roles('patient')`) as the authorized workflow for existing verified patients adding the practitioner role, while blocking unauthenticated public role linking (`409 Conflict`).
2. **Resend OTP, CNIC Login, Role Switching & Session Security (`UC-01`, `UC-02`, `UC-03`)**:
   - Implemented `POST /v1/auth/resend-otp` (`@Throttle` 3/60s, anti-enumeration identical 200 responses, invalidates previous OTP).
   - Added PK CNIC HMAC lookup to `POST /v1/auth/login`; rejected unapproved practitioners with `403` and `errorCode: 'PRACTITIONER_NOT_APPROVED'` (zero tokens).
   - Added `POST /v1/auth/switch-role` validating live DB eligibility and `verificationStatus === 'approved'`.
   - Bound access JWTs to session `familyId` (`fid`) and revoked the whole token family on `logout` and refresh-token reuse.
3. **Admin Practitioner Verification (`UC-04`) & Removal of `practitioners.verified`**:
   - Added `GET /v1/admin/practitioners?status=...` (pending-first ordering), `GET /v1/admin/practitioners/:id` (attaching backend proxy `downloadUrl`), `GET /v1/admin/practitioners/:id/credentials/:credentialId` (authenticated R2 proxy stream), `POST /v1/admin/practitioners/:id/approve`, and `POST /v1/admin/practitioners/:id/reject` (`reason` required).
   - Enforced verified active user check (`USER_NOT_VERIFIED`), optimistic `WHERE verificationStatus = 'pending'` concurrency guard (`409`), solo organization activation only on approval, and atomic `PRACTITIONER_APPROVED` / `PRACTITIONER_REJECTED` `audit_log` writes in one `$transaction`.
   - Removed all TypeScript code references to duplicate `practitioners.verified` column (`verificationStatus` is single source of truth; schema drop deferred to P3).
4. **Role Guards (`UC-05`) & Swagger Contracts**:
   - Hardened `RolesGuard` with startup and runtime validation rejecting unknown role strings (`VALID_SYSTEM_ROLES`).
   - Added `@UseGuards(JwtAuthGuard, RolesGuard)` and `@Roles('patient')` on `PhrController`, while restricting `POST`/`PATCH /v1/phr/encounters` and `POST`/`PATCH /v1/phr/medication-requests` to `@Roles('practitioner', 'org_staff')` (`403` for patients).
   - Restricted `GET /v1/consents/received` to `@Roles('practitioner', 'org_staff')` only (removing `'doctor'`, `'nurse'`, `'facility_admin'`, `'admin'`).
   - Added request/response DTOs and `ErrorResponseDto` Swagger decorators across `auth`, `admin`, `consent`, and `phr` controllers.
5. **Known Critical Blocker (`UC-M1-19`, `FR-097`)**:
   - Admin MFA enforcement is confirmed missing in backend (`AuthService.login`, `AdminService`) and admin portal; documented as a Critical security and acceptance blocker without faking.

### 22.2 Verification Results (`fix/p2-auth-rbac`)
- `npx tsc --noEmit`, `npx eslint "{src,apps,libs,test}/**/*.ts"`, `npx prisma validate`, `npm run build`: **0 errors** (Exit code 0).
- Unit tests (`$env:NODE_ENV='test'; npm test -- --runInBand`): **27 / 27 suites, 251 / 251 tests passed**.
- E2E tests (`test/uc01-uc05.e2e-spec.ts`, `test/auth.e2e-spec.ts`, `test/approval-bypass.e2e-spec.ts`, `test/phr.e2e-spec.ts`, `test/admin.e2e-spec.ts`, `test/consent.e2e-spec.ts`, `test/app.e2e-spec.ts`, executed with `NODE_ENV=test` and `EMAIL_API_KEY=''`): **7 / 7 suites, 111 / 111 tests passed** (`identity`, `organizations`, `fhir`, and `database-rls` E2E suites were not part of this verification run).

---

---

## 23. P3 Database Hardening, Schema & RLS Stabilization (December 4, 2026 — `fix/p3-db-hardening`)

### 23.1 Ordered Migrations & Per-Migration Recovery / Rollback Notes
1. `20261204100000_rls_fail_closed_and_patient_rls` — Added `app_is_admin()` (`app.is_admin`) and `app_is_system()` (`app.system_context`); replaced `ELSE true` / `WITH CHECK (true)` on `consents` & `audit_log` with fail-closed policies; enabled & forced RLS on `patients` and `patient_identifiers`.
   - **Rollback:** Re-apply prior `20261116183000` policies on `consents`/`audit_log` and `ALTER TABLE patients / patient_identifiers NO FORCE ROW LEVEL SECURITY; DISABLE ROW LEVEL SECURITY; DROP FUNCTION app_is_admin(), app_is_system();`.
2. `20261204101000_patient_identifiers_uris_and_unique_rules` — Backfilled canonical `https://healthdastaan.com/fhir/sid/*` URIs; created `patient_identifiers_verified_national_hash_uidx`, `patient_identifiers_verified_passport_val_uidx`, `patient_identifiers_org_mrn_uidx`.
   - **Rollback:** `DROP INDEX` on the 3 new partial unique indexes; `system` URIs remain backwards-compatible or can be restored from pre-migration snapshot.
3. `20261204102000_drop_legacy_identifier_type_value_idx` — Validated CNIC `lookup_hash` non-null & replacement index existence, then dropped `patient_identifiers_id_type_value_idx`.
   - **Rollback:** `CREATE INDEX patient_identifiers_id_type_value_idx ON patient_identifiers (id_type, value);`.
4. `20261204103000_consents_access_type_split` — Added `ConsentAccessType` (`read`, `write`), `consents.access_type` (`DEFAULT 'read'`), and recreated `consents_active_unique_idx` & `idx_consents_check_perf` including `access_type`.
   - **Rollback:** Recreate `consents_active_unique_idx` & `idx_consents_check_perf` without `access_type`, `ALTER TABLE consents DROP COLUMN access_type; DROP TYPE "ConsentAccessType";`.
5. `20261204104000_clinical_terminology_contacts_allergies_dose_logs` — Created `patient_contacts` (with RLS + `healthdastaan_app` grants), added `code_system` on 7 clinical tables + `observations.unit_code` (validated backfill only: `85354-9`/`8867-4` -> `http://loinc.org`; `bpm`/`beats/minute` -> `/min`; `73211009` & `91936005` -> `http://snomed.info/sct`), changed `conditions.verification_status` default to `'unconfirmed'`, added allergy classification columns (`AllergyCategory`, `AllergyType`, `AllergyCriticality`, `AllergyVerificationStatus`), and created `medication_dose_logs` (`MedicationDoseStatus`, with RLS + grants).
   - **Rollback:** Drop `medication_dose_logs`, `patient_contacts`, new columns & enums; restore `conditions.verification_status` default `'confirmed'`.
6. `20261204105000_practitioners_unique_license_drop_verified` — Validated zero duplicate licenses, added `practitioners_registration_authority_registration_number_key` and normalized `practitioners_normalized_authority_number_uidx`, and dropped `practitioners.verified`.
   - **Rollback:** `ALTER TABLE practitioners ADD COLUMN verified BOOLEAN NOT NULL DEFAULT false;` (backfill from `verification_status = 'approved'`), drop unique constraint & normalized index.

### 23.2 Service, MPI & Seed Updates
- `PrismaService` / `DbContext`: Added `isAdmin` (`app.is_admin`) and `systemContext` (`app.system_context`); updated `AuthRepository`, `AuditRepository`, `ConsentRepository`, `PhrRepository`/`PhrService`, `AdminRepository`, `IdentityRepository`/`IdentityService`, and `FhirService` for fail-closed RLS.
- `IdentityService`: Replaced `SELECT ... FOR UPDATE` on append-only `patient_merge_history` in `undoMerge` with `pg_advisory_xact_lock(hashtext(historyId))`; included `patient_contacts` and `medication_dose_logs` in merge/undo; included `accessType` in consent collision keys; preserved `lookupHash` on undo.
- `prisma/seed.ts`: Updated with idempotent non-production demo & MPI candidate seed records under `withContext({ isAdmin: true, systemContext: true, identityCorrection: true })`.
- **Reported Gap (Out of P3 Scope):** No organization-facing endpoint exists for organizations to enter patient identifiers and route collisions into the MPI matching/linking flow.

---

## 24. P4 API Flows, Transactional Outbox, OpenAPI & Verification Results (December 4, 2026 — `fix/p4-api-flows`)

### 24.1 Implemented Changes
1. **Endpoint Cleanup & FHIR Hardening (`UC-10`, `UC-11`)**:
   - Removed duplicate `GET /v1/consents/access-log/me` after verifying zero web/admin/mobile callers; `GET /v1/access-log/me` remains canonical.
   - Removed public `POST /v1/fhir/patients/:id/sync`; restricted `GET /v1/fhir/health` to `@Roles('admin')`.
   - Added `GET /v1/fhir/me/$everything` (`@Roles('patient')`) including `Patient.contact`, `AllergyIntolerance`, `MedicationStatement`, and `MedicationRequest` mappers.
   - Restricted `GET /v1/fhir/patients/:id/$everything` to `@Roles('practitioner', 'org_staff')` with active `read` consent for `purpose = treatment`, per-`ConsentDataType` resource filtering, pre-disclosure recheck, and granted/denied `audit_log`.
   - Restricted `GET /v1/fhir/:resourceType/:id` to 8 supported types (`Patient`, `Observation`, `Condition`, `AllergyIntolerance`, `MedicationStatement`, `MedicationRequest`, `Encounter`, `DocumentReference`) with per-resource `read` consent verification.
2. **Transactional Outbox (`fhir_sync_outbox`)**:
   - Migrations `20261204120000_fhir_sync_outbox` and `20261204130000_fhir_sync_outbox_rls_update` added `fhir_sync_outbox` with partial unique index `fhir_sync_outbox_pending_uidx` on `(resource_type, resource_id) WHERE status IN ('pending', 'processing')`, fail-closed RLS (`patient_id = app_patient_id()`, `organization_id = app_org_id()`, `app_is_system()`, `app_is_admin()`, `app_identity_correction()`), and `healthdastaan_app` grants.
   - All PHR/Shared clinical writes and emergency contact mutations enqueue outbox rows inside the same DB transaction (`queueFhirSyncInTx`); `FhirService.processOutboxBatch` claims rows via `FOR UPDATE SKIP LOCKED`, retries failures with exponential backoff, and never pushes an already-synced row twice.
3. **Consent Invalidation, Pre-Disclosure Recheck & OAuth2 `client_credentials`**:
   - `ConsentService` maintains a 30s `authorizationCache` invalidated on `grantConsent` / `withdrawConsent` (`CONSENT_WITHDRAWN` audit action), plus `bypassCache` pre-disclosure recheck in `SharedService` and `FhirService`.
   - `JwtStrategy` validates `payload.type === 'client_credentials'` against live `ApiClient.status === 'active'` and `Organization.status === 'verified'`, assigning role `'api_client'`.
4. **Shared Patient Read/Write (`UC-08`, `UC-09`), Practitioner Profile/Directory (`UC-03`, `UC-04`, `UC-06`), & Emergency Contacts (`UC-12`)**:
   - `SharedModule`: `GET /v1/shared/patients`, `GET /v1/shared/patients/:patientId/summary`, `GET /v1/shared/patients/:patientId/{observations,conditions,allergies,medications,documents}`, `POST /v1/shared/patients/:patientId/{observations,conditions}` (live active `OrganizationMember` + verified org + `write` consent + forged `organizationId` ignored + write-only `{ id, status }` + `RECORD_CREATED_BY_ORG` audit).
   - `PractitionersModule`: `GET/PATCH /v1/practitioners/me` (approved only for PATCH; rejects credential-locked fields) and `GET /v1/directory/practitioners` (+ `/:id`) returning approved active practitioners only.
   - `PhrController`: `GET/POST/PATCH/DELETE /v1/phr/me/contacts` (`@Roles('patient')`, phone validation, FHIR Patient outbox sync).
5. **OpenAPI Export & CI Enforcement**:
   - Added `src/swagger.config.ts`, `scripts/export-openapi.ts`, `"openapi:export"` script, generated `docs/contracts/openapi.json`, and added CI drift check in `.github/workflows/backend-ci.yml`.

### 24.2 Verification Results (`fix/p4-api-flows`)
- `npm run lint`, `npx tsc --noEmit`, `npm run build`, `npm run openapi:export`: **0 errors** (Exit code 0).
- Unit tests (`$env:NODE_ENV='test'; npm test -- --runInBand`): **27 / 27 suites, 250 / 250 tests passed**.
- New P4 E2E suite (`test/uc07-uc12.e2e-spec.ts`): **1 / 1 suite, 17 / 17 tests passed**.
- Baseline E2E regression suites run on `fix/p4-api-flows`:
  - `test/consent.e2e-spec.ts`, `test/fhir.e2e-spec.ts`, `test/identity.e2e-spec.ts`, `test/database/database-rls.e2e-spec.ts`: **4 / 4 suites, 87 / 87 tests passed**.
  - `test/uc01-uc05.e2e-spec.ts`, `test/admin.e2e-spec.ts`, `test/approval-bypass.e2e-spec.ts`, `test/app.e2e-spec.ts`: **4 / 4 suites, 35 / 35 tests passed**.
  - `test/phr.e2e-spec.ts`: **PASS**.
  - `test/organizations.e2e-spec.ts`: **1 pre-existing P2 failure** in test #6 (`Independent Doctor Registration` queries `prisma.user.findUnique` right after `POST /v1/auth/register/practitioner` before OTP verification).

---

---

## 25. P5 Contract Parity, Zero-Trust Matrix, Readiness Probe & End-to-End Demo Verification (December 4, 2026 — `test/p5-contract-verification`)

### 25.1 Implemented Changes
1. **Readiness Probe (`GET /v1/health/ready`)**:
   - Added `GET /v1/health/ready` in `HealthController` / `HealthService` (`HealthModule` imports `FhirModule`), probing PostgreSQL (`PrismaService.isHealthy`) and HAPI FHIR (`HapiFhirClient.checkHealth`) in parallel, returning `200` (`status: 'ready'`) when both are healthy and `503 ServiceUnavailableException` (`status: 'not_ready'`) if either dependency is down.
   - Re-exported `docs/contracts/openapi.json` (**106** total HTTP routes) and updated `docs/contracts/API_CATALOGUE.md`.
2. **Single-Resource FHIR RLS Lookup Fix (`FhirService.exportSingleFhirResource`)**:
   - During P5 zero-trust verification, `GET /v1/fhir/Observation/:id` returned `404` for a consented doctor because clinical tables check `app_identity_correction()` in RLS before `authorizedPatientIds` was resolved. Added `identityCorrection: true` to the initial lookup context in `exportSingleFhirResource`, followed immediately by `verifyClinicalAccess` (which enforces ownership / active `read` consent and logs granted/denied `audit_log`).
3. **Zero-Trust Authorization & Contract Parity Suite (`test/zero-trust.e2e-spec.ts`)**:
   - Verifies zero drift between live NestJS routes, `docs/contracts/openapi.json`, and `docs/contracts/API_CATALOGUE.md`.
   - Tests unauthenticated `401`, live suspended account rejection (`401`), dual-role pending practitioner switch rejection (`403 PRACTITIONER_NOT_APPROVED`), public `/v1/health`, `/v1/health/ready`, `/v1/directory/practitioners`, cross-role `403`, cross-patient ownership isolation, cross-organization API client & consent isolation, malformed IDs / tampered practitioner fields, and `read` vs `write` consent scoping across `/v1/shared/*` and `/v1/fhir/*`.
4. **Full End-to-End Demo Flow & P1 Workflows Suite (`test/use-cases.e2e-spec.ts`)**:
   - Executes all 10 steps of `USE_CASES.md` (`UC-01` through `UC-12`) sequentially with synthetic data, plus P1 workflows for M1 logout/refresh revocation, M3 MPI duplicate detection/merge/undo, M8 organization onboarding/API client/OAuth2 `client_credentials`, and P5 readiness/liveness probes.

### 25.2 Verification Results (`test/p5-contract-verification`)
- `test/zero-trust.e2e-spec.ts`: **1 / 1 suite, 29 / 29 tests passed**.
- `test/use-cases.e2e-spec.ts`: **1 / 1 suite, 14 / 14 tests passed**.

---

*This document is maintained under ADR-020 and must be updated synchronously with every significant module or configuration change.*
