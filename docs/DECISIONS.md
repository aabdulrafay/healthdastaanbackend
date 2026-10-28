# Architecture & Technical Decision Records (ADR)

This document tracks all foundational architecture and engineering decisions for the HealthDastaan backend.

---

## ADR-001: Package Manager Selection
- **Status**: Accepted
- **Context**: The project specification requires choosing either `pnpm` or `npm` and keeping it consistent across all configurations, Dockerfiles, and CI scripts.
- **Decision**: Selected `npm` as the canonical package manager.
- **Consequences**: Consistent across local development machines, Docker multi-stage builds, and GitHub Actions without requiring extra package manager installations or bootstrapping.

---

## ADR-002: Modular Monolith Layering & Inter-Module Communication
- **Status**: Accepted
- **Context**: HealthDastaan is a modular monolith comprising auth, phr, consent, appointments, mental-health, and notifications.
- **Decision**: Enforced a strict 4-tier layer within each module:
  1. Guards / Interceptors
  2. Controllers (request validation only)
  3. Services (business logic)
  4. Repositories (Prisma ORM only)
  Modules call other modules exclusively via exported domain Services, never through each other's database tables or repositories.
- **Consequences**: Guarantees boundary isolation and prevents tight coupling, allowing any module to be separated into a microservice in the future if required.

---

## ADR-003: Environment Variable Validation via Zod
- **Status**: Accepted
- **Context**: The application must refuse to start if any required environment variable is missing, without hardcoded fallback secrets.
- **Decision**: Used `zod` inside `@nestjs/config` validation function `validateEnv(config)`.
- **Consequences**: Full compile-time and runtime type safety; failed starts provide descriptive error messages indicating the missing or malformed keys.

---

## ADR-004: Unified Error Response Contract
- **Status**: Accepted
- **Context**: Frontends (Flutter and Next.js) require a single predictable error envelope for all HTTP errors.
- **Decision**: Implemented `GlobalExceptionFilter` returning:
  ```json
  {
    "statusCode": 404,
    "errorCode": "NOT_FOUND",
    "message": "Resource not found",
    "requestId": "123e4567-e89b-12d3-a456-426614174000"
  }
  ```
- **Consequences**: Eliminates discrepancies between built-in NestJS exceptions, Prisma errors, and custom exceptions.

---

## ADR-005: Global Versioning and Swagger Path
- **Status**: Accepted
- **Context**: Requirement specifies global prefix `/v1` using URI versioning and Swagger OpenAPI documentation served at `/v1/docs`.
- **Decision**: Configured `app.setGlobalPrefix('v1')` and mounted Swagger at `v1/docs`.
- **Consequences**: Endpoints are structured cleanly under `/v1/*`, and Swagger UI is accessible at `/v1/docs` (with OpenAPI JSON at `/v1/docs-json`).

---

## ADR-006: AI Service Network Isolation
- **Status**: Accepted
- **Context**: The Python FastAPI AI service performs sensitive crisis check, intake, and RAG recommendation tasks.
- **Decision**: The `ai-service` container is attached to `healthdastaan-net` without exposing ports on the host in `docker-compose.yml`. Clients can only interact with NestJS.
- **Consequences**: Enhances defense in depth; external access to AI models is strictly mediated by the NestJS backend.

---

## ADR-007: Database Extensions & RLS
- **Status**: Accepted
- **Context**: AI recommendation and secure hashing require `vector` (pgvector) and `pgcrypto`.
- **Decision**: Initial migration exclusively enables `vector` and `pgcrypto`. All future patient data tables must include `organization_id` and `patient_id` composite keys.
- **Consequences**: Clean separation between database capability bootstrapping and domain schema definition.

---

## ADR-008: System Organization for Patient-Entered Data
- **Status**: Accepted
- **Context**: Multi-tenant clinical tables require `organization_id` for tenant scoping and RLS isolation. Patient self-reported data (such as direct mobile app mood entries, symptom logs, lifestyle tracking, and patient medication statements) is not created within a physical healthcare facility or clinic.
- **Decision**: Created a reserved singleton system organization (`00000000-0000-4000-8000-000000000001`, "HealthDastaan Patient Self-Reported", `type_code = 'system'`, `is_system = true`). All patient-entered rows populate `organization_id` with this system UUID.
- **Consequences**: Preserves universal `organization_id NOT NULL` constraints across clinical and mental health tables, prevents nullable foreign keys, and satisfies tenant-based RLS queries uniformly.

---

