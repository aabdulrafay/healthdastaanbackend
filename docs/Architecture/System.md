# HealthDastaan System Architecture & Engineering Blueprint

> **Document Type**: System Architecture Specification & Engineering Blueprint  
> **Target System**: HealthDastaan Modular Monolith Backend (NestJS 10.4.15, Prisma ORM 6.3.0, PostgreSQL 16 on Neon, FastAPI AI Microservice)  
> **Standard Compliance**: HL7 FHIR Release 4, OWASP Top 10 API Security 2023, PMDC Regulatory Standards, Pakistani National Privacy (PECA 2016)  
> **Master Admin Testing Account**: `superadmin@healthdastaan.com` / `[REDACTED - Injected via TEST_ADMIN_PASSWORD]`

---

## 1. Executive Overview & Mission

HealthDastaan is a high-assurance digital healthcare platform engineered to provide:
1. **Interoperable Personal Health Records (PHR)** anchored in HL7 FHIR Release 4 clinical resources.
2. **Master Patient Identity Indexing** with cryptographic national identity deduplication (Pakistani CNIC HMAC-SHA256).
3. **Longitudinal Mental Health Tracking** incorporating psychometric screenings (PHQ-9, GAD-7) and therapeutic care planning.
4. **AI-Driven Clinical Recommendations** leveraging local Large Language Models (LLM) and 384-dimensional dense vector embeddings (`pgvector` with HNSW indexing).
5. **Multi-Tenant Healthcare Facility Governance** supporting hospitals, clinics, diagnostic laboratories, and independent doctor practices with machine-to-machine (M2M) OAuth2 integration.

The backend is architected as a **Modular Monolith** in TypeScript using **NestJS**, paired with an isolated **FastAPI AI Microservice** and hosted **Neon PostgreSQL 16** with database-enforced Row-Level Security (RLS).

---

## 2. Core Architectural Principles

```
                               ┌────────────────────────────────────────────────────────┐
                               │           ZERO-CLIENT-TRUST CORE PARADIGM              │
                               │  - All client inputs treated as hostile & unverified   │
                               │  - Complete server-side invariant enforcement          │
                               │  - Fail-closed execution by default                    │
                               └────────────────────────────────────────────────────────┘
```

### 2.1 Zero Client Trust (Mandatory Complete Backend Verification)
- **Principle**: The backend strictly assumes that all client environments (Flutter Android/iOS apps, Next.js web portals, third-party hospital systems) are completely untrusted.
- **Enforcement**:
  - Client-side validation in Flutter and Next.js is treated solely as an ergonomic user-experience enhancement.
  - The backend independently re-validates 100% of all DTO parameters, regex patterns, cross-field relationships, national identity formats, role permissions, and tenant boundaries.
  - No client-provided user identifier or role claim is ever accepted without cryptographic verification via server-signed JWTs or database session resolution.

### 2.2 Fail-Closed by Default
- If an authorization check, rate limit threshold, database query, foreign key validation, or encryption routine encounters an unexpected state or timeout, the transaction immediately terminates and returns an HTTP `400`, `401`, `403`, or `500` error envelope.
- Access is denied unless explicitly and positively granted.

### 2.3 Modular Monolith Layering & Isolation
Each domain module enforces a strict four-tier hierarchy:
1. **Guards & Interceptors**: Protocol enforcement, JWT claim extraction, rate limiting, and input normalization.
2. **Controllers**: HTTP routing, DTO validation via `ValidationPipe`, and Swagger contract mapping (strictly zero direct database queries).
3. **Services**: Pure business logic, transaction boundaries, audit logging dispatch, and cross-module coordination.
4. **Repositories**: Prisma ORM queries, database transaction management, and low-level SQL projections.

**Inter-Module Rule**: Modules coordinate exclusively by injecting exported domain **Services**. Cross-module database repository imports or direct table mutations across module boundaries are strictly prohibited.

