# Architecture & Technical Decision Records (ADR)

> **Status:** Partial · **Last updated:** 2026-12-13 · **Owner:** Abdul Rafay · **Source of truth for:** Backend and cross-platform Architecture Decision Records (ADR-001..040 & ADR-BE-001..015), newest-first with superseded decisions marked

## Part 1: Core Architecture Decisions (ADR-041 to ADR-001, Newest First)

### ADR-041: Launch With Three Mental-Health Practitioner Categories
- **Status**: Accepted & Implemented — 2026-12-23
- **Context**: At launch, HealthDastaan is opening practitioner onboarding only for three mental-health categories (`psychiatrist`, `clinical_psychologist`, and `counselor`), while preserving all other seeded practitioner categories so a `super_admin` can enable them later without schema changes or data loss.
- **Decision**:
  1. Keep all category rows in `practitioner_categories` and use `active` (`true` for `psychiatrist`, `clinical_psychologist`, `counselor`; `false` for all other categories in the idempotent seed).
  2. Return only `active: true` categories from public `GET /v1/reference/practitioner-categories`, while returning all categories (with `active`) from `GET /v1/admin/reference/practitioner-categories`.
  3. Reject new registrations and profile category changes targeting an inactive category with `400 PRACTITIONER_CATEGORY_INACTIVE`, while leaving existing practitioners in inactive categories unaffected.
  4. Allow `super_admin` to toggle `active` via `PATCH /v1/admin/reference/practitioner-categories/:code/active` with a mandatory audited reason (`PRACTITIONER_CATEGORY_STATUS_UPDATED`).
- **Consequences**: Clients display only the three active categories and filter qualifications/specializations per category; a super admin can activate additional categories from the admin portal at any time.

### ADR-040: Human-Only Commit Authorship
- **Status**: Accepted — 2026-12-13
- **Context**: Coding tools can add themselves as commit authors or co-authors, or push without the developer's review. The project's commits must reflect the team's own work.
- **Decision**:
  1. Only the developers listed in `.githooks/allowed-identities.txt` (matched by email, including their GitHub noreply addresses) may author or commit. GitHub's own web-merge committer is allowed.
  2. Tool co-author trailers, attribution lines and session-link trailers are rejected. Human co-authors are allowed.
  3. Local hooks and the `Commit Policy` workflow enforce the rule for new commits only. Existing history is not checked or rewritten.
- **Consequences**: New teammates are added to the allowlist in a reviewed pull request. Repository rulesets should require the `Commit authorship policy` check. Details: [Git authorship governance](../06-operations/GIT_GOVERNANCE.md).

### ADR-039: Restrict browser access and sensitive API operations

**Status:** Implemented in the backend B4 working tree. Live database and bucket verification remain outstanding.

Use an explicit origin allowlist, disable Swagger in production, limit standard request bodies to 100 KiB, and pin JWT verification to HS256. Increment failed login attempts atomically so concurrent requests cannot overwrite the counter before applying the existing five-attempt lock policy. Protected file routes keep the existing authorization and streaming contract. After authorization, the backend signs a 60-second storage GET and consumes it directly. Provider destinations come from deployment configuration, and sensitive provider failures return generic messages.

Limit patients to three live mock checkout holds, users to five profile change requests in a rolling 24 hours, and each phone number to ten provider OTP attempts per Pakistan day. Serialize consent duplicate checks and quota-sensitive database writes with transaction-scoped locks or atomic updates.

### ADR-038: Use a test-mode appointment payment provider

**Status:** Implemented in the backend. Migration execution awaits approval.

Appointments own slot claims, fee snapshots, cancellation, and completion. Checkout, status lookup, refunds, and webhook verification sit behind a provider interface. The mock verifies signed events before the database changes online payment state. The same appointment lock coordinates webhooks, cancellation and hold expiry. A patient can choose pay at clinic. Older callers can omit the new field and use the prior booking behavior. This release handles no payment-card fields or real funds.

### ADR-037: Enforce session expiry at the server

**Status:** Implemented in the backend. The additive database migration awaits approval.

Track original creation and latest qualifying activity on each refresh-family member. Persist portal intent at sign-in. Check deadlines on access and refresh, including background traffic. Background polling, status polling and rotating refresh tokens preserve the activity timestamp. Revoke an expired family in the same transaction as its audit entry. Use existing access-token and mobile patient refresh lifetimes. Legacy refresh rows use the oldest stored family timestamp because the previous schema recorded no foreground activity.

### ADR-036: Capability-Based Practitioner Writes
- **Status**: Approved requirement; backend enforcement implemented, clinical mapping approval pending
- **Context**: Clinical write permissions must follow an approved practitioner category rather than client-supplied role or category claims.
- **Decision**: Enforce named capabilities on protected writes (`prescribe`, `order_labs`, `diagnose`, `clinical_notes`) and fail closed when no approved category mapping exists. Only `super_admin` may change capability flags, with a reason and before/after audit record. Proposed category and qualification mappings remain unseeded until clinical review; all flags other than the proposed doctor/dental prescribing set stay inactive.
- **Consequences**: Guards cover medication statements/requests, encounters, shared lab orders and shared diagnoses. Psychologist prescribing is denied and authorized-doctor prescribing succeeds in synthetic-fixture tests. The remaining gate is clinical approval and seeding of the reference matrix through an approved migration; no capability is a client-granted permission.

### ADR-035: Locked Identity and Professional Fields
- **Status**: Approved requirement; backend implemented, migration pending
- **Context**: Identity and professional-registration changes can affect MPI matching, verification, consent, and clinical attribution.
- **Decision**: Lock patient identity fields after the first consent, appointment, verification, or record link; lock practitioner and organization registration fields after approval. Route permitted changes through an auditable, reviewed change request, with identity encryption, supporting evidence, a previous-value snapshot, and an atomic MPI/FHIR update. Professional approval changes set `pending_review`, suspend prescribing through the capability guard, and leave existing appointments untouched.
- **Consequences**: Direct patch attempts return `409 FIELD_LOCKED` with the field name and a change-request corrective message. Create/list/cancel and admin review routes are in place with `FIELD_CHANGE_REQUESTED/APPROVED/REJECTED` audit events. Migration and RLS policy approval remain release gates.

### ADR-034: Amend Clinical Records Instead of Deleting
- **Status**: Approved requirement; backend implemented, migration pending
- **Context**: Patient corrections must preserve the prior clinical record and provenance.
- **Decision**: Allow the patient to edit self-entered records during the 24-hour `RECORD_EDIT_WINDOW_HOURS` window. After the window, require a reason and preserve a version as an amendment; removals use `entered-in-error` rather than hard deletion. Provider-authored records require a correction request routed to the recorded author, who may amend or decline with a note under current treatment consent. No endpoint physically deletes a clinical record.
- **Consequences**: Version snapshots, author checks, history endpoints, edited markers, correction inbox, and transactional FHIR outbox updates are implemented with unit tests. Migration/RLS approval and database-backed E2E runs remain release gates.

### ADR-033: Registration Duplicate Feedback Without Account Enumeration
- **Status**: Approved with CR-02 — 2026-12-09
- **Context**: Registration must help a person recover access when a submitted phone, email, CNIC, or passport is already associated with an account, while login, password recovery, and OTP resend must not disclose whether an account exists.
- **Decision**:
  1. Registration may return a field-specific `409` duplicate code and a safe next step (“Sign in or reset your password”), but never echoes the identifier or returns the other account's name, identity, or other attributes.
  2. Run duplicate checks before OTP delivery. Limit checks by source IP and HMACed identifier; audit repeated hits without raw values.
  3. Preserve uniform responses for login, forgot-password, and resend, whether the account exists or not.
  4. If a national identity resolves to an organization-created patient record with no user account, continue the existing MPI association/claim path rather than disclosing a duplicate-account result.
- **Consequences**: Registration gets safe, useful recovery guidance while unauthenticated account lookup remains unavailable on authentication and recovery endpoints. Continue to verify organization-created MPI claims separately; do not create a new claim flow as part of this decision.

### ADR-032: Temporary Console OTP for Testing
- **Status**: Accepted, temporary
- **Context**: During FYP-I Gate G3 device walkthroughs and staging testing, no external SMS gateway (`SMS_PROVIDER_URL`) is provisioned, and staging environments may run without an active `EMAIL_API_KEY`. Because OTP values are redacted from logs by default, testers cannot complete phone or email registration and password-reset flows.
- **Decision**:
  1. Introduce a configuration switch (`OTP_CONSOLE_ENABLED`, default `"false"`) paired with an optional ISO expiration date (`OTP_CONSOLE_UNTIL`, e.g., `2026-12-31`), after which console OTP mode automatically behaves as OFF.
  2. When `SMS_PROVIDER_URL` (for SMS) or `EMAIL_API_KEY` (for email) is unset and console mode is active, log a single `[DEV SMS OTP]` or `[DEV EMAIL OTP]` line with a masked recipient and the OTP code to the server console, plus one startup warning on boot (`onModuleInit`).
  3. Keep OTP codes strictly absent from all API responses, `audit_log` metadata, `pending_registrations` / `verification_codes` payloads (only SHA-256 `codeHash` stored), and error payloads. When a real provider is configured or console mode is OFF/expired, never log the code.