## ADR-009: Patients as a Global Master Identity Table
- **Status**: Accepted
- **Context**: In healthcare ecosystems, a single patient may seek care at multiple hospitals, labs, and clinics, each assigning separate local Medical Record Numbers (MRNs). Storing patients scoped per organization causes severe identity fragmentation and prevents lifelong longitudinal records.
- **Decision**: Defined `patients` as a global master patient table without an `organization_id` column. Hospital-specific patient linkages and MRNs are stored in `patient_identifiers` with source `organization_id`. `patients.user_id` is nullable to allow hospital creation of records prior to mobile app onboarding.
- **Consequences**: Enables cross-institutional health record aggregation under a single master PHR identity while respecting multi-tenant boundaries via foreign identifiers and consent grants.

---

## ADR-010: Addition of Six Supporting Schema Tables
- **Status**: Accepted
- **Context**: Architecture Document v2.0 omitted specific implementation tables required for production-grade security, authentication token rotation, identity deduplication, credential verification, and mobile push notifications.
- **Decision**: Added 6 new tables:
  1. `refresh_tokens`: Secure token family rotation (`family_id`, `replaced_by_id`, `token_hash`) for stolen token reuse detection.
  2. `verification_codes`: Hashed OTP/verification tokens for email/SMS activation and password reset.
  3. `identity_review_tasks`: Explicit workflow tracking for duplicate patient identity matching, review, and resolution.
  4. `organization_members`: Role-based membership linking users to organizations with staff roles (`owner`, `admin`, `staff`).
  5. `practitioner_credentials`: Document audit and review storage for PMDC/licensing credentials stored on Cloudflare R2.
  6. `device_tokens`: Push notification registration tokens for FCM/APNS across Android, iOS, and Web.
- **Consequences**: Brings total schema table count to 42 without leaving functional gaps for subsequent modules.

---

## ADR-011: Vector Embedding Dimension Fixed to 384
- **Status**: Accepted
- **Context**: The AI service utilizes lightweight transformer models (`all-MiniLM-L6-v2` or BGE-small) for semantic similarity, RAG knowledge chunk retrieval, and patient condition embedding.
- **Decision**: Pinned vector dimension in `knowledge_chunks.embedding` and `patient_embeddings.embedding` to `vector(384)` with HNSW cosine distance indexes (`vector_cosine_ops`).
- **Consequences**: Optimal inference speed and minimal memory footprint on free/low-resource infrastructure while delivering high semantic retrieval accuracy for Urdu/English clinical summaries.

---