### 2.4 Defense in Depth
Security is enforced in overlapping layers:
1. **Edge Network**: Cloudflare Proxy (DDoS protection, Web Application Firewall, Bot Fight Mode).
2. **HTTP Middleware**: Helmet (secure HTTP headers) and strict Cross-Origin Resource Sharing (CORS).
3. **API Gateway / Global Pipes**: NestJS `ValidationPipe` (whitelisting & forbidding unknown keys), `PayloadNormalizationInterceptor`.
4. **Traffic Rate Limiting**: `@nestjs/throttler` tiered rate limiting.
5. **Authentication & Authorization**: `JwtAuthGuard`, `RolesGuard`, and `FeatureFlagsGuard`.
6. **Data Access Layer**: Parameterized Prisma ORM queries preventing SQL injection.
7. **Database Engine**: PostgreSQL Row-Level Security (RLS) enforcing tenant and patient boundaries at the engine level.

### 2.5 Anti-Reconnaissance & Minimal Attack Surface
- **Error Sanitization**: Database driver errors, PostgreSQL internal codes, and stack traces are intercepted by `GlobalExceptionFilter` and mapped to generic error messages.
- **Swagger Production Disablement**: OpenAPI documentation at `/v1/docs` is automatically disabled in production environments (`NODE_ENV=production`) to prevent endpoint reconnaissance.
- **Timing Equalization**: Login attempts with non-existent accounts execute a dummy bcrypt hash comparison (`DUMMY_BCRYPT_HASH`) to prevent user enumeration attacks via timing analysis.

### 2.6 Algorithmic Efficiency & Concurrency Scalability (ADR-021)
- **Hot-Path Optimization**: Guards (roles, feature flags) operate in `O(1)` constant time using in-memory caches.
- **Query Parallelism**: Listing endpoints execute count and data fetches concurrently via `Promise.all`.
- **Memory Bounding**: All listing endpoints enforce mandatory pagination with a hard limit ceiling of `limit <= 100`.
- **Selective Projections**: Repositories use Prisma `select` projections and `_count` aggregates to avoid loading large relational trees into Node.js heap memory.

---

## 3. High-Level System Topology

```mermaid
flowchart TD
    subgraph Clients["Client Tier"]
        Mobile["Flutter Mobile App
(Patients & Doctors)"]
        Web["Next.js Web Client
(healthdastaan.com)"]
        AdminPortal["Next.js Admin Console
(admin.healthdastaan.com)"]
        HospitalEMR["External Hospital / Lab Systems
(OAuth2 M2M API Clients)"]
    end

    subgraph Edge["Edge & Security Tier"]
        Cloudflare["Cloudflare Edge Proxy & WAF
- SSL/TLS Termination (Strict HTTPS)
- DDoS & Bot Fight Mode
- Origin IP Concealment"]
    end

    subgraph Application["Core Application Tier (Port 3000)"]
        NestJS["HealthDastaan Modular Monolith (NestJS 10.4.15)
- Global Prefix: /v1
- Helmet & CORS Boundaries
- Global ValidationPipe (Strict Whitelist)
- Multi-Tier ThrottlerGuard
- In-Memory Feature Flags Cache (O(1))
- Structured Logging via Pino"]
    end

    subgraph AIService["AI & Analytics Tier (Port 8000)"]
        FastAPI["FastAPI AI Microservice
- Private Network Isolation
- Semantic Search & RAG
- SentenceTransformers (384-dim)
- Ollama Local LLM (llama3.2)"]
    end

    subgraph StorageTier["Persistence & Infrastructure Tier"]
        NeonDB[("Neon PostgreSQL 16
- pgcrypto (UUID & Hashing)
- pgvector (Vector Cosine Indexes)
- Row-Level Security (RLS)
- 44 Relational Tables
- Immutable Audit Triggers")]
        R2[("Cloudflare R2 / AWS S3
- Encrypted Clinical File Storage
- PDF Lab Reports, Medical Imaging
- Pre-signed Temporary Download URLs")]
    end

    Mobile -->|HTTPS| Cloudflare
    Web -->|HTTPS| Cloudflare
    AdminPortal -->|HTTPS| Cloudflare
    HospitalEMR -->|HTTPS / OAuth2| Cloudflare

    Cloudflare -->|HTTPS Reverse Proxy| NestJS
    NestJS -->|Internal HTTP / Private Net| FastAPI
    NestJS -->|Connection Pool (pgbouncer)| NeonDB
    NestJS -->|AWS S3 SDK| R2
    FastAPI -->|Direct Vector Queries| NeonDB
```

