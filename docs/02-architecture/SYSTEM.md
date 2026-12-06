# System Architecture

> **Status:** Current · **Last updated:** 2026-12-05 · **Owner:** Abdul Rafay · **Source of truth for:** Modular monolith architecture, system topology, request lifecycle, domain module inventory, and transactional email triggers

---

## 1. Executive Overview

HealthDastaan Backend is a **Modular Monolith** built in TypeScript with **NestJS 10.4.15**, **Prisma 6.3.0**, and **PostgreSQL 16** (with `pgvector` and `pgcrypto`), paired with an isolated internal **Python 3.12 FastAPI AI microservice** (`ai-service/`) and an external **HAPI FHIR R4** server reachable exclusively by the backend.

Core architectural tenets:
- **Zero Client Trust**: All client surfaces (`healthdastaanmobileapp`, `healthdastaanweb`, `healthdastaanadmin`, external M2M systems) are treated as untrusted. Identity, roles, approval status, consent checks, and calculations are resolved server-side.
- **Fail-Closed by Default**: Missing auth, unapproved practitioner/organization status, missing consent, or missing database RLS context immediately denies access.
- **4-Tier Unidirectional Layering**: `Guards / Interceptors → Controller → Service → Repository`. Inter-module communication happens **only via exported Services**, never across foreign repositories.
- **Anti-Reconnaissance**: `GlobalExceptionFilter` masks internal errors in production; Swagger UI (`/v1/docs`) is disabled when `NODE_ENV=production` unless `ENABLE_SWAGGER=true`; login applies constant-time dummy bcrypt hashing (`DUMMY_BCRYPT_HASH`) to resist enumeration.

---

## 2. System Topology

```mermaid
flowchart TD
    subgraph Clients["Client Applications"]
        Mobile["Flutter Mobile App\n(Patient & Doctor)"]
        Web["Next.js Web Portal\n(healthdastaan.com: /doctor, /org)\nServer-Side BFF + HttpOnly Cookies"]
        Admin["Next.js Admin Console\n(admin.healthdastaan.com)\nServer-Side BFF + HttpOnly Cookies"]
        M2M["External Hospital EHR / LIS\n(OAuth2 client_credentials)"]
    end

    subgraph Edge["Edge Layer"]
        Cloudflare["Cloudflare Proxy / TLS / WAF"]
    end

    subgraph Backend["HealthDastaan Backend (NestJS 10, Port 3000, Prefix /v1)"]
        API["Controllers, Guards, Pipes, Interceptors\nServices & Repositories (withContext RLS)"]
        Outbox["FHIR Sync Outbox Worker\n(15s interval, non-test env)"]
    end

    subgraph External["Persistence & Downstream Services"]
        PG[("PostgreSQL 16 (Neon / pgvector)\n48 Models, 54 Enums\nFail-Closed RLS + Triggers")]
        R2[("Cloudflare R2 / MinIO\nS3-Compatible Object Storage")]
        Resend["Resend REST API\n(Email + simulation fallback)"]
        HAPI["HAPI FHIR R4 Server\n(fhir.healthdastaan.com)\nBackend-Only Boundary"]
        AI["Private FastAPI AI Service\n(Docker network port 8000)\n/health probe (AI RAG planned)"]
    end

    Mobile -->|HTTPS| Cloudflare
    Web -->|Server-to-Server BFF| Cloudflare
    Admin -->|Server-to-Server BFF| Cloudflare
    M2M -->|HTTPS Bearer JWT| Cloudflare
    Cloudflare --> API
    API -->|DATABASE_URL_APP NOBYPASSRLS| PG
    API -->|AWS S3 SDK| R2
    API -->|Non-blocking HTTPS| Resend
    API -->|Internal HTTP| AI
    Outbox -->|PUT /ResourceType/id| HAPI
```

---

## 3. HTTP Request Lifecycle