- **Consequences**: This is a deliberate, time-limited exception to ADR-025 (PII and credential zero-leakage in observability logs) limited strictly to pre-release testing. **Removal step**: Set `OTP_CONSOLE_ENABLED=false` (and clear `OTP_CONSOLE_UNTIL`) before onboarding real users, and remove `isConsoleOtpActive()` and the `[DEV SMS OTP]` / `[DEV EMAIL OTP]` console branches once production SMS and email providers are permanently configured.

---


### ADR-031: Client Portals, Application Ecosystem & Target User Boundaries
- **Status**: Accepted & Enforced
- **Context**: In an enterprise healthcare ecosystem with diverse actors (platform operators, hospitals, clinics, medical practitioners, and patients), ambiguity around client applications, domain routing, and target user personas leads to confused UI boundaries, mixed authorization models, and security leakage. A strict architectural separation of client interfaces and user responsibilities is mandatory.
- **Decision**:
  1. **Platform Admin Portal (`admin.healthdastaan.com`) — Internal Platform Governance**:
     - **Intended Audience**: HealthDastaan Internal Platform Team ONLY (Super Admins, Compliance Officers, System Support Admins).
     - **Purpose & Scope**: System-wide platform governance, healthcare organization verification & approval/suspension, global user status management (blocking/suspension), feature flags & maintenance kill-switches, regulatory audit logs, and infrastructure health monitoring.
     - **Access Control**: Strictly restricted to internal admin roles (`super_admin`, `compliance_admin`, `support_admin`). Never accessible to external hospital staff, doctors, or patients.
  2. **Main Healthcare Web Portal (`healthdastaan.com`) — Institutional & Practitioner Hub**:
     - **Intended Audience**: Healthcare Organizations (Hospitals, Clinics, Diagnostic Labs, Pharmacy Networks) and Medical Practitioners (Doctors).
     - **Organization Staff & Admin Scope**: Facility profile management, provisioning and revocation of OAuth2 API client credentials (for EMR/HMIS bridge integration), staff membership management, and institutional audit trails.
     - **Doctor Scope**: Desktop clinical dashboard, viewing consented patient records, longitudinal medical timelines, recording encounter notes, reviewing lab reports, and issuing digital prescriptions.
     - **Access Control**: Role-based access for `organization_admin`, `organization_staff`, and `practitioner`.
  3. **HealthDastaan Mobile App (`healthdastaanmobileapp`) — Unified Patient & Doctor Mobile Client**:
     - **Intended Audience**: Both Patients and Healthcare Practitioners (Doctors).
     - **Patient Scope**: Personal Health Record (PHR) sovereignty, vitals tracking, viewing encounters, uploading medical files (prescriptions/labs to Cloudflare R2), managing active consents (granting or revoking doctor access with immediate effect), and appointment management.
     - **Doctor Scope**: Mobile-friendly clinical record lookup (strictly gated by active patient consent), reviewing vitals, and receiving patient appointment requests on-the-go.
  4. **Unified Backend Engine (`api.healthdastaan.com`) — Central Monolith for All**:
     - **Intended Audience**: Serves ALL client platforms (`admin.healthdastaan.com`, `healthdastaan.com`, Mobile App, and external FHIR/OAuth2 integrators).
     - **Architecture Mandate**: Enforces Zero Client Trust, server-authoritative JWT authentication, multi-tenant organization boundaries, and PostgreSQL database Row-Level Security (RLS) universally across all client requests regardless of origin.
- **Consequences**: Eliminates architectural confusion between internal platform administration and healthcare organization management, ensures clean UI/UX separation, and guarantees airtight RBAC and consent enforcement across all devices.

---


### ADR-030: HL7 FHIR R4 Idempotent Resource Federation & Cross-Institutional MRN Harmonization
- **Status**: Accepted & Enforced
- **Context**: In Pakistan's healthcare landscape, patients receive disparate local Medical Record Numbers (MRNs) from different hospitals (e.g. Shifa, Aga Khan, local diagnostic labs). Without federated identity harmonization, records become fragmented, duplicate patient rows are created, and cross-hospital data sharing fails.
- **Decision**:
  1. **Global Master Patient Identity**: Each patient possesses exactly one master `Patient` record in HealthDastaan (`patients.id`), independent of any individual hospital or clinic.
  2. **Federated Multi-Tenant Identifiers**: Hospital-specific MRNs, national identity numbers, and foreign passports are stored in `patient_identifiers` with source `organizationId` and `idType` (`cnic_hash`, `passport`, `hospital_mrn`, `phone`, `fhir_id`).
  3. **Reversible AES-256-GCM Encryption with HMAC-SHA256 Lookup Index**: Pakistani CNIC credentials (13 digits) are primary-stored using authenticated AES-256-GCM encryption with a unique 12-byte nonce per record, supporting authorized decryption. A separate deterministic HMAC-SHA256 lookup hash (`lookup_hash`) is indexed for fast cross-institutional deduplication and MPI duplicate detection without storing raw unencrypted national IDs in plaintext.
  4. **FHIR R4 Schema Alignment**: Clinical models map directly to standard FHIR R4 resource definitions (`Observation`, `Condition`, `MedicationRequest`, `Encounter`, `DocumentReference`, `AllergyIntolerance`) with standard coding systems (LOINC, SNOMED-CT, RxNorm, ICD-10).
- **Consequences**: Enables seamless cross-hospital clinical aggregation into a single longitudinal timeline while preventing duplicate identities and maintaining rigorous privacy standards.

---


### ADR-029: Database Connection Budgeting & Serverless Pooler Resilience
- **Status**: Accepted & Enforced
- **Context**: The backend connects to PostgreSQL hosted on Neon serverless infrastructure. Serverless databases scale compute to zero when idle, causing brief cold-start wakeups, and have strict maximum connection thresholds. Concurrency bursts or lingering transactions can quickly exhaust database connections.
- **Decision**:
  1. **Connection String Architecture**:
     - Application runtime (`DATABASE_URL`): Connects to the Neon Pooled endpoint (`-pooler.c-4...tech:5432`) operating in transaction pooling mode via PgBouncer.
     - Migrations & DDL (`DATABASE_URL_UNPOOLED`): Connects to the direct unpooled endpoint for schema migrations and advisory locking.
     - NOBYPASSRLS Role (`DATABASE_URL_APP`): Connects via the unprivileged `healthdastaan_app` role to guarantee RLS policy enforcement.
  2. **Prisma Connection Tuning**:
     - Connection pool size bounded to `connection_limit = 10` per application instance to prevent pooler exhaustion.
     - Query timeout configured to 10,000 ms; slow or stalled queries are aborted to return connections to the pool immediately.
  3. **Cold-Start Resilience & Retry Strategy**: Automated retry logic with exponential backoff on transient initialization timeouts (`PrismaClientInitializationError`).
- **Consequences**: Prevents database connection exhaustion during traffic spikes, maintains high throughput via connection pooling, and handles serverless cold boots gracefully.

---


### ADR-028: Lifelong Clinical Data Retention, Immutability & Audit-Backed Soft Deletions
- **Status**: Accepted & Enforced
- **Context**: Medical liability regulations (PMDC, HL7 FHIR, HIPAA) mandate that clinical records (encounters, diagnostic observations, prescriptions, condition histories) must be preserved for longitudinal patient care and medico-legal auditability (typically 7 to 10+ years). Executing SQL `DELETE` queries destroys medical history and breaks clinical care continuity.
- **Decision**:
  1. **Strict Prohibition of Hard Deletes**: Clinical tables (`observations`, `conditions`, `encounters`, `medication_requests`, `medication_statements`, `allergy_intolerances`, `document_references`) MUST NEVER execute SQL `DELETE` operations from application APIs.
  2. **Clinical Soft-Deletion & Status Transitions**:
     - Observations use `isActive: false` to represent withdrawn or entered-in-error readings while preserving the original record.
     - Document references use `status: superseded` with optional `supersededById` linkage.
     - Conditions transition through `ConditionClinicalStatus` (`active` $\rightarrow$ `remission` $\rightarrow$ `resolved`).
     - Prescriptions transition through `MedicationRequestStatus` (`active` $\rightarrow$ `completed` $\rightarrow$ `stopped`).
  3. **Append-Only Immutable Triggers**: Critical audit tables (`audit_log`, `patient_merge_history`) enforce database-level PostgreSQL triggers raising PL/pgSQL exceptions on any `BEFORE UPDATE OR DELETE`, ensuring non-repudiation and tamper resistance.
- **Consequences**: Full compliance with medical record retention standards, zero accidental clinical data destruction, and complete legal defensibility of the longitudinal health record.

---