---

## 4. End-to-End Request Lifecycle & Pipeline Architecture

Every incoming HTTP request traverses an orchestrated sequence of NestJS filters, guards, pipes, and interceptors before reaching domain services:

```mermaid
sequenceDiagram
    autonumber
    actor Client as Client App (Flutter / Web)
    participant CF as Cloudflare WAF & Edge
    participant MW as RequestId & Helmet & CORS
    participant Throttle as ThrottlerGuard (Rate Limiter)
    participant Pipe as ValidationPipe & Normalization
    participant Guard as FeatureFlags & JWT & Roles Guards
    participant Controller as Domain Controller
    participant Service as Domain Service
    participant Repo as Domain Repository
    participant DB as Neon PostgreSQL (RLS)

    Client->>CF: HTTP Request (https://api.healthdastaan.com/v1/...)
    CF->>MW: Filter bots, terminate TLS, pass request
    MW->>MW: Assign X-Request-Id, apply Helmet security headers, check CORS origin
    MW->>Throttle: Forward to NestJS Pipeline
    Throttle->>Throttle: Evaluate IP request frequency (5 req/min auth, 100 req/min general)
    Throttle->>Pipe: Passed rate check
    Pipe->>Pipe: PayloadNormalizationInterceptor (strip blank optional fields)
    Pipe->>Pipe: ValidationPipe (whitelist: true, forbidNonWhitelisted: true)
    Pipe->>Guard: Strongly-typed validated DTO
    Guard->>Guard: FeatureFlagsGuard: Check in-memory flag status (O(1))
    Guard->>Guard: JwtAuthGuard: Validate Bearer token signature & user active status
    Guard->>Guard: RolesGuard: Check JWT role claims against required roles
    Guard->>Controller: Route to controller action
    Controller->>Service: Call service method with validated input
    Service->>Service: Enforce business logic & authorization rules
    Service->>Repo: Invoke database operation
    Repo->>DB: Execute parameterized Prisma query (scoped via transaction RLS)
    DB-->>Repo: Query result set
    Repo-->>Service: Return domain entities
    Service->>Service: Dispatch audit log (AuditService.log) if state mutated
    Service-->>Controller: Return response DTO
    Controller-->>MW: Format standard response envelope
    MW-->>Client: 200 OK / 201 Created with JSON envelope & X-Request-Id
```

---

## 5. Domain Modules & Subsystem Responsibilities

The HealthDastaan backend modular monolith comprises 11 decoupled domain modules:

| Module | Core Responsibility | Key Endpoints / Features | Database Tables Owned |
|---|---|---|---|
| **`AuthModule`** | Authentication, token rotation, registration, MFA, and OTP validation | `POST /v1/auth/register/patient`<br>`POST /v1/auth/register/practitioner`<br>`POST /v1/auth/login`<br>`POST /v1/auth/refresh`<br>`POST /v1/auth/logout`<br>`POST /v1/auth/forgot-password`<br>`POST /v1/auth/reset-password` | `users`, `refresh_tokens`, `verification_codes` |
| **`AdminModule`** | Master administrative control, user blocking, sub-admin delegation, audit inspection | `GET /v1/admin/users`<br>`PATCH /v1/admin/users/:id/status`<br>`POST /v1/admin/users/:id/revoke-tokens`<br>`POST /v1/admin/admins`<br>`GET /v1/admin/audit-logs` | `admin_profiles`, `users` (admin context) |
| **`OrganizationsModule`** | Healthcare facility onboarding, review, staff role binding, and M2M OAuth2 credentials | `POST /v1/organizations`<br>`GET /v1/organizations`<br>`PATCH /v1/organizations/:id/status`<br>`POST /v1/organizations/api-clients`<br>`POST /v1/auth/client-credentials` | `organizations`, `organization_members`, `api_clients` |
| **`PhrModule`** | Clinical Personal Health Records adhering to HL7 FHIR R4 | `GET /v1/phr/timeline`<br>`POST /v1/phr/documents` (with magic byte validation)<br>`GET /v1/phr/vitals`<br>`GET /v1/phr/medications`<br>`GET /v1/phr/allergies` | `patients`, `patient_identifiers`, `encounters`, `observations`, `conditions`, `medication_requests`, `medication_statements`, `allergy_intolerances`, `document_references`, `fhir_resources` |
| **`ConsentModule`** | Granular patient consent engine for cross-organizational and clinical record sharing | `POST /v1/consents`<br>`GET /v1/consents/me`<br>`POST /v1/consents/:id/withdraw`<br>`GET /v1/consents/received`<br>`GET /v1/access-log/me` | `consents`, `audit_log`, `patient_embeddings` |
| **`AppointmentsModule`** | Clinician scheduling, availability slots, teleconsultation bookings, and patient review | `GET /v1/appointments/slots`<br>`POST /v1/appointments/book`<br>`PATCH /v1/appointments/:id/cancel` | `practitioners`, `practitioner_roles`, `practitioner_credentials`, `availability_slots`, `appointments`, `ratings` |
| **`MentalHealthModule`** | Standardized psychometrics, mood journal, longitudinal care planning, and goal tracking | `POST /v1/mental-health/assessments` (PHQ-9, GAD-7)<br>`POST /v1/mental-health/mood`<br>`GET /v1/mental-health/care-plans` | `mood_entries`, `assessments`, `ai_conversations`, `care_plans`, `goals`, `recommendations`, `recommendation_feedback` |
| **`NotificationsModule`** | Multi-channel alert dispatch (SMS, Email, Push) and device registration | `POST /v1/notifications/device-tokens`<br>`GET /v1/notifications/history` | `device_tokens`, `reminders` |
| **`FeatureFlagsModule`** | Dynamic runtime feature gating and emergency kill-switches | `GET /v1/feature-flags`<br>`PATCH /v1/feature-flags/:key` | `system_feature_flags` |
| **`AuditModule`** | Regulatory immutable audit trail recording access and mutation events | `POST /v1/audit/log` (Internal)<br>`GET /v1/admin/audit-logs` | `audit_log` |
| **`HealthModule`** | Infrastructure probes for container orchestration and uptime probes | `GET /v1/health` (Liveness & Readiness probe) | Evaluates PostgreSQL connection and AI microservice ping |

---

## 6. Authentication & Session Security Architecture

HealthDastaan employs a **dual-token authentication lifecycle**:

```
       ┌───────────────────────────────┐        ┌───────────────────────────────┐
       │      Stateless Access Token   │        │     Stateful Refresh Token    │
       │  - Format: Signed JWT (HS256) │        │  - Format: Cryptographic Hex  │
       │  - Lifespan: 15 minutes       │        │  - Lifespan: 7 days           │
       │  - Validated: Memory (secret) │        │  - Validated: PostgreSQL DB   │
       │  - Contains: sub, roles, org  │        │  - Stored: SHA-256 hash       │
       └───────────────────────────────┘        └───────────────────────────────┘
```

