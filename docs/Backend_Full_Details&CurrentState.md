# HealthDastaan Backend — Full Architecture Details & Current System State

> **Last Updated**: October 28, 2026  
> **Status**: Production-Ready Authentication, Dual Role Support, Unified 42-Table Database Schema, Automated CI/CD Pipelines, 100% Passing Unit & E2E Tests.

---

## 1. High-Level Project Overview

**HealthDastaan** is an enterprise-grade, interoperable Personal Health Record (PHR) and mental health platform adhering to the **HL7 FHIR Release 4** standard, integrated with semantic AI recommendations and multi-tenant clinic/hospital integration. Default system regional localization is configured for Pakistan (`en-PK` / `Asia/Karachi`).

### 1.1 Core Pillars
1. **Core PHR & Clinical Records**: Master longitudinal health records across encounters, observations, lab reports, conditions, allergies, and prescriptions.
2. **Dual-Role Identity & Access**: Single user accounts supporting simultaneous Patient and Practitioner roles with E.164 phone normalization and HMAC-SHA256 national identity hashing.
3. **Mental Health Tracking**: Standardized psychometric screening (PHQ-9, GAD-7), longitudinal mood tracking, and crisis signal detection.
4. **AI-Driven Clinical Recommendations**: Semantic RAG search using 384-dimensional vector embeddings (`pgvector`) with private network isolation.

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
          │   - health         - database    │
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

| Layer / Component | Technology | Version | Purpose |
|---|---|---|---|
| **Core Framework** | **NestJS (TypeScript)** | `10.4.15` | Strict TypeScript modular monolith backend |
| **Database ORM** | **Prisma ORM** | `6.3.0` | Type-safe queries, migrations, connection management |
| **Primary Database** | **PostgreSQL** | `16.x` | Hosted on Neon with pooled & direct URLs |
| **Database Extensions** | **`pgvector` & `pgcrypto`** | Latest | 384-dim vector embeddings & cryptographic hashing |
| **AI Microservice** | **Python / FastAPI** | `3.12` | Private crisis detection, RAG & patient intake |
| **Object Storage** | **Cloudflare R2 / MinIO** | S3 API | Diagnostic reports, prescriptions & PMDC licenses |
| **Validation** | **Zod & class-validator** | `3.24` / `0.14` | Fail-fast boot env validation & HTTP DTO sanitization |
| **Structured Logging** | **Pino (`nestjs-pino`)** | `9.6` | JSON logs with automated PII & secret redaction |
| **Security & Guards** | **Helmet, Throttler, Bcrypt** | Latest | HTTP security headers, rate limiting, password hashing |
| **Authentication** | **Passport JWT & Crypto** | `0.7` / `4.0` | Dual-role JWT access tokens, token family rotation |
| **API Documentation** | **Swagger / OpenAPI** | `8.1.1` | Interactive documentation mounted at `/v1/docs` |
| **Containerization** | **Docker & Docker Compose** | Multi-stage | Non-root Alpine production images with health checks |
| **CI/CD Automation** | **GitHub Actions** | v4 | Automated linting, tests, migrations & GHCR deploy |

---

## 3. Current Architecture & Code Organization

The application enforces strict architectural boundaries across all modules under `src/modules/`:

```
src/
├── app.module.ts              # Root application module with Pino, Throttler, Config
├── main.ts                    # Bootstrap: /v1 prefix, Swagger, ValidationPipe, Helmet
├── common/                    # Cross-cutting concerns
│   ├── decorators/            # @CurrentUser(), @Roles(), @Public()
│   ├── filters/               # GlobalExceptionFilter (unified error envelope)
│   ├── guards/                # JwtAuthGuard, RolesGuard (multi-role evaluation)
│   └── middleware/            # RequestIdMiddleware (x-request-id tracing)
├── config/                    # Configuration management
│   ├── configuration.ts       # Typed config tree
│   └── env.validation.ts      # Fail-fast boot validation using Zod
├── database/                  # Prisma service layer
│   ├── prisma.service.ts      # Client lifecycle hooks, isHealthy() probe
│   └── prisma.service.spec.ts # Unit tests for database connectivity
└── modules/                   # Domain Modules (4-Tier Architecture)
    ├── auth/                  # Fully Implemented & Tested
    │   ├── auth.controller.ts # 9 Endpoints (Signup, Login, OTP, Reset, Refresh)
    │   ├── auth.service.ts    # Dual-role logic, HMAC hashing, phone normalization
    │   ├── auth.repository.ts # UserWithProfiles Prisma transaction queries
    │   ├── auth.module.ts     # JwtStrategy, PassportModule registration
    │   ├── dto/               # Strict DTOs with class-validator annotations
    │   └── strategies/        # JwtStrategy extracting sub, roles, nationality
    ├── phr/                   # Clinical Core & FHIR R4 schema mappings
    ├── consent/               # Dynamic patient consent & provider access control
    ├── appointments/          # Doctor availability slots & patient bookings
    ├── mental-health/         # Mood logging, PHQ assessments, AI signals
    ├── notifications/         # Multi-platform device push notification registry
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

## 4. Current Database State & Schema Specifications

The database schema is managed via Prisma migrations and is synchronized with **Neon PostgreSQL**.

### 4.1 Applied Migrations (`prisma/migrations/`)
1. `20261024000000_enable_extensions`: Enables `pgcrypto` and `vector`.
2. `20261027112613_init_core_schema`: Creates foundational 42 tables.
3. `20261027112746_constraints_indexes_triggers`: Check constraints, GIN JSON index, HNSW vector indexes, append-only triggers.
4. `20261027113037_row_level_security`: Enforces tenant-based Row-Level Security with `NOBYPASSRLS`.
5. `20261028072220_add_dual_role_and_nationality`: Adds `users.nationality_code`, `practitioners.registration_country`, and `practitioners.verified`.
6. `20261028082044_add_admin_system_and_feature_flags`: Adds `AdminProfile`, `AdminRole`, `system_feature_flags`, and user suspension controls.
7. `20261028122758_add_organization_address_and_rejected_status`: Adds `organizations.address` and `rejected` enum value to `OrganizationStatus`.

### 4.2 Unified 42-Table Catalog

| Domain | Tables | Description |
|---|---|---|
| **Identity & Access** | `users`, `refresh_tokens`, `verification_codes`, `patients`, `patient_identifiers`, `patient_merge_history`, `identity_review_tasks`, `organizations`, `organization_members`, `api_clients`, `practitioners`, `practitioner_credentials`, `practitioner_roles` | Core accounts, token family rotation, multi-role profiles, PMDC credential files |
| **Clinical Core (FHIR R4)** | `encounters`, `observations`, `conditions`, `medication_requests`, `medication_statements`, `allergy_intolerances`, `document_references` | Consultations, LOINC vitals/labs, ICD-10 diagnoses, prescriptions, R2 file links |
| **Governance & Interop** | `consents`, `audit_log`, `fhir_resources`, `idempotency_keys` | Dynamic data access policies, immutable audit trail, native FHIR JSONB store |
| **Scheduling** | `availability_slots`, `appointments` | Telehealth/in-person slots and active booking statuses |
| **Mental Health & AI** | `mood_entries`, `assessments`, `ai_conversations`, `care_plans`, `goals`, `recommendations`, `recommendation_feedback`, `knowledge_chunks`, `patient_embeddings` | Daily mood/energy, PHQ-9/GAD-7, AI extracted signals, 384-dim HNSW embeddings |
| **Extended Clinical** | `immunizations`, `procedures`, `extraction_queue`, `ratings`, `reminders`, `lifestyle_log`, `device_tokens` | Vaccine logs, surgical procedures, OCR queue, FCM push tokens |

---

## 5. Authentication & Identity: Current Implementation

The Authentication module (`src/modules/auth/`) is complete, robust, and verified with live tests.

### 5.1 Dual Role Architecture
- **Central Identity**: `users` table holds login credentials, email, phone, and nationality code.
- **Relational Links**:
  - `users.id` $\leftrightarrow$ `patients.user_id` (0-to-1 nullable)
  - `users.id` $\leftrightarrow$ `practitioners.user_id` (0-to-1 nullable)
- **Role Array Derivation**:
  - Patient only: `roles: ["patient"]`
  - Practitioner only: `roles: ["practitioner"]`
  - Dual Role: `roles: ["patient", "practitioner"]`
- **Guards**: `RolesGuard` evaluates `userRoles.some(r => requiredRoles.includes(r))`, allowing multi-role users to access protected routes.

### 5.2 Dynamic Nationality-Based Registration
- Both `POST /v1/auth/register/patient` and `POST /v1/auth/register/practitioner` require:
  - `nationality_code`: ISO 3166-1 alpha-2 (e.g. `"PK"`, `"AE"`, `"US"`).
  - `fullName` (or `givenName` + `familyName`).
  - `phone` OR `email` (at least one required).
  - `password`: Minimum 8 characters, hashed with Bcrypt (12 rounds).
- **Dynamic National ID Validation & Hashing**:
  - **Pakistani Citizens (`PK`)**: Validates regex `/^\d{5}-?\d{7}-?\d{1}$/`. Hashed using HMAC-SHA256 (`CNIC_HMAC_SECRET`) and saved in `patient_identifiers` (`system = "PK-CNIC"`, `id_type = "cnic_hash"`). Raw CNIC is never stored in plaintext.
  - **Foreign Nationals**: Stored as keyed hash with `system = "PASSPORT"` or `"NATIONAL-ID"`.
- **Phone Normalization**: Numbers are normalized to E.164 (e.g., `03001234567` $\rightarrow$ `+923001234567`) and saved in `patient_identifiers` (`system = "PHONE"`, `id_type = "phone"`).
- **Practitioner Attributes**: Stores `registration_country` (default `"PK"`), `verified: false`, and `verification_status: "pending"` for administrative review.

### 5.3 Role Linking During Signup
If an existing active patient registers as a practitioner (or vice versa):
1. Detects existing email/phone.
2. Verifies incoming password against existing `password_hash`.
3. In a single transaction, creates the new profile and links it to the existing `user_id`.
4. Returns `roles: ["patient", "practitioner"]` without rejecting with a conflict error.

### 5.4 Token Lifecycle & Security
- **Access Token**: Short-lived (15 minutes), payload includes `{ sub, roles, role, email, phone }`.
- **Refresh Token Rotation**: Long-lived (7 days), stored as SHA-256 hash in `refresh_tokens`.
- **Stolen Token Replay Detection**: Every refresh token belongs to a `family_id`. If a revoked token is presented again, the entire lineage is revoked immediately, terminating all sessions.
- **Enumeration-Safe Password Reset**: `POST /v1/auth/forgot-password` returns the same `200 OK` message whether the email/phone exists or not.
- **Brute-Force Lockout**: 5 failed login attempts locks the account for 15 minutes.

---

## 6. API Summary Reference

| Method | Endpoint | Auth | Purpose |
|---|---|---|---|
| `POST` | `/v1/auth/register/patient` | None | Register patient account & dispatch OTP |
| `POST` | `/v1/auth/register/practitioner` | None | Register practitioner account & dispatch OTP |
| `POST` | `/v1/auth/verify-otp` | None | Verify 6-digit OTP to activate account or approve password reset |
| `POST` | `/v1/auth/login` | None | Authenticate with email/phone & password (returns tokens & profile) |
| `GET`  | `/v1/auth/me` | Bearer | Retrieve profile of authenticated user (returns `roles: string[]`) |
| `POST` | `/v1/auth/forgot-password` | None | Request password reset 6-digit OTP code |
| `POST` | `/v1/auth/reset-password` | None | Reset password using verified OTP code |
| `POST` | `/v1/auth/refresh` | None | Rotate refresh token for a new token pair |
| `POST` | `/v1/auth/logout` | Bearer | Revoke refresh token and terminate session |
| `GET`  | `/v1/health` | None | System probe checking DB and AI microservice |

---

## 7. Current Testing & Quality Assurance Status

### 7.1 Automated Test Execution Results

```
========================= TEST SUITES SUMMARY =========================
Unit Tests (npm test):
  Test Suites: 9 passed, 9 total
  Tests:       32 passed, 32 total
  Duration:    ~12s