### ADR-027: Direct-to-Storage Presigned Clinical Uploads & Streaming Gateway Bypass
- **Status**: Accepted & Enforced
- **Context**: Clinical health records include large multi-megabyte binary documents: multi-page pathology PDFs, radiology scans (DICOM/JPEG), and diagnostic lab reports. Streaming large files through the Node.js API gateway consumes memory buffers, blocks the event loop, and introduces latency bottlenecks under high concurrent usage.
- **Decision**:
  1. **Dual Ingestion Architecture**:
     - Standard clinical uploads ($\le 5\text{ MB}$): Mediated by `POST /v1/phr/documents` with strict multipart validation (`FileUploadValidator`) verifying file size, binary magic bytes (`%PDF`, JPEG/PNG headers), and unconditional SVG blocking.
     - Large media & streaming scans ($> 5\text{ MB}$): Mediated by pre-signed, time-limited S3/Cloudflare R2 URLs (`GET /v1/phr/documents/:id/upload-url`, expiry $\le 15$ minutes) issued strictly after server-side authorization checks.
  2. **Cryptographic Integrity Verification**: Every uploaded clinical document reference MUST store `checksumSha256` computed from the binary content.
  3. **Zero Host Filesystem Storage**: No uploaded clinical files or temporary chunks are ever saved to local server disks or container storage; all clinical documents stream directly to encrypted Cloudflare R2 object storage.
- **Consequences**: Offloads multi-megabyte binary traffic from the NestJS application tier, protects container memory limits, and ensures rapid document delivery with zero egress fees.

---


### ADR-026: Anti-Enumeration & Constant-Time Security Operations
- **Status**: Accepted & Enforced
- **Context**: Attackers use authentication and account recovery endpoints to enumerate registered users (e.g. testing whether an email or phone exists based on differing error messages or response timing). In healthcare platforms, confirming whether a person has an account can reveal sensitive medical stigma or association with specialized clinics.
- **Decision**:
  1. **Generic Authentication Responses**: Endpoints `/v1/auth/login`, `/v1/auth/forgot-password`, and `/v1/auth/verify-otp` MUST return generic, non-revealing error messages (e.g. `"Invalid email or password"`, `"If the account exists, an OTP code has been dispatched"`).
  2. **Constant-Time Bcrypt Execution**: When a login attempt targets a non-existent email or phone number, the backend executes `bcrypt.compare(dto.password, DUMMY_BCRYPT_HASH)` against a precomputed dummy hash, ensuring response duration is indistinguishable from a failed password attempt on a real account.
  3. **Constant-Time Signature Comparisons**: All webhook HMAC signatures, token comparisons, and cryptographic hash checks MUST use `crypto.timingSafeEqual` to eliminate side-channel timing attack vectors.
  4. **Brute Force Lockout**: Failed login attempts are incremented in the database (`failedLoginCount`). 5 consecutive failures trigger an automatic 15-minute account lock (`lockedUntil = NOW() + 15m`).
- **Consequences**: Eliminates user enumeration and timing side-channels across all public ingress points, protecting user privacy and preventing automated credential stuffing attacks.

---


### ADR-025: Protected Health Information (PHI) & PII Zero-Leakage in Observability Pipelines
- **Status**: Accepted & Enforced
- **Context**: Modern backend observability stacks (Pino structured logs, APM tools, Sentry exception trackers, HTTP access loggers) inadvertently capture request bodies, query strings, and headers. In a clinical PHR platform, leaking Pakistani CNIC numbers, passwords, JWT tokens, psychiatric screening results, or diagnostic findings into log aggregators violates international (HIPAA, GDPR) and local (PECA 2016) privacy laws.
- **Decision**:
  1. **Structured Log Sanitization**: Global logging pipelines (via `nestjs-pino` and `SanitizeLogInterceptor`) MUST automatically mask or redact sensitive fields before serialization:
     - Authentication credentials: `password`, `token`, `secret`, `accessToken`, `refreshToken`, `authorization`, `x-api-key`, `cookie`.
     - National & personal identifiers: Pakistani CNIC (formatted `42101-*******-1` or unformatted), phone numbers, passport tokens.
     - Clinical & psychological payloads: Mental health mood entries, PHQ-9 answers, observation values, and diagnostic descriptions.
  2. **Production Error Masking**: `GlobalExceptionFilter` must sanitize internal 500 error messages to generic text (`"An unexpected internal error occurred"`) in production environments, completely suppressing database driver errors, table names, SQL queries, and stack traces from HTTP responses.
  3. **Zero Secrets in Documentation & Code**: No real passwords, database connection strings, or JWT private keys may ever be committed or included in markdown documentation, comments, or curl examples (enforced by ADR-020).
- **Consequences**: Guarantees zero unintended leakage of Protected Health Information (PHI) or system credentials into third-party log aggregators, developer consoles, or HTTP response bodies.

---


### ADR-024: Cryptographic Refresh Token Rotation (RTR) & Stolen Token Family Invalidation
- **Status**: Accepted & Enforced
- **Context**: Long-lived sessions in mobile and web applications require refresh tokens. If a refresh token is stolen by an attacker, they can maintain persistent unauthorized access to sensitive PHR records. Standard OAuth 2.0 recommends single-use refresh token rotation with automated reuse detection.
- **Decision**:
  1. **SHA-256 Storage Hashing**: Refresh tokens are NEVER stored in plaintext in the database. Only their cryptographic hash (`tokenHash = sha256(rawToken)`) is persisted in `refresh_tokens`.
  2. **Token Family Lineage Tracking**: Every issued token pair belongs to a `familyId`. When a refresh token is exchanged, it is marked as `revokedAt = NOW()` and linked to the successor token via `replacedById`.
  3. **Automated Replay Attack Detection**: If a revoked refresh token is presented again, the authentication service immediately identifies a replay attack, issues a high-priority security alert, and executes an automated cascade kill-switch: revoking ALL active refresh tokens across the entire `familyId`, terminating all sessions in that lineage and forcing re-authentication.
  4. **Single Device Revocation on Logout & Password Reset**: Logging out revokes the specific token; resetting a password revokes ALL active token families for that user across all devices.
- **Consequences**: Complies with RFC 6749 and OWASP OAuth 2.0 Security Best Current Practice; bounds the compromise window of stolen tokens and provides immediate containment upon token replay.

---


### ADR-023: Universal Zero-Client-Trust & Server-Authoritative Identity Principle
- **Status**: Accepted & Enforced
- **Context**: In healthcare client-server ecosystems involving Flutter mobile applications, Next.js web portals, administrative dashboards, and third-party hospital EHR integrators, attackers or tampered clients can manipulate request bodies, query strings, or headers to claim arbitrary patient IDs, elevated roles (e.g. `admin`, `practitioner`), or organization scopes. Relying on client-provided identity assertions creates Broken Object-Level Authorization (BOLA/IDOR) and privilege escalation vulnerabilities.
- **Decision**:
  1. **Server-Authoritative Identity**: The backend MUST NEVER trust identity claims submitted by the client in request bodies, query parameters, or unverified headers.
  2. **Cryptographic Session Resolution**: All user identifiers (`userId`, `roles`, `patientId`, `practitionerId`, `organizationId`) MUST be extracted exclusively from verified cryptographic JWT session tokens and resolved against the live database directory.
  3. **Mandatory Patient Scoping**: Every clinical endpoint (encounters, observations, conditions, medication requests, allergies, documents) must enforce `where: { id, patientId: ctx.patientId }` both at the repository query level and through database-level PostgreSQL Row-Level Security (`set_config('app.current_patient_id', ...)`).
  4. **Strict Rejection of Spoofed Identifiers**: If a client attempts to supply a `patientId` that does not match their verified server context, the request must fail closed immediately (HTTP 403 Forbidden or 404 Not Found).
- **Consequences**: Complete elimination of BOLA/IDOR vectors across all clinical and administrative domains; guarantees that patients can never access or mutate another patient's medical records.

---