### 6.1 Token Rotation & Replay Attack Defense
1. **Rotation**: When a client requests new tokens at `POST /v1/auth/refresh`, the submitted refresh token is marked `revokedAt = NOW()` and linked to the replacement token via `replacedById`.
2. **Replay Detection (Stolen Token Protection)**:
   - If an already-revoked refresh token is presented, the system detects a token replay attack.
   - The backend immediately executes `revokeTokenFamily(existingToken.familyId)`, revoking **all active sessions in that family tree**.
   - The user is forced to re-authenticate from scratch on all devices.

### 6.2 Instant Account Suspension Cutoff
- Access tokens are stateless, but on every authenticated request, `JwtStrategy.validate()` looks up `user.status` in PostgreSQL.
- If a user's status is changed to `suspended`, `blocked`, or `locked` by an administrator, the request is immediately rejected with `401 Unauthorized`, terminating access **instantly without waiting for the 15-minute JWT to expire**.

### 6.3 National Identity Privacy (Pakistani CNIC Protection)
- Pakistani CNIC numbers (e.g. `42101-1234567-1`) are classified as highly sensitive PII.
- Plaintext CNIC numbers are **never stored** in the database.
- The backend normalizes the 13-digit CNIC and computes a deterministic HMAC-SHA256 hash using a server-side secret pepper (`CNIC_HMAC_SECRET`):
  ```typescript
  const cnicHash = crypto.createHmac('sha256', cnicHmacSecret).update(normalizedCnic).digest('hex');
  ```
- The resulting hash is stored in `patient_identifiers` under `identifier_type = 'cnic_hash'`, allowing exact-match deduplication while preventing rainbow table or bulk data leakage attacks.

---

## 7. Multi-Tenant Healthcare Facilities & Access Delegation

HealthDastaan supports multi-facility healthcare institutions:

```mermaid
erDiagram
    organizations ||--o{ organization_members : employs
    organizations ||--o{ api_clients : authorizes
    organizations ||--o{ practitioner_roles : contracts
    users ||--o{ organization_members : joins
```

1. **Organization Verification Lifecycle**:
   - Statuses: `pending`, `verified`, `suspended`, `rejected`.
   - Only organizations in `verified` status are permitted to issue prescriptions, register clinical encounters, or create API clients.
2. **Staff Role Binding**:
   - Members are bound via `organization_members` with roles: `owner`, `admin`, `staff`.
3. **Machine-to-Machine OAuth2 API Clients**:
   - Hospital IT systems register API clients via `POST /v1/organizations/api-clients`.
   - The backend generates a public `clientId` (`hd_live_...`) and high-entropy `clientSecret` (`hd_sec_...`).
   - The secret is displayed **only once** to the administrator and stored in the database exclusively as a Bcrypt hash (`secretHash`).
   - External servers authenticate via `POST /v1/auth/client-credentials` receiving scoped access tokens for automated FHIR data sync.

---

## 8. Clinical Interoperability & HL7 FHIR Release 4

HealthDastaan's clinical model mirrors the official HL7 FHIR R4 schema:

```
  [FHIR Encounter] ────────────► Clinical Encounter (ambulatory, virtual, inpatient)
         │
         ├──► [FHIR Observation] ────► LOINC Vitals & Laboratory Components
         ├──► [FHIR Condition] ──────► ICD-10 Diagnostic Problem Lists
         ├──► [FHIR MedicationRequest]► Practitioner Prescriptions
         └──► [FHIR DocumentReference]► Lab Reports & Diagnostic Imaging (R2)
```

1. **Patient Master Identity Index**:
   - Master `patients` record stores demographic core.
   - Linked `patient_identifiers` track hospital-specific MRNs, CNIC hashes, and external FHIR IDs.
   - Merges and deduplication are tracked immutably in `patient_merge_history`.