```mermaid
sequenceDiagram
    autonumber
    actor Client as Client / BFF
    participant MW as RequestId + Helmet + CORS
    participant Throttler as ThrottlerGuard
    participant Pipe as PayloadNormalization + ValidationPipe
    participant Guard as FeatureFlags + JwtAuth + Roles
    participant Ctrl as Controller
    participant Svc as Domain Service
    participant Repo as Repository (Prisma.withContext)
    participant DB as PostgreSQL 16 (RLS)

    Client->>MW: HTTPS Request (/v1/...)
    MW->>Throttler: Assign x-request-id, apply Helmet & CORS
    Throttler->>Pipe: Enforce IP rate limits (100/60s default; stricter on auth)
    Pipe->>Guard: Strip unknown keys (whitelist + forbidNonWhitelisted)
    Guard->>Guard: FeatureFlagsGuard (O(1) 30s cache)
    Guard->>Guard: JwtAuthGuard (verify JWT + DB status + session fid)
    Guard->>Guard: RolesGuard (verify real UserRole / AdminRole / org_*)
    Guard->>Ctrl: Dispatch validated DTO + AuthenticatedUser
    Ctrl->>Svc: Execute domain workflow
    Svc->>Repo: Run inside withContext(DbContext)
    Repo->>DB: SET LOCAL app.* session vars + parameterized SQL
    DB-->>Repo: RLS-filtered result
    Repo-->>Svc: Domain data
    Svc-->>Ctrl: Response DTO / FHIR JSON
    Ctrl-->>Client: { success, data, meta?, requestId } or ErrorResponseDto
```

---

## 4. Domain Modules Inventory (`src/modules/`)

| Module | Status | Core Responsibility | Key Routes / Entrypoints | Owned Tables |
|---|---|---|---|---|
| **`HealthModule`** | Live | Liveness & readiness probes (DB, AI service, HAPI FHIR) | `GET /v1/health`, `GET /v1/health/ready` | — |
| **`AuthModule`** | Live *(Admin MFA pending)* | OTP-first registration (`pending_registrations`), dual-role linking, login (email/phone/CNIC), refresh family rotation, logout, OAuth2 M2M | `/v1/auth/*` (13 routes) | `users`, `pending_registrations`, `refresh_tokens`, `verification_codes` |
| **`PhrModule`** | Live | Patient-owned PHR CRUD, identifiers, emergency contacts, R2 document upload with magic-byte check, automatic FHIR outbox enqueue | `/v1/phr/*` (36 routes) | `patients`, `patient_identifiers`, `patient_contacts`, `encounters`, `observations`, `conditions`, `medication_requests`, `medication_statements`, `allergy_intolerances`, `document_references` |
| **`SharedModule`** | Live | Consent-gated clinical reads & writes (`read` / `write` `ConsentAccessType`) for practitioners and verified orgs | `/v1/shared/patients/*` (9 routes) | Reads/writes PHR tables via `PhrRepository` + `ConsentService` |
| **`ConsentModule`** | Live | Granular patient consent grant/withdraw, polymorphic grantee, hourly/scheduled expiration task, patient access log | `/v1/consents/*`, `/v1/access-log/me` (5 routes) | `consents` |
| **`FhirModule`** | Live *(Inbound planned)* | Dynamic FHIR R4 mapping (8 resources), `$everything` export, single resource read, `fhir_sync_outbox` worker (`15s`) pushing to HAPI FHIR | `/v1/fhir/*` (4 routes) | `fhir_resources`, `fhir_sync_outbox` |
| **`IdentityModule`** | Live | Deterministic MPI duplicate detection (`0–100` score), review tasks, transactional merge, full undo, mislinked record move | `/v1/identity/*` (9 routes) | `identity_review_tasks`, `patient_merge_history` |
| **`OrganizationsModule`** | Live *(OTP-first pending)* | Facility registration, M2M OAuth2 `api_clients` CRUD | `/v1/organizations/*` (4 routes) | `organizations`, `organization_members`, `api_clients` |
| **`PractitionersModule`** | Live | Approved practitioner self-profile edit (`bio`, `qualification`, `languages`, `serviceMode`, `fee`) & public practitioner directory | `/v1/practitioners/me`, `/v1/directory/practitioners*` (4 routes) | `practitioners`, `practitioner_roles` |
| **`AdminModule`** | Live *(MFA gate pending)* | User status management, token revocation, sub-admin CRUD, practitioner/org verification, feature flags, audit log queries | `/v1/admin/*` (20 routes) | `admin_profiles`, `practitioner_credentials`, `system_feature_flags` |
| **`AuditModule`** | Live | Append-only regulatory audit writes (`audit_log`) | Internal `AuditService.log()` | `audit_log` |
| **`FeatureFlagsModule`** | Live | 9 seeded runtime flags cached in memory (`30s` TTL), `503` maintenance guard | `@RequireFeatureFlag()` + `FeatureFlagsGuard` | `system_feature_flags` |
| **`MailModule`** | Live | Non-blocking transactional HTML emails via Resend API with simulation/log fallback when `EMAIL_API_KEY` is absent | Internal `MailService` | — |
| **`AppointmentsModule`** | **Planned (not implemented)** | Controller has 0 routes (`appointments`, `availability_slots`, `ratings` schema models exist) | Planned for `M7-1` | `availability_slots`, `appointments`, `ratings` |
| **`MentalHealthModule`** | **Planned (not implemented)** | Controller has 0 routes (psychometric & AI models exist in schema) | Planned for FYP-II | `mood_entries`, `assessments`, `ai_conversations`, `care_plans`, `goals`, `recommendations`, `recommendation_feedback`, `knowledge_chunks`, `patient_embeddings` |
| **`NotificationsModule`** | **Planned (not implemented)** | Controller has 0 routes (`device_tokens`, `reminders` models exist in schema) | Planned for FYP-II | `device_tokens`, `reminders` |