### ADR-022: Mandatory Automated & E2E Testing Verification Upon API Creation or Modification
- **Status**: Accepted & Enforced
- **Context**: In a healthcare, clinical records, and hospital identity platform handling sensitive Personal Health Records (PHR), HL7 FHIR resources, and strict RBAC/ABAC access controls, any unverified modification to endpoints, schemas, or security guards can cause silent regressions, broken mobile/web client integrations, or unauthorized data access. Manual testing alone is prone to human error and cannot guarantee non-regression across complex relational domains.
- **Decision**:
  1. **Mandatory Testing Gate**:
     - Whenever a new API endpoint is created or an existing endpoint is updated, refactored, or deprecated, it is MANDATORY to write or update automated unit and E2E tests covering its full lifecycle before submitting code or deploying.
     - No endpoint change is considered complete, verified, or shippable without passing automated tests.
  2. **Multi-Tier Testing Hierarchy**:
     - **Unit Testing (`*.spec.ts`)**:
       - Test isolated domain service logic, repository queries, DTO transformations, validation decorators, negative authorization branches, and error cases using mocks.
       - Command: `npm test` or `npx jest <path/to/spec.ts>`.
     - **Integration & End-to-End Testing (`*.e2e-spec.ts`)**:
       - Test full HTTP wire execution via `supertest` against a running NestJS application and real or test PostgreSQL database.
       - Must verify request headers, CORS, authentication/authorization guards (`JwtAuthGuard`, `RolesGuard`, `FeatureFlagsGuard`), DTO input whitelisting, HTTP status codes, and unified JSON response envelopes (`statusCode`, `data` or `errorCode`, `requestId`).
       - Command: `npx jest --config ./test/jest-e2e.json <path/to/e2e-spec.ts> --runInBand`.
     - **Compilation & Build Gate**:
       - Must verify complete TypeScript compilation with zero errors (`npm run build`).
  3. **Regression & Backward Compatibility Verification**:
     - Any modification to DTOs, response schemas, or database tables must execute existing test suites across all related modules to guarantee zero backward-compatibility breaks for web (`admin.healthdastaan.com`, `healthdastaan.com`) and mobile clients.
  4. **Fail-Closed Verification Policy**:
     - Pull requests, commits, and releases that add or alter API endpoints without corresponding test coverage or with failing tests MUST be rejected.
- **Consequences**: Eliminates regressions, guarantees rock-solid reliability across Flutter and Next.js clients, ensures continuous compliance with healthcare security baselines, and provides absolute confidence in production deployment safety.

---


### ADR-021: Algorithmic Efficiency, High-Concurrency Scalability & Mandatory Server-Side Validation
- **Status**: Accepted & Enforced
- **Context**: In digital health platforms serving concurrent patients, clinicians, and multi-facility hospital networks, API responsiveness directly affects healthcare delivery. Suboptimal algorithms ($O(n^2)$), unindexed queries, $N+1$ relational fetches, or relying on client-side validation causes latency degradation, database connection exhaustion under high traffic, and critical security vulnerabilities.
- **Decision**:
  1. **Algorithmic Rigor & Complexity Analysis**:
     - Every service method, loop, and data transformation must undergo computational complexity analysis. Developers must prioritize $O(1)$ constant-time lookups (via `Set`, `Map`, and indexed caches) and $O(n \log n)$ sorting over nested $O(n^2)$ iterations.
     - Hot request paths (authentication, permission checks, feature flags) must utilize zero-latency in-memory lookups to minimize CPU cycles per request.
  2. **High-Traffic Optimization & Database Scalability**:
     - **Mandatory Indexing**: Composite indexes and foreign key indexes are required on all query filters (`organizationId`, `patientId`, `userId`, `status`, `createdAt`).
     - **$N+1$ Prevention & Field Projection**: Use Prisma `include` and selective projection (`select: { id: true, name: true }`) to fetch only necessary columns, minimizing memory overhead and network payload size.
     - **Mandatory Pagination**: All listing endpoints must enforce pagination (`page`, `limit` capped at 100) to protect database memory under peak load.
     - **Connection Pooling**: Optimize connection pool sizing on Neon PostgreSQL to manage burst traffic gracefully without dropping connections.
  3. **Mandatory Comprehensive Server-Side Validation**:
     - **Zero Client Trust**: Client-side validation in Flutter and Next.js is strictly an ergonomic UX enhancement; the backend must NEVER trust incoming client payloads.
     - **Strict DTO Validation**: Every request must pass NestJS `ValidationPipe` with `whitelist: true`, `forbidNonWhitelisted: true`, and `transform: true`, rejecting unwhitelisted properties and preventing mass-assignment attacks.
     - **Business Invariant Enforcement**: Cross-field rules (`RequireAtLeastOne`), format regexes, past-date lifespans, and national identity checksums must be validated on the server before database operations.
     - **Fail-Closed by Default**: Any invalid, malformed, or ambiguous input must immediately return an HTTP `400 Bad Request` or `403 Forbidden` without processing.
- **Consequences**: Guarantees predictable low-latency API response times, optimal database resource utilization under high user traffic, and rock-solid defense against corrupted or malicious client inputs.



---


### ADR-020: Mandatory Continuous Documentation, Architecture & API Specification Synchronization
- **Status**: Accepted & Enforced
- **Context**: As the HealthDastaan backend evolves across clinical, administrative, FHIR, and security domains, developer drift between code, architecture blueprints, system state, and client-facing API contracts creates integration bugs and security ambiguities.
- **Decision**:
  1. **Documentation Hub Synchronization**: Any commit that alters database models, Prisma migrations, module architecture, system configuration, dependencies, or test coverage MUST immediately update the relevant documents in [`docs/README.md`](../README.md) (and `CHANGELOG.md`) reflecting the latest system state, schema count, migration registry, and metrics.
  2. **Architecture Specification Synchronization**:
     - **Database Architecture Blueprint**: Any modification to database models, Prisma schemas, migrations, table constraints, vector indexes, triggers, or Row-Level Security policies MUST immediately update [`docs/02-architecture/DATABASE.md`](../02-architecture/DATABASE.md) and [`docs/04-data/DATA_DICTIONARY.md`](../04-data/DATA_DICTIONARY.md), maintaining complete synchronization with the current Prisma schema (`53` models, `56` enums; four CR-02 migrations pending deployment).
     - **System Architecture Blueprint**: Any modification to system topology, module boundaries, network ingress/egress, security guards, interceptor pipelines, microservices, or authentication flows MUST immediately update [`docs/02-architecture/SYSTEM.md`](../02-architecture/SYSTEM.md) and [`docs/02-architecture/SECURITY.md`](../02-architecture/SECURITY.md).
     - Both architecture documents must always reflect the current, as-built reality of the platform.
  3. **API Catalog Synchronization**: Whenever an API endpoint is created, modified, deprecated, or removed, regenerate [`docs/03-api/openapi.json`](../03-api/openapi.json) (`npm run openapi:export`), update [`docs/03-api/API_CATALOGUE.md`](../03-api/API_CATALOGUE.md), and update the corresponding guide under [`docs/03-api/guides/`](../03-api/README.md) (`AUTH.md`, `ADMIN.md`, `ORGANIZATIONS.md`, etc.) synchronously.
  4. **Documentation Currency**: All guides under `docs/` must remain accurate, reflecting the current codebase at all times.
  5. **🔒 CRITICAL SECURITY MANDATE — Zero API Secrets Leakage**:
     - Documentation files, sample payloads, markdown logs, curl snippets, and environment guides must NEVER contain real or sensitive API secrets, database passwords, JWT private/signing keys, HMAC peppers/salts, Cloudflare R2 tokens, or production API keys.
     - Always use clearly identified mock placeholders (e.g. `<BEARER_ACCESS_TOKEN>`, `hd_sec_[REDACTED]`, `Bearer *****`, `SuperAdminSecret123!`).
     - Any unintentional secret commit requires immediate key rotation and git history scrubbing.
- **Consequences**: Guarantees that developers, frontend teams (Flutter and Next.js), and third-party EHR integrators always have complete, accurate, synchronized, and secure reference documentation while strictly protecting sensitive operational credentials.

---


### ADR-019: User Account Blocking, Suspension & Immediate Session Revocation
- **Status**: Accepted
- **Context**: Accounts involved in terms violations, compromised credentials, or fraud must be blocked or suspended immediately, and all active sessions must be terminated.
- **Decision**:
  1. Expanded `UserStatus` enum with `pending` and `blocked` states.
  2. Added administrative block audit fields to `users` (`blockedReason`, `blockedAt`, `blockedBy`).
  3. Enforced status checks in `AuthService.login()` and `JwtStrategy.validate()` rejecting blocked or suspended users with HTTP 403 Forbidden.
  4. Triggered immediate batch revocation of all active refresh tokens upon account suspension or blocking.
- **Consequences**: Immediate, definitive session invalidation and transparent administrative logging.

---


### ADR-018: Dynamic System Feature Flags with Zero-Latency In-Memory Cache
- **Status**: Accepted
- **Context**: In operational healthcare environments, critical APIs (e.g. registration, login, document upload) may need to be temporarily disabled during maintenance or incident response without redeploying code.
- **Decision**:
  1. Created `system_feature_flags` table with `key`, `isEnabled`, `disabledReason`, `disabledBy`, and `disabledAt`.
  2. Implemented `FeatureFlagsService` maintaining an in-memory cache synchronized with the database for zero-latency lookups on hot request paths.
  3. Implemented `@RequireFeatureFlag(key)` decorator and `FeatureFlagsGuard` returning `503 Service Unavailable` with maintenance details when disabled.
  4. Restricted flag mutation strictly to `super_admin` and `api_control_admin`.
- **Consequences**: Instantaneous API kill-switch and maintenance mode capability across all endpoints with zero cold-query database latency.

---