## ADR-012: Session-Variable Row-Level Security with Dedicated NOBYPASSRLS Role
- **Status**: Accepted
- **Context**: PostgreSQL RLS is required to enforce multi-tenant isolation. However, database owner roles (such as Neon's `neondb_owner`) have `BYPASSRLS` privileges by default, silently ignoring all security policies.
- **Decision**:
  1. Implemented transaction-local session variables (`set_config('app.org_id', ..., true)`, `app.patient_id`, `app.authorized_patient_ids`, `app.identity_correction`) evaluated by STABLE SQL helper functions.
  2. Created a dedicated application role `healthdastaan_app` with `NOBYPASSRLS` and `NOSUPERUSER` privileges.
  3. Enforced and forced RLS across all 23 patient/clinical tables, defaulting to fail-closed behavior when context variables are unset.
- **Consequences**: Guaranteed isolation at the database engine level, immune to ORM filtering bugs or developer omissions.

---

## ADR-013: Cloudflare R2 Object Storage for Document Storage Keys
- **Status**: Accepted
- **Context**: Architecture v2.0 referenced MinIO. Production deployment utilizes Cloudflare R2 S3-compatible storage for zero egress fees and high reliability.
- **Decision**: In `document_references` and `practitioner_credentials`, the column `file_key` exclusively stores the Cloudflare R2 object key (e.g., `documents/{patient_id}/{uuid}.pdf`), never full presigned URLs or raw binaries.
- **Consequences**: Decouples database state from storage CDN endpoints, supports rotating signed URLs, and reduces storage overhead in Postgres.

---

## ADR-014: Append-Only Triggers for Audit Log and Merge History
- **Status**: Accepted
- **Context**: Regulatory compliance and forensic auditability require that access logs (`audit_log`) and patient identity merge histories (`patient_merge_history`) can never be modified or erased, even by administrators or application bugs.
- **Decision**: Added PostgreSQL triggers raising PL/pgSQL exceptions on `BEFORE UPDATE OR DELETE` on both tables, and omitted `updated_at` timestamps from their schema definitions.
- **Consequences**: Tamper-proof historical integrity guaranteed at the relational engine level.

---

## ADR-015: Omission of Raw AI Chat Transcripts
- **Status**: Accepted
- **Context**: Storing raw unencrypted conversational chat logs between patients and the mental health chatbot poses immense privacy, legal, and compliance risks.
- **Decision**: Designed `ai_conversations` to store only structured extracted insights (`signals Json`), a clinician-safe abstract (`summary String?`), `crisis_flag Boolean`, and `language String?`. Raw verbatim chat transcripts are not stored in any column.
- **Consequences**: Minimizes blast radius of data exposure while preserving clinical utility and AI recommendation inputs.

---

## ADR-016: Dual Role Support & Nationality-Based Registration
- **Status**: Accepted
- **Context**: In healthcare ecosystems, a single individual frequently operates as both a Patient and a healthcare Practitioner. Forcing separate accounts or single-role constraints degrades user experience and creates duplicate identity records.
- **Decision**:
  1. Maintained `users` table as the central authentication identity directory with 0-to-1 relations to both `patients` and `practitioners`.
  2. Replaced scalar role assumptions with dynamic multi-role array derivation (`roles: string[]`) in JWT payload, `/v1/auth/me`, and login responses.
  3. Upgraded `RolesGuard` to evaluate `userRoles.some(r => requiredRoles.includes(r))` supporting multi-role access.
  4. Implemented dynamic national identifier hashing (`system: "PK-CNIC"` with keyed HMAC-SHA256 for Pakistani CNICs, `system: "PASSPORT"` for foreign nationals).
  5. Implemented intelligent missing role linking during registration, authenticating existing credentials and attaching the new profile without rejection.
- **Consequences**: Seamless dual-role capabilities without breaking existing single-role consumers.

---

## ADR-017: Multi-Admin Architecture & Granular Administrative Privileges
- **Status**: Accepted
- **Context**: A scalable health system requires tiered administrative privileges rather than a monolithic all-powerful admin account. Super administrators must manage staff without exposing full master access to support or verification teams.
- **Decision**:
  1. Created `AdminRole` enum (`super_admin`, `verification_admin`, `support_admin`, `compliance_admin`, `api_control_admin`).
  2. Implemented `admin_profiles` table carrying `roles AdminRole[]`, `isSuperAdmin Boolean`, `department`, and `assignedBy`.
  3. Restricted administrative user management (`POST /v1/admin/admins`, `PATCH`, `DELETE`) strictly to `super_admin`.
  4. Implemented protective guardrails prohibiting admins from deleting their own accounts and preventing the demotion or deletion of the last active Super Admin.
- **Consequences**: High-assurance administrative privilege segregation with automated fail-safes against lockout.

---

## ADR-018: Dynamic System Feature Flags with Zero-Latency In-Memory Cache
- **Status**: Accepted
- **Context**: In operational healthcare environments, critical APIs (e.g. registration, login, document upload) may need to be temporarily disabled during maintenance or incident response without redeploying code.
- **Decision**:
  1. Created `system_feature_flags` table with `key`, `isEnabled`, `disabledReason`, `disabledBy`, and `disabledAt`.
  2. Implemented `FeatureFlagsService` maintaining an in-memory cache synchronized with the database for zero-latency lookups on hot request paths.
  3. Implemented `@RequireFeatureFlag(key)` decorator and `FeatureFlagsGuard` returning `503 Service Unavailable` with maintenance details when disabled.
  4. Restricted flag mutation strictly to `super_admin` and `api_control_admin`.
- **Consequences**: Instantaneous API kill-switch and maintenance mode capability across all endpoints with zero cold-query database latency.

---

## ADR-019: User Account Blocking, Suspension & Immediate Session Revocation
- **Status**: Accepted
- **Context**: Accounts involved in terms violations, compromised credentials, or fraud must be blocked or suspended immediately, and all active sessions must be terminated.
- **Decision**:
  1. Expanded `UserStatus` enum with `pending` and `blocked` states.
  2. Added administrative block audit fields to `users` (`blockedReason`, `blockedAt`, `blockedBy`).
  3. Enforced status checks in `AuthService.login()` and `JwtStrategy.validate()` rejecting blocked or suspended users with HTTP 403 Forbidden.
  4. Triggered immediate batch revocation of all active refresh tokens upon account suspension or blocking.
- **Consequences**: Immediate, definitive session invalidation and transparent administrative logging.