E2E Integration Tests (npm run test:e2e):
  Test Suites: 2 passed, 2 of 2 active suites
  Tests:       15 passed, 15 total
  Duration:    ~24s (Executed against live Neon PostgreSQL)
========================================================================
```

### 7.2 What the Tests Cover
- **Authentication E2E**: Patient registration with PK CNIC format validation, HMAC hash storage, E.164 phone normalization, OTP generation, OTP verification, login with email and phone, Bearer token access to `/auth/me`, password reset, token rotation, replay attack detection, dual-role linking, and logout.
- **Controllers & Services**: Error filters (`GlobalExceptionFilter`), database service (`PrismaService`), and all domain controller skeletons.
- **Linter & Compiler**:
  - `npm run lint`: `0 warnings, 0 errors`
  - `npm run build`: `0 errors` (Clean NestJS build to `dist/`)

---

## 8. CI/CD & Deployment State

The repository includes two automated GitHub Actions pipelines in `.github/workflows/`:

### 8.1 CI Pipeline (`ci.yml`)
Runs on all branches on `push` and `pull_request`:
1. Launches PostgreSQL 16 container (`pgvector/pgvector:pg16`).
2. Installs dependencies (`npm ci`).
3. Generates Prisma client (`npx prisma generate`).
4. Runs ESLint (`npm run lint`).
5. Runs unit tests (`npm test`).
6. Applies migrations (`npx prisma migrate deploy`).
7. Compiles TypeScript (`npm run build`).
8. Runs E2E tests (`npm run test:e2e`).
9. Runs Python AI checks (`ruff check`, `pytest`).
10. Validates multi-stage Docker builds.

### 8.2 CD Pipeline (`deploy.yml`)
Runs on merge to `main` or release tag (`v*`):
1. Executes complete test verification gates.
2. Builds multi-stage production Docker image.
3. Publishes image to GitHub Container Registry (`ghcr.io/<org>/backend:latest`).
4. Dispatches deployment webhook (when `DEPLOY_WEBHOOK_URL` secret is configured).

### 8.3 Production Dockerfile
- 3-stage minimal Alpine build (`deps` $\rightarrow$ `build` $\rightarrow$ `runtime`).
- Executes under unprivileged system user `node:node`.
- Built-in `HEALTHCHECK` probing `GET /v1/health` every 30 seconds.
- Startup command: `npx prisma migrate deploy && node dist/main`.

---

## 9. Current Project State: Implemented vs. Next Steps

### ✅ Fully Implemented, Tested & Verified
- Modular monolith scaffolding and strict 4-tier layer enforcement.
- Complete 42-table Prisma schema with composite scoping, vector indexes, check constraints, and RLS.
- Database migrations with Neon PostgreSQL connection pooling.
- Dual-role authentication system with dynamic role derivation (`patient`, `practitioner`, or both).
- Nationality-based registration (ISO 3166-1 alpha-2, PK CNIC validation, HMAC-SHA256 hashing, passport support).
- E.164 phone normalization and automatic phone identifier storage.
- Intelligent missing role linking without account conflicts.
- User Blocking & Suspension Mechanism (`active`, `pending`, `suspended`, `blocked`) with refresh token revocation.
- Master Super Admin & Multi-Admin Privileged RBAC (`super_admin`, `verification_admin`, `support_admin`, `compliance_admin`, `api_control_admin`).
- Dynamic Feature Flags & API Control System (`system_feature_flags` table + `FeatureFlagsGuard` returning 503).
- Append-Only Audit Logging writing to PostgreSQL `audit_log` with trigger protection.
- Complete `/v1/admin/*` administrative management endpoints.
- Healthcare Organization (Hospital / Clinic / Laboratory) Registration with multi-admin review (`POST /v1/organizations/register`).
- Organization membership management (`owner`, `admin`, `staff`) with memberships returned on login and `/auth/me`.
- OAuth2 Client Credentials grant for system-to-system EHR/FHIR integration (`POST /v1/auth/client-credentials`).
- Automated 1-person individual clinic practice creation for independent doctors satisfying the universal organization rule.
- Token family rotation with stolen token replay protection.
- Global exception filter, structured Pino logging, request ID tracing.
- Interactive Swagger documentation at `/v1/docs`.
- Complete unit and E2E test suites with 100% passing results across all modules.
- Automated CI and CD GitHub Actions workflows.

---

## 10. Admin, Feature Flags & User Control System Architecture

### 10.1 User Blocking & Suspension
- **Status Lifecycle**: `pending` $\rightarrow$ `active` $\leftrightarrow$ `suspended` / `blocked`.
- **Administrative Fields**: `blockedReason`, `blockedAt`, `blockedBy` (FK $\rightarrow$ `User`).
- **Token Invalidation**: Immediate revocation of all active refresh tokens for the blocked/suspended user.
- **Login Defense**: Rejection at both `POST /v1/auth/login` and JWT verification stage with clear reason.

### 10.2 Multi-Admin System & RBAC
- **Admin Roles**:
  - `super_admin`: Full system authority, administrative user CRUD, privilege assignment, safe-guarded against self-deletion or removing the last active super admin.
  - `verification_admin`: Practitioner clinical license verification and approval.
  - `support_admin`: User status management (block/suspend/activate), token revocation.
  - `compliance_admin`: Access and export immutable audit logs.
  - `api_control_admin`: Dynamic feature flag enabling/disabling.
- **Admin Identity**: `admin_profiles` table linked 1:1 with `users`, carrying an array of `AdminRole` enums and `isSuperAdmin` boolean flag.

### 10.3 Dynamic Feature Flags & API Interception
- **Database Table**: `system_feature_flags` (`key`, `isEnabled`, `disabledReason`, `disabledBy`, `disabledAt`).
- **In-Memory Cache**: Zero-latency lookup with automated fallback to database.
- **Guard Interception**: `@RequireFeatureFlag('flag.key')` paired with `FeatureFlagsGuard` automatically returns `503 Service Unavailable` with maintenance reason.
- **Core Controlled Flags**:
  - `auth.register.patient`
  - `auth.register.practitioner`
  - `auth.login`
  - `auth.forgot_password`
  - `appointments.create`
  - `phr.document_upload`

### 10.4 Administrative Endpoints (`/v1/admin/*`)
| Method | Route | Required Roles | Description |
|---|---|---|---|
| `GET` | `/v1/admin/users` | `super_admin`, `support_admin` | Paginated user directory with role and status search |
| `GET` | `/v1/admin/users/:id` | `super_admin`, `support_admin` | Complete user profile, roles, and block history |
| `PATCH` | `/v1/admin/users/:id/status` | `super_admin`, `support_admin` | Block, suspend, or re-activate user |
| `POST` | `/v1/admin/users/:id/revoke-tokens` | `super_admin`, `support_admin` | Invalidate all active refresh tokens for user |
| `GET` | `/v1/admin/admins` | `super_admin` | List all system administrators |
| `POST` | `/v1/admin/admins` | `super_admin` | Create new privileged admin account |
| `PATCH` | `/v1/admin/admins/:id` | `super_admin` | Update admin roles, privileges, or department |
| `DELETE` | `/v1/admin/admins/:id` | `super_admin` | Delete admin account (with last super admin protection) |
| `GET` | `/v1/admin/feature-flags` | `super_admin`, `api_control_admin` | List all system feature flags |
| `PATCH` | `/v1/admin/feature-flags/:key` | `super_admin`, `api_control_admin` | Enable or disable feature flag / API |
| `GET` | `/v1/admin/audit-logs` | `super_admin`, `compliance_admin` | Filter immutable audit logs |

---

## 11. Backend Validation Architecture & Frontend Specifications

### 11.1 Custom Class-Validator Pipeline
- **`@IsStrongPassword()`**: Enforces production-grade password complexity (min 8 characters, at least 1 uppercase letter, 1 lowercase letter, 1 digit, and 1 special symbol).
- **`@RequireAtLeastOne(fields: string[])`**: Enforces cross-field presence (guarantees either `email` or `phone` is provided, and either `fullName` or `givenName` is provided).
- **`@IsPastDate(maxYears?: number)`**: Validates ISO dates strictly in the past with realistic human lifespan bounds ($\le 125$ years).
- **`ParseUUIDPipe({ version: '4' })`**: Enforced on all administrative URL `:id` parameters to prevent malformed queries from hitting database services.
- **Conditional Field Enforcement (`@ValidateIf`)**: Requires `reason` (min 5 chars) when blocking/suspending an account or when disabling a feature flag.

### 11.2 Frontend Specifications
Complete validation matrix, field-by-field rules, and copy-paste ready **Next.js (Zod)** and **Flutter (Dart)** validation code is maintained at:
👉 **[Frontend Validation Specification](./Validation/WEB_AND_APP_VALIDATION_SPECIFICATION.md)**

---

## 12. Organizations & OAuth2 API Clients System Architecture

### 12.1 Organization Registration & Verification Lifecycle
- **Public Registration**: `POST /v1/organizations/register` accepts organization details (`name`, `type_code`: `hospital | clinic | laboratory | other`, `official_email`, `phone`, `address`, `registration_number`) and organization administrator details (`admin_full_name`, `admin_email`, `admin_phone`, `admin_password`, `nationality_code`).
- **Initial State**: Organization is created with `status: 'pending'` and admin user is created with `role: 'org_staff'` and `status: 'pending_verification'`.
- **Ownership Linking**: The administrator is linked in `organization_members` with `staffRole: 'owner'` and `status: 'active'`.
- **OTP Verification**: A 6-digit OTP is generated and dispatched via the existing verification system.
- **Platform Admin Gate**: The organization cannot create API clients or operate clinically until reviewed and approved (`status: 'verified'`) by an authorized platform administrator (`super_admin` or `verification_admin`).

### 12.2 Organization Memberships
- **Multi-Tenant Memberships**: A single user account can hold active memberships across multiple healthcare facilities with distinct staff roles (`owner`, `admin`, `staff`).
- **Profile & Login Synchronization**: `POST /v1/auth/login` and `GET /v1/auth/me` return user organization memberships in the payload:
  ```json
  {
    "user": {
      "id": "...",
      "roles": ["practitioner", "org_staff", "org_owner"],
      "organizations": [
        {
          "id": "32f6a77c-f791-42a9-a357-71ed30b22ce4",
          "name": "Shifa International Hospital",
          "typeCode": "hospital",
          "role": "owner",
          "status": "verified"
        }
      ]
    }
  }
  ```

### 12.3 OAuth2 Client Credentials & System Integrations
- **API Client Creation**: `POST /v1/organizations/me/api-clients` allows organization `owner` and `admin` members to generate secure machine-to-machine credentials for EHR, LIS, and HL7 FHIR integrations.
- **Single Secret Exposure**: Returns raw `clientSecret` (`hd_sec_...`) once upon generation; stores only the `bcrypt` hash (`secret_hash`) in the database.
- **Machine-to-Machine Grant**: `POST /v1/auth/client-credentials` exchanges `clientId` and `clientSecret` for an access token scoped for machine operations (`token_type: 'Bearer'`, valid 1 hour, verified organization guard).
- **Audit Tracking**: All client creation, revocation, and token grants are written to the append-only `audit_log` with actor tracking.

### 12.4 Independent Doctor Automatic One-Person Practice
- **Universal Organization Rule**: "Every clinical record belongs to an organization."
- **Automatic Scaffolding**: When a practitioner registers independently (not under an existing hospital), the system automatically provisions:
  1. An individual clinic organization: `isIndividual: true`, `typeCode: 'clinic'`, `status: 'verified'`, named `Dr. <GivenName> <FamilyName> Practice`.
  2. An `organization_members` link as `staffRole: 'owner'`.
  3. A `practitioner_roles` entry binding the doctor's clinical category to their individual practice.

### 12.5 Organization & API Client Endpoints Summary
| Method | Route | Access Control | Description |
|---|---|---|---|
| `POST` | `/v1/organizations/register` | Public (Feature Flag: `organizations.register`) | Register healthcare facility & admin |
| `GET` | `/v1/organizations/me/api-clients` | JWT (`owner`, `admin`, `staff`) | List facility API clients (secrets masked) |
| `POST` | `/v1/organizations/me/api-clients` | JWT (`owner`, `admin`) | Create OAuth2 API client credentials |
| `DELETE` | `/v1/organizations/me/api-clients/:id` | JWT (`owner`, `admin`) | Revoke facility API client credential |
| `POST` | `/v1/auth/client-credentials` | Public (Client Credentials) | Exchange credentials for FHIR/EHR token |
| `GET` | `/v1/admin/organizations` | `super_admin`, `verification_admin` | List facilities with status & search filters |
| `GET` | `/v1/admin/organizations/:id` | `super_admin`, `verification_admin` | Inspect full facility details, members, & API clients |
| `PATCH` | `/v1/admin/organizations/:id/status` | `super_admin`, `verification_admin` | Approve (`verified`), `reject`, or `suspend` |

---

### 📋 Next Planned Modules for Implementation
1. **PHR Module (FHIR R4 CRUD)**:
   - CRUD endpoints for Patient demographics and medical history.
   - Clinical observation recording (vitals, blood pressure, lab reports).
   - Document upload to Cloudflare R2 with signed access URLs.
2. **Consent Module**:
   - Patient consent policies granting/revoking doctor access to specific clinical records.
   - Enforcement of consent filters in PHR queries.
3. **Appointments & Scheduling**:
   - Practitioner availability slot management (`availability_slots`).
   - Patient appointment booking, rescheduling, and status transitions (`appointments`).
4. **Mental Health Tracking**:
   - Daily mood and energy logging (`mood_entries`).
   - Psychometric screening assessment submission (PHQ-9, GAD-7) (`assessments`).
5. **AI Service Implementation (`ai-service/`)**:
   - RAG semantic search using 384-dimensional vector embeddings in `knowledge_chunks`.
   - Automated crisis triage signal extraction from patient check-in conversations.