### ADR-017: Multi-Admin Architecture & Granular Administrative Privileges
- **Status**: Accepted
- **Context**: A scalable health system requires tiered administrative privileges rather than a monolithic all-powerful admin account. Super administrators must manage staff without exposing full master access to support or verification teams.
- **Decision**:
  1. Created `AdminRole` enum (`super_admin`, `verification_admin`, `support_admin`, `compliance_admin`, `api_control_admin`).
  2. Implemented `admin_profiles` table carrying `roles AdminRole[]`, `isSuperAdmin Boolean`, `department`, and `assignedBy`.
  3. Restricted administrative user management (`POST /v1/admin/admins`, `PATCH`, `DELETE`) strictly to `super_admin`.
  4. Implemented protective guardrails prohibiting admins from deleting their own accounts and preventing the demotion or deletion of the last active Super Admin.
- **Consequences**: High-assurance administrative privilege segregation with automated fail-safes against lockout.

---


### ADR-016: Dual Role Support & Nationality-Based Registration
- **Status**: Accepted
- **Context**: In healthcare ecosystems, a single individual frequently operates as both a Patient and a healthcare Practitioner. Forcing separate accounts or single-role constraints degrades user experience and creates duplicate identity records.
- **Decision**:
  1. Maintained `users` table as the central authentication identity directory with 0-to-1 relations to both `patients` and `practitioners`.
  2. Replaced scalar role assumptions with dynamic multi-role array derivation (`roles: string[]`) in JWT payload, `/v1/auth/me`, and login responses.
  3. Upgraded `RolesGuard` to evaluate `userRoles.some(r => requiredRoles.includes(r))` supporting multi-role access.
  4. Implemented dynamic national identifier hashing (`system: "PK-CNIC"` with keyed HMAC-SHA256 for Pakistani CNICs, `system: "PASSPORT"` for foreign nationals).
  5. *(Superseded in P2)* Silent missing-role linking during public registration is **retired** (returns `409 Conflict`); existing verified patients add a practitioner role via authenticated `POST /v1/auth/roles/practitioner`.
- **Consequences**: Seamless dual-role capabilities without breaking existing single-role consumers.

---


### ADR-015: Omission of Raw AI Chat Transcripts
- **Status**: Accepted *(Under Review per CONF-02 / D04; AI RAG endpoints Planned (not implemented))*
- **Context**: Storing raw unencrypted conversational chat logs between patients and the mental health chatbot poses immense privacy, legal, and compliance risks.
- **Decision**: Designed `ai_conversations` to store only structured extracted insights (`signals Json`), a clinician-safe abstract (`summary String?`), `crisis_flag Boolean`, and `language String?`. Raw verbatim chat transcripts are not stored in any column.
- **Consequences**: Minimizes blast radius of data exposure while preserving clinical utility and AI recommendation inputs.

---


### ADR-014: Append-Only Triggers for Audit Log and Merge History
- **Status**: Accepted
- **Context**: Regulatory compliance and forensic auditability require that access logs (`audit_log`) and patient identity merge histories (`patient_merge_history`) can never be modified or erased, even by administrators or application bugs.
- **Decision**: Added PostgreSQL triggers raising PL/pgSQL exceptions on `BEFORE UPDATE OR DELETE` on both tables, and omitted `updated_at` timestamps from their schema definitions.
- **Consequences**: Tamper-proof historical integrity guaranteed at the relational engine level.

---


### ADR-013: Cloudflare R2 Object Storage for Document Storage Keys
- **Status**: Accepted
- **Context**: Architecture v2.0 referenced MinIO. Production deployment utilizes Cloudflare R2 S3-compatible storage for zero egress fees and high reliability.
- **Decision**: In `document_references` and `practitioner_credentials`, the column `file_key` exclusively stores the Cloudflare R2 object key (e.g., `documents/{patient_id}/{uuid}.pdf`), never full presigned URLs or raw binaries.
- **Consequences**: Decouples database state from storage CDN endpoints, supports rotating signed URLs, and reduces storage overhead in Postgres.

---