---

## 5. Transactional Email Subsystem (`MailModule`)

`MailService` (`src/modules/mail/mail.service.ts`) renders 6 HTML templates (`base.template.ts` + `otp`, `welcome`, `consent`, `organization`, `security-alert`, `password-changed`) and dispatches via Resend (`https://api.resend.com/emails`). Delivery errors are caught and logged without aborting database transactions. If `EMAIL_API_KEY` is omitted, `MailService` operates in non-blocking simulation/log mode.

| Trigger Event | Recipient | Template Helper | Purpose |
|---|---|---|---|
| Patient / Practitioner / Org Registration | Registrant | `sendOtpEmail` | 6-digit verification OTP (`10m` default expiry) |
| Dual-Role Linking (`POST /v1/auth/roles/practitioner`) | Existing user | `sendOtpEmail` | Verification OTP when applicable |
| Account Verification Success | Verified user | `sendWelcomeEmail` | Onboarding confirmation |
| Forgot Password (`POST /v1/auth/forgot-password`) | Account owner | `sendOtpEmail` | 6-digit password reset OTP |
| Password Changed / Reset | Account owner | `sendPasswordChangedEmail` | Security notice & session revocation alert |
| Consent Granted / Withdrawn | Patient / Grantee | `sendConsentNotification` | Notification of granted or revoked clinical access |
| Facility Registered / Status Updated | Org admin | `sendOrganizationStatusEmail` | Facility `pending`, `verified`, `suspended`, or `rejected` notice |
| Admin User Status Changed | Target user | `sendSecurityAlertEmail` | Account suspended, blocked, or reactivated alert |

The shared email template uses a responsive presentation table and system-font fallbacks. OTP messages place the six-digit code and expiry prominently in the body. Mail helpers provide a plain-text alternative alongside the HTML. Template changes and simulated delivery can be verified in the mail service tests without contacting Resend.