2. **Standardized Clinical Vocabularies**:
   - **LOINC**: Laboratory observations, vitals, psychometric items (e.g. `44249-1` for PHQ-9 score).
   - **ICD-10**: Clinical conditions, diagnostic categories.
   - **UCUM**: Standardized units of measurement (`mg/dL`, `mmHg`, `beats/minute`).

---

## 9. AI Microservice & Semantic RAG Architecture

The AI tier operates as an isolated FastAPI microservice:

1. **Network Boundary**:
   - The AI microservice listens on port 8000 and is **not exposed to the public internet**. Only the NestJS backend and internal container networks can communicate with it.
2. **Knowledge Retrieval (RAG)**:
   - Medical and psychoeducational literature is chunked and embedded using `nomic-embed-text` into 384-dimensional dense vectors.
   - Embeddings are indexed in PostgreSQL using `pgvector` with Hierarchical Navigable Small World (HNSW) cosine distance indexes (`vector_cosine_ops`).
3. **Local LLM Inference**:
   - Local LLM inference runs via **Ollama** (`llama3.2`), ensuring sensitive patient psychiatric dialogues and clinical notes never leave the private infrastructure to third-party proprietary APIs.

---

## 10. Observability, Logging & Regulatory Audit Trail

### 10.1 Structured Logging (Pino)
- The backend uses `nestjs-pino` for high-performance JSON structured logging.
- **Sanitization (ADR-BE-012)**: `SanitizeLogInterceptor` and Pino serializers automatically redact sensitive authorization headers, bearer tokens, passwords, CNIC numbers, and request/response bodies from application logs.

### 10.2 Immutable Audit Trail (PECA 2016 & PMDC Compliant)
- All security-relevant actions (authentication, credential rotation, organization status changes, user blocking, consent grants, clinical data export) are logged to `audit_log`.
- **Database Trigger Enforcement**:
  - The PostgreSQL trigger `audit_log_prevent_mutation` intercepts `BEFORE UPDATE OR DELETE` on `audit_log` and throws a PL/pgSQL exception:
    ```sql
    RAISE EXCEPTION 'Audit log entries are immutable and cannot be updated or deleted.';
    ```
  - Audit records cannot be modified or deleted even by application superusers.

---

## 11. Production Hardening & Deployment Architecture

### 11.1 Containerization
- **Base Image**: Multi-stage Docker build utilizing `node:20-alpine`.
- **Unprivileged Execution**: The application runs under an unprivileged user (`USER node`), preventing container breakout vulnerabilities.
- **Production Asset Stripping**: Development dependencies, source TypeScript files, and test suites are stripped from the final production container layer.

### 11.2 CI/CD & DevSecOps Automation (Modular Single-Responsibility Pipelines)
- **GitHub Actions Workflows**:
  - **`backend-ci.yml`**: Automates NestJS Backend checks: linting (`npm run lint`), unit tests (`npm test`), database migration tests (`prisma migrate deploy`), TypeScript compilation (`npm run build`), and E2E integration tests against PostgreSQL (`npm run test:e2e`).
  - **`ai-service-ci.yml`**: Automates Python 3.12 AI microservice checks: Ruff linter (`ruff check`) and test suite (`pytest`).
  - **`docker-build.yml`**: Verifies container buildability for both Backend and AI service images on every push and pull request.
  - **`secret-scan.yml`**: Gitleaks secret and credential leak detection across commit history.
  - **`codeql.yml`**: GitHub CodeQL Static Application Security Testing (SAST) for TypeScript/JavaScript and Python scanning for OWASP Top 10 vulnerabilities.
  - **`dependency-audit.yml`**: Automated dependency security audits (`npm audit --audit-level=critical` and Python `pip-audit`).
  - **`container-scan.yml`**: Container vulnerability scanner using AquaSecurity Trivy for OS and dependency CVEs.
  - **`deploy.yml`**: Deploys verified production containers to GitHub Container Registry (GHCR) upon release tags or merges to `main`.