### ADR-012: Session-Variable Row-Level Security with Dedicated NOBYPASSRLS Role
- **Status**: Accepted
- **Context**: PostgreSQL RLS is required to enforce multi-tenant isolation. However, database owner roles (such as Neon's `neondb_owner`) have `BYPASSRLS` privileges by default, silently ignoring all security policies.
- **Decision**:
  1. Implemented transaction-local session variables (`set_config('app.org_id', ..., true)`, `app.patient_id`, `app.authorized_patient_ids`, `app.identity_correction`) evaluated by STABLE SQL helper functions.
  2. Created a dedicated application role `healthdastaan_app` with `NOBYPASSRLS` and `NOSUPERUSER` privileges.
  3. Enforced and forced RLS across all 23 patient/clinical tables, defaulting to fail-closed behavior when context variables are unset.
- **Consequences**: Guaranteed isolation at the database engine level, immune to ORM filtering bugs or developer omissions.

---


### ADR-011: Vector Embedding Dimension Fixed to 384
- **Status**: Accepted
- **Context**: The AI service utilizes lightweight transformer models (`all-MiniLM-L6-v2` or BGE-small) for semantic similarity, RAG knowledge chunk retrieval, and patient condition embedding.
- **Decision**: Pinned vector dimension in `knowledge_chunks.embedding` and `patient_embeddings.embedding` to `vector(384)` with HNSW cosine distance indexes (`vector_cosine_ops`).
- **Consequences**: Optimal inference speed and minimal memory footprint on free/low-resource infrastructure while delivering high semantic retrieval accuracy for Urdu/English clinical summaries.

---


### ADR-010: Addition of Six Supporting Schema Tables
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


### ADR-009: Patients as a Global Master Identity Table
- **Status**: Accepted
- **Context**: In healthcare ecosystems, a single patient may seek care at multiple hospitals, labs, and clinics, each assigning separate local Medical Record Numbers (MRNs). Storing patients scoped per organization causes severe identity fragmentation and prevents lifelong longitudinal records.
- **Decision**: Defined `patients` as a global master patient table without an `organization_id` column. Hospital-specific patient linkages and MRNs are stored in `patient_identifiers` with source `organization_id`. `patients.user_id` is nullable to allow hospital creation of records prior to mobile app onboarding.
- **Consequences**: Enables cross-institutional health record aggregation under a single master PHR identity while respecting multi-tenant boundaries via foreign identifiers and consent grants.

---


### ADR-008: System Organization for Patient-Entered Data
- **Status**: Accepted
- **Context**: Multi-tenant clinical tables require `organization_id` for tenant scoping and RLS isolation. Patient self-reported data (such as direct mobile app mood entries, symptom logs, lifestyle tracking, and patient medication statements) is not created within a physical healthcare facility or clinic.
- **Decision**: Created a reserved singleton system organization (`00000000-0000-4000-8000-000000000001`, "HealthDastaan Patient Self-Reported", `type_code = 'system'`, `is_system = true`). All patient-entered rows populate `organization_id` with this system UUID.
- **Consequences**: Preserves universal `organization_id NOT NULL` constraints across clinical and mental health tables, prevents nullable foreign keys, and satisfies tenant-based RLS queries uniformly.

---


### ADR-007: Database Extensions & RLS
- **Status**: Accepted
- **Context**: AI recommendation and secure hashing require `vector` (pgvector) and `pgcrypto`.
- **Decision**: Initial migration exclusively enables `vector` and `pgcrypto`. All future patient data tables must include `organization_id` and `patient_id` composite keys.
- **Consequences**: Clean separation between database capability bootstrapping and domain schema definition.

---


### ADR-006: AI Service Network Isolation
- **Status**: Accepted
- **Context**: The Python FastAPI AI service performs sensitive crisis check, intake, and RAG recommendation tasks.
- **Decision**: The `ai-service` container is attached to `healthdastaan-net` without exposing ports on the host in `docker-compose.yml`. Clients can only interact with NestJS.
- **Consequences**: Enhances defense in depth; external access to AI models is strictly mediated by the NestJS backend.

---


### ADR-005: Global Versioning and Swagger Path
- **Status**: Accepted
- **Context**: Requirement specifies global prefix `/v1` using URI versioning and Swagger OpenAPI documentation served at `/v1/docs`.
- **Decision**: Configured `app.setGlobalPrefix('v1')` and mounted Swagger at `v1/docs`.
- **Consequences**: Endpoints are structured cleanly under `/v1/*`, and Swagger UI is accessible at `/v1/docs` (with OpenAPI JSON at `/v1/docs-json`).

---


### ADR-004: Unified Error Response Contract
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


### ADR-003: Environment Variable Validation via Zod
- **Status**: Accepted
- **Context**: The application must refuse to start if any required environment variable is missing, without hardcoded fallback secrets.
- **Decision**: Used `zod` inside `@nestjs/config` validation function `validateEnv(config)`.
- **Consequences**: Full compile-time and runtime type safety; failed starts provide descriptive error messages indicating the missing or malformed keys.

---


### ADR-002: Modular Monolith Layering & Inter-Module Communication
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


### ADR-001: Package Manager Selection
- **Status**: Accepted
- **Context**: The project specification requires choosing either `pnpm` or `npm` and keeping it consistent across all configurations, Dockerfiles, and CI scripts.
- **Decision**: Selected `npm` as the canonical package manager.
- **Consequences**: Consistent across local development machines, Docker multi-stage builds, and GitHub Actions without requiring extra package manager installations or bootstrapping.

---


## Part 2: Security & Backend ADRs (ADR-BE-015 to ADR-BE-001, Newest First)

> **Document Type**: Architecture Decision Record (ADR) & Security Implementation Guide  
> **Target System**: HealthDastaan Modular Monolith Backend (NestJS 10.4.15, Prisma ORM 6.3.0, PostgreSQL 16 on Neon, FastAPI AI Microservice)  
> **Standard Compliance**: HL7 FHIR Release 4, OWASP Top 10 (API & Web), PMDC Regulatory Standards, Pakistani National Privacy (PECA 2016)  
> **Master Admin Testing Account**: `superadmin@healthdastaan.com` / `[REDACTED - Injected via TEST_ADMIN_PASSWORD]`

---

### 🔒 Security-First Engineering Manifesto

Every endpoint, database query, data transfer object (DTO), background worker, and third-party integration in the HealthDastaan backend operates on sensitive Healthcare and Personal Health Records (PHR). Security is an uncompromising baseline:

1. **Zero Client Trust (Mandatory Complete Server-Side Verification)**: The backend strictly enforces zero trust on client applications (Flutter mobile, Next.js web, admin portal). All authorization, parameter validation, role permissions, DTO whitelisting, business invariants, and input sanitization MUST be executed and verified server-side. The backend must independently verify every single piece of incoming data and never assume client-side checks were performed. Client-side validation is purely an ergonomic UX enhancement.
2. **Fail-Closed by Default**: When an error, rate limit violation, ambiguity, or timeout occurs, the system must immediately deny access and abort the transaction.
3. **Anti-Reconnaissance & Minimal Attack Surface**: The backend must never leak stack traces, database driver errors, server versions, internal IP topologies, or account existence.
4. **Defense in Depth**: Security must be enforced in overlapping layers (reverse proxy / API gateway, NestJS global pipes/interceptors/guards, Casl resource policies, Prisma parameterized queries, and PostgreSQL Row-Level Security).
5. **Least Privilege**: Application database users, background microservices, container processes, and administrative roles must operate with the minimum viable permissions.

---

### Index of Architectural Decisions (BE Series)

- [ADR-BE-001: Strict DTO Whitelisting & Input Sanitization](#adr-be-001-strict-dto-whitelisting--input-sanitization)
- [ADR-BE-002: Multi-Tenant Healthcare Organizations & Facilities Governance](#adr-be-002-multi-tenant-healthcare-organizations--facilities-governance)
- [ADR-BE-003: Multi-Tier Rate Limiting & Account Lockout Defense](#adr-be-003-multi-tier-rate-limiting--account-lockout-defense)
- [ADR-BE-004: Anti-Enumeration & Standardized Generic Error Responses](#adr-be-004-anti-enumeration--standardized-generic-error-responses)
- [ADR-BE-005: Broken Object-Level Authorization (BOLA / IDOR) Prevention](#adr-be-005-broken-object-level-authorization-bola--idor-prevention)
- [ADR-BE-006: Cryptographic Security, Password Hashing & National Identity Protection](#adr-be-006-cryptographic-security-password-hashing--national-identity-protection)
- [ADR-BE-007: Clinical File Upload Validation & Stored XSS Prevention](#adr-be-007-clinical-file-upload-validation--stored-xss-prevention)
- [ADR-BE-008: Server-Side Request Forgery (SSRF) Defense on Outbound Calls](#adr-be-008-server-side-request-forgery-ssrf-defense-on-outbound-calls)
- [ADR-BE-009: SQL Injection Prevention & PostgreSQL Row-Level Security (RLS)](#adr-be-009-sql-injection-prevention--postgresql-row-level-security-rls)
- [ADR-BE-010: CSRF Protection & Strict CORS Boundaries](#adr-be-010-csrf-protection--strict-cors-boundaries)
- [ADR-BE-011: Webhook Cryptographic Signature Verification](#adr-be-011-webhook-cryptographic-signature-verification)
- [ADR-BE-012: Structured Logging Sanitization & PII/PHI Redaction](#adr-be-012-structured-logging-sanitization--piiphi-redaction)
- [ADR-BE-013: Immutable Regulatory Audit Trail & Non-Repudiation](#adr-be-013-immutable-regulatory-audit-trail--non-repudiation)
- [ADR-BE-014: Continuous Vulnerability Scanning & Supply Chain Hardening](#adr-be-014-continuous-vulnerability-scanning--supply-chain-hardening)

---

### ADR-BE-015: HL7 FHIR R4 Repository, Mappers & Central HAPI FHIR Server Integration

#### Status
Accepted & Implemented *(Manual `POST /v1/fhir/patients/:id/sync` Superseded in P4 by transactional `fhir_sync_outbox` + `GET /v1/fhir/me/$everything`)*

#### Context
HealthDastaan requires bidirectional healthcare interoperability adhering strictly to the HL7 FHIR Release 4 standard. An external central HAPI FHIR server is deployed at `https://fhir.healthdastaan.com/`. Clinical records must be accessible to external FHIR-compliant systems while enforcing Zero Client Trust, patient consent policies (`ConsentService.verifyClinicalAccess()`), and immutable historical versioning without leaking unconsented clinical data.

#### Decision
1. **Hybrid Architecture (Dynamic Mappers + Local Auditable Repository + Remote HAPI Sync)**:
   - Dynamic bi-directional mappers convert internal domain entities (`Patient`, `Observation`, `Encounter`, `Condition`, `DocumentReference`) to valid FHIR R4 JSON structures on-the-fly.
   - A local `fhir_resources` table persists FHIR resources with auto-incrementing `version_id` for immutable historical auditing.
   - A dedicated `HapiFhirClient` provides resilient synchronization (`PUT /<ResourceType>/<id>`) to the central HAPI FHIR server at `https://fhir.healthdastaan.com/`.
2. **Consent-Gated Clinical Access**:
   - Access to patient FHIR resources (including `$everything` bundle and single resource queries) strictly checks consent via `ConsentService.verifyClinicalAccess()`.
   - Patients have immediate self-access (`req.user.id === targetPatientId`). Practitioners and organizations must possess an active, non-withdrawn consent record for the relevant clinical categories.
3. **FHIR R4 Wire Protocol Compliance**:
   - Endpoints `/v1/fhir/patients/:id/$everything` and `/v1/fhir/:resourceType/:id` explicitly set `Content-Type: application/fhir+json; charset=utf-8`.
4. **Mandatory Automated Verification**:
   - Unit tests covering all mappers (`mappers.spec.ts`), repository queries (`fhir.repository.spec.ts`), service consent checks (`fhir.service.spec.ts`), and HTTP controllers (`fhir.controller.spec.ts`).
   - End-to-end integration tests (`test/fhir.e2e-spec.ts`) validating live PostgreSQL RLS, HAPI FHIR connectivity, and cross-patient consent denial.

---


### ADR-BE-014: Continuous Vulnerability Scanning & Supply Chain Hardening

#### Status
Accepted & Implemented

#### Context
Dependency vulnerabilities in Node.js packages present supply-chain risks.

#### Decision
1. Automated CI/CD security gate via GitHub Actions (`npm audit --audit-level=high`).
2. Docker multi-stage builds using unprivileged user execution (`USER node`) and minimal `node:20-alpine` base.

---


### ADR-BE-013: Immutable Regulatory Audit Trail & Non-Repudiation

#### Status
Accepted & Implemented

#### Context
Healthcare regulatory compliance (PECA 2016, PMDC) requires non-repudiable audit logs.

#### Decision
1. Append-only `audit_log` table storing `actorId`, `actionCode`, `resourceType`, `resourceId`, `metadata`, `ipAddress`.
2. Database-level trigger `audit_log_prevent_mutation` raises PL/pgSQL exception on `BEFORE UPDATE OR DELETE ON "audit_log"`, completely prohibiting log tampering.

---


### ADR-BE-012: Structured Logging Sanitization & PII/PHI Redaction

#### Status
Accepted & Implemented

#### Context
Server logs must never leak passwords, bearer tokens, CNICs, or patient credentials to stdout or disk.

#### Decision
1. `nestjs-pino` serializer strips request/response bodies from automated HTTP access logs.
2. Implemented `SanitizeLogInterceptor` (`src/common/interceptors/sanitize-log.interceptor.ts`):
   - Redacts keys: `password`, `token`, `secret`, `accessToken`, `refreshToken`, `authorization`.
   - Masks Pakistani CNIC: `42101-1234567-1` -> `42101-*******-1`.
   - Masks Phone numbers: `+923001234567` -> `+92300*****67`.
   - Masks Bearer tokens: `Bearer *****`.

---


### ADR-BE-011: Webhook Cryptographic Signature Verification

#### Status
Accepted & Implemented

#### Context
External webhooks (e.g. payment providers, external LIS systems) must authenticate payloads.

#### Decision
Created `verifyWebhookSignature` utility (`src/common/utils/webhook-signature.util.ts`):
- Computes HMAC-SHA256 digest over the raw request payload buffer.
- Compares signatures using constant-time `crypto.timingSafeEqual` to prevent timing attacks.

---


### ADR-BE-010: CSRF Protection & Strict CORS Boundaries

#### Status
Accepted & Implemented

#### Context
Cross-origin browser requests must be restricted to authenticated HealthDastaan frontend domains.

#### Decision
1. Whitelist explicit origins in `src/main.ts`:
   - `http://localhost:3000` (Local Next.js)
   - `http://localhost:3001` (Local Admin)
   - `http://localhost:5173` (Local Vite)
   - `https://healthdastaan.com` (Production Web)
   - `https://admin.healthdastaan.com` (Production Admin)
   - Dynamic regex matching `*.healthdastaan.com`.
2. Wildcard `origin: '*'` is disallowed when `credentials: true`.
3. Allowed methods: `GET, HEAD, PUT, PATCH, POST, DELETE, OPTIONS`.
4. Preflight headers: `Origin, X-Requested-With, Content-Type, Accept, Authorization, X-Request-Id`.

---


### ADR-BE-009: SQL Injection Prevention & PostgreSQL Row-Level Security (RLS)

#### Status
Accepted & Implemented

#### Context
SQL injection is fatal to PHR platforms.

#### Decision
1. Parameterized Prisma ORM queries for all operations. Raw SQL queries must use tagged template literals (`prisma.$queryRaw` tag); `prisma.$queryRawUnsafe` is forbidden.
2. PostgreSQL Row-Level Security (RLS) enforced across 23 clinical tables using session variables (`app.org_id`, `app.patient_id`).

---


### ADR-BE-008: Server-Side Request Forgery (SSRF) Defense on Outbound Calls

#### Status
Accepted & Implemented

#### Context
Outbound webhooks or external EHR integrations must never probe private networks (RFC 1918) or cloud metadata endpoints (`169.254.169.254`).

#### Decision
Created `SsrfFilterService` (`src/common/services/ssrf-filter.service.ts`):
- Enforces HTTP/HTTPS protocols.
- Resolves DNS hostname and checks all IP addresses against loopbacks (`127.0.0.0/8`, `::1`), private RFC 1918 (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), and cloud metadata (`169.254.169.254`, `fe80::/10`).
- Rejects requests resolving to internal IPs with `400 Bad Request`.

---


### ADR-BE-007: Clinical File Upload Validation & Stored XSS Prevention

#### Status
Accepted & Implemented

#### Context
Unrestricted file uploads risk stored XSS (embedded SVG `<script>` tags), file execution, or DoS through oversized payloads.

#### Decision
1. **5 MB Maximum File Size**: Enforced across clinical uploads.
2. **MIME Whitelist**: `application/pdf`, `image/jpeg`, `image/png`.
3. **Unconditional SVG Rejection**: Rejects any file with MIME `image/svg+xml` or extension `.svg`.
4. **Magic Byte Verification**: Verifies binary signatures for PDF (`%PDF`), JPEG (`\xFF\xD8\xFF`), and PNG (`\x89PNG\r\n\x1a\n`).
5. Implemented in `FileUploadValidator` (`src/common/validators/file-upload.validator.ts`) and `ClinicalFileUploadInterceptor` (`src/modules/phr/upload.interceptor.ts`).

---


### ADR-BE-006: Cryptographic Security, Password Hashing & National Identity Protection

#### Status
Accepted & Implemented

#### Context
Healthcare platforms store sensitive credentials and Pakistani National Identity Numbers (CNIC).

#### Decision
1. Passwords hashed using `bcrypt` (cost >= 10, recommended 12).
2. *(Reconciled with ADR-030 / `cnic-crypto.util.ts`)* Pakistani CNIC numbers are never stored in plaintext: `patient_identifiers.value` stores authenticated AES-256-GCM ciphertext (`CNIC_ENCRYPTION_KEY`, unique 12-byte nonce) and `patient_identifiers.lookup_hash` stores the deterministic HMAC-SHA256 fingerprint (`CNIC_HMAC_SECRET`) for indexed lookup and MPI deduplication.
3. Refresh token rotation with cryptographic SHA-256 hash storage and replay attack family revocation.

---


### ADR-BE-005: Broken Object-Level Authorization (BOLA / IDOR) Prevention

#### Status
Accepted & Required

#### Context
OWASP API Security #1 is Broken Object Level Authorization (BOLA). Users must not be able to access another user's clinical records by altering UUID path parameters.

#### Decision
Every service query retrieving patient records, clinical encounters, or observations scopes by the requester's identity (e.g. `patient: { userId: currentUser.id }` or active practitioner consent grant). Administrative access is restricted to verified super administrators and generates immutable audit records.

---


### ADR-BE-004: Anti-Enumeration & Standardized Generic Error Responses

#### Status
Accepted & Implemented

#### Context
Disclosing whether an email exists or exposing raw database driver errors facilitates account enumeration and information disclosure.

#### Decision
1. **Generic Authentication Rejection**:
   Login failures return an identical HTTP 401 Unauthorized with message `'Invalid email or password'`.
2. **Timing Equalization**:
   When `findUserByEmail` or `findUserByPhone` returns null, `AuthService` executes a dummy `bcrypt.compare(dto.password, DUMMY_BCRYPT_HASH)` ensuring constant time execution to prevent timing-based user enumeration.
3. **Global Sanitizing Exception Filter** (`GlobalExceptionFilter`):
   - Maps Prisma `P2002` (unique constraint) to `409 CONFLICT: A record with this identifier already exists`.
   - Maps Prisma `P2025` (not found) to `404 NOT_FOUND: Record not found`.
   - Maps Prisma `P2003` (foreign key) to `400 BAD_REQUEST: Invalid reference or foreign key relationship`.
   - In production (`process.env.NODE_ENV === 'production'`), generic unhandled errors are masked to `'An unexpected internal error occurred'`.

---


### ADR-BE-003: Multi-Tier Rate Limiting & Account Lockout Defense

#### Status
Accepted & Implemented

#### Context
Authentication endpoints (`/v1/auth/login`, `/v1/auth/register/*`) are targets for brute-force attacks and credential stuffing.

#### Decision
1. **Tier 1 (IP Level)**:
   `ThrottlerModule` v6 with global `ThrottlerGuard`. Login endpoint decorated with `@Throttle({ default: { limit: process.env.NODE_ENV === 'test' ? 1000 : 5, ttl: 60000 } })` ensuring strict 5 req/min in production while allowing automated test pipelines to pass.
2. **Tier 2 (Account Lockout)**:
   Track failed consecutive logins in database. 5 consecutive failed passwords results in a 15-minute temporary lockout (`lockedUntil`).

---


### ADR-BE-002: Multi-Tenant Healthcare Organizations & Facilities Governance

#### Status
Accepted & Implemented

#### Context
HealthDastaan supports multi-tenant healthcare facilities: Hospitals, Clinics, Diagnostic Laboratories, and Individual Doctor Practices. Each organization links doctors, clinical staff, and machine-to-machine OAuth2 clients for FHIR/EHR interoperability. A suspended or unverified facility must not be permitted to issue prescriptions, access patient encounters, or authenticate API clients.

#### Decision
1. **Organization Verification States**:
   `pending`, `verified`, `suspended`, `rejected`.
2. **Mutation Endpoint**:
   `PATCH /v1/admin/organizations/:id/status` accepts `status` and `reason` (minimum 5 characters).
3. **Cascade Token Revocation & Kill-Switch on Suspension**:
   Setting an organization to `suspended` or `rejected` automatically:
   - Updates the organization status in the database.
   - Batch-revokes all active OAuth2 client credentials (`status = 'revoked'`, `revokedAt = NOW()`) for that organization in `api_clients`.
   - Records an immutable `ORGANIZATION_STATUS_UPDATED` record into `audit_log`.

---


### ADR-BE-001: Strict DTO Whitelisting & Input Sanitization

#### Status
Accepted & Implemented

#### Context
The backend uses NestJS `ValidationPipe` with `whitelist: true` and `forbidNonWhitelisted: true`. When client forms transmit properties that are not explicitly decorated with `class-validator` annotations in backend DTOs (e.g. `CreateAdminDto`), NestJS throws `400 Bad Request: property <key> should not exist`. Conversely, missing validation on optional fields allows malformed input into the database.

#### Decision
1. **Global Validation Pipe Configuration** (`src/main.ts`):
   ```typescript
   app.useGlobalPipes(
     new ValidationPipe({
       whitelist: true,
       forbidNonWhitelisted: true,
       transform: true,
       transformOptions: { enableImplicitConversion: false },
       stopAtFirstError: false,
     })
   );
   ```
2. **Admin Provisioning DTO (`CreateAdminDto`) Canon Contract**:
   Configured with `@MaxLength(100)`, `@Transform` trim/lowercase, strong password regex (`/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/`), and phone validation regex (`/^(\+?[1-9]\d{7,14}|03\d{9})$/`).
3. **Payload Normalization Interceptor**:
   Created `PayloadNormalizationInterceptor` to recursively strip empty strings `""` or `null` from optional parameters before validation, avoiding invalid regex errors on blank form inputs.

---


## Part 3: Reusable Security Components & Developer Guide

The backend provides a suite of reusable, cross-cutting security utilities and interceptors located in `src/common/`:

### 1. `PayloadNormalizationInterceptor`
- **Location**: `src/common/interceptors/payload-normalization.interceptor.ts`
- **Purpose**: Strips empty strings `""` and `null` from optional DTO fields and trims string values, preventing class-validator regex errors on blank form submissions.
- **Usage**:
  ```typescript
  import { UseInterceptors } from '@nestjs/common';
  import { PayloadNormalizationInterceptor } from 'src/common/interceptors';

  @UseInterceptors(PayloadNormalizationInterceptor)
  @Controller('users')
  export class UsersController { ... }
  ```

### 2. `SanitizeLogInterceptor`
- **Location**: `src/common/interceptors/sanitize-log.interceptor.ts`
- **Purpose**: Redacts passwords, tokens, secrets, authorization headers, Pakistani CNIC numbers, and phone numbers in incoming and outgoing HTTP request payloads.
- **Usage**:
  ```typescript
  import { SanitizeLogInterceptor } from 'src/common/interceptors';

  // Apply to controller or use static helper directly:
  const safeData = SanitizeLogInterceptor.sanitize(untrustedObject);
  ```

### 3. `FileUploadValidator` & `ClinicalFileUploadInterceptor`
- **Location**:
  - `src/common/validators/file-upload.validator.ts`
  - `src/modules/phr/upload.interceptor.ts`
- **Purpose**: Enforces 5 MB file size limit, validates MIME whitelist (`application/pdf`, `image/jpeg`, `image/png`), rejects SVG files unconditionally, and verifies binary magic bytes for PDF, JPEG, and PNG.
- **Usage**:
  ```typescript
  import { FileUploadValidator } from 'src/common/validators';

  // In a controller receiving @UploadedFile():
  FileUploadValidator.validate(file);

  // Or use as a NestJS interceptor:
  @UseInterceptors(ClinicalFileUploadInterceptor)
  @Post('upload')
  uploadDocument(@UploadedFile() file: Express.Multer.File) { ... }
  ```

### 4. `SsrfFilterService`
- **Location**: `src/common/services/ssrf-filter.service.ts`
- **Purpose**: Validates outbound URLs and resolves destination IPs against private RFC 1918 ranges, loopback (`127.0.0.1`), link-local, and cloud metadata (`169.254.169.254`).
- **Usage**:
  ```typescript
  import { SsrfFilterService } from 'src/common/services/ssrf-filter.service';

  @Injectable()
  export class WebhookDispatcherService {
    constructor(private readonly ssrfFilter: SsrfFilterService) {}

    async sendWebhook(targetUrl: string, payload: any) {
      const validatedUrl = await this.ssrfFilter.validateOutboundUrl(targetUrl);
      // Proceed to execute outbound HTTP request safely
    }
  }
  ```

### 5. `verifyWebhookSignature`
- **Location**: `src/common/utils/webhook-signature.util.ts`
- **Purpose**: Constant-time HMAC-SHA256 signature verification against timing attacks.
- **Usage**:
  ```typescript
  import { verifyWebhookSignature } from 'src/common/utils/webhook-signature.util';

  const isValid = verifyWebhookSignature(rawBodyBuffer, secretKey, signatureHeader);
  if (!isValid) {
    throw new BadRequestException('Invalid webhook signature');
  }
  ```

---

## Part 4: Implementation & Verification Checklist

| ADR Key | Description | Priority | Target Subsystem / File | Status | Verification Suite |
| :--- | :--- | :---: | :--- | :---: | :--- |
| **ADR-BE-001** | Strict DTO Whitelisting & Normalization | **P0** | `src/modules/admin/dto/create-admin.dto.ts`, `src/main.ts` | **Complete** | `npm test` & `admin.e2e-spec.ts` |
| **ADR-BE-002** | Org Status Mutation & OAuth2 Revocation | **P0** | `src/modules/organizations/` | **Complete** | `organizations.service.spec.ts` & `organizations.e2e-spec.ts` |
| **ADR-BE-003** | Auth Rate Limiting & Account Lockout | **P0** | `src/modules/auth/auth.controller.ts` | **Complete** | `auth.controller.spec.ts` & `auth.e2e-spec.ts` |
| **ADR-BE-004** | Anti-Enumeration & Constant-Time Auth | **P0** | `src/modules/auth/auth.service.ts`, `GlobalExceptionFilter` | **Complete** | `global-exception.filter.spec.ts` & `auth.service.spec.ts` |
| **ADR-BE-005** | BOLA / IDOR Scoped Authorization | **P1** | `src/modules/phr/`, `src/common/guards/` | **Complete** | Domain controller specs |
| **ADR-BE-006** | CNIC Reversible AES-256-GCM Encryption & HMAC Indexing | **P1** | `src/modules/auth/`, `src/common/utils/cnic-crypto.util.ts` | **Complete** | `cnic-crypto.util.spec.ts` & `auth.service.spec.ts` |
| **ADR-BE-007** | Clinical File Upload & Magic Byte Sniffing | **P1** | `src/common/validators/file-upload.validator.ts`, `upload.interceptor.ts` | **Complete** | `file-upload.validator.spec.ts` |
| **ADR-BE-008** | Outbound SSRF Defense | **P2** | `src/common/services/ssrf-filter.service.ts` | **Complete** | `ssrf-filter.service.spec.ts` |
| **ADR-BE-009** | SQL Injection Prevention & RLS | **P1** | `prisma/migrations/`, `src/database/` | **Complete** | `database-rls.e2e-spec.ts` |
| **ADR-BE-010** | Strict CORS & Preflight Configuration | **P0** | `src/main.ts` | **Complete** | Production CORS test & e2e suites |
| **ADR-BE-011** | Constant-Time Webhook Verification | **P2** | `src/common/utils/webhook-signature.util.ts` | **Complete** | `ssrf-filter.service.spec.ts` |
| **ADR-BE-012** | Structured Logging Redaction & Sanitization | **P2** | `src/common/interceptors/sanitize-log.interceptor.ts` | **Complete** | `security-interceptors.spec.ts` |
| **ADR-BE-013** | Immutable Append-Only Audit Trail | **P1** | `prisma/migrations/20261027112746_constraints_indexes_triggers` | **Complete** | PostgreSQL DB triggers |
| **ADR-BE-014** | Vulnerability Scanning & Alpine Container | **P1** | `Dockerfile`, CI pipeline | **Complete** | Build & pipeline gates |
| **ADR-020** | Mandatory Documentation Synchronization & Zero Secrets | **P0** | `docs/README.md`, `docs/03-api/` | **Complete** | Automated secret audit & doc verification |
| **ADR-021** | Algorithmic Efficiency & Mandatory Server-Side Validation | **P0** | Global pipes, guards, repositories, caching | **Complete** | Code complexity analysis & unit specs |
| **ADR-022** | Mandatory Automated & E2E Testing Verification Upon API Changes | **P0** | All modules `*.spec.ts`, `test/*.e2e-spec.ts` | **Complete** | Jest test runner (`npm test`, `npm run test:e2e`) |
| **ADR-BE-015** | FHIR R4 Repository, Mappers & Central HAPI FHIR Server Integration | **P0** | `src/modules/fhir/` | **Complete** | `mappers.spec.ts`, `fhir.*.spec.ts` & `fhir.e2e-spec.ts` |
| **ADR-031** | Client Portals, Application Ecosystem & Target User Boundaries | **P0** | Platform Architecture, Nginx Routing, CORS | **Complete** | Cross-origin guards & domain specifications |
| **ADR-032** | Temporary Console OTP for Testing | **P1** | `src/modules/notifications/`, `src/modules/mail/`, `src/config/` | **Accepted (Temporary)** | `notifications.service.spec.ts`, `mail.service.spec.ts`, `auth.e2e-spec.ts` |
| **ADR-040** | Human-Only Commit Authorship | **P1** | `.githooks/`, `.github/workflows/commit-policy.yml` | **Accepted** | Hook and workflow behaviour tests |
| **ADR-042** | Lazy Auto-Offline & Slotless Time Requests (Part C) | **P1** | `availability-requests.service.ts`, `20261223200000_part_c_availability_and_requests` | **Accepted** | `availability-requests.service.spec.ts` |

### B6 closure notes for ADR-035 and ADR-036

Mapped profiles check active category, qualification and specialization relationships. Unmapped legacy profiles retain the documented compatibility path. Approval keeps the dates of retained qualifications and validates a supplied new or changed year against the practitioner's date of birth. The clinician's correction inbox remains the notification channel for record corrections. Reference activation and migration execution require separate approval.
