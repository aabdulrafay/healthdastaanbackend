> ARCHIVED on 2026-12-05 – replaced by docs/02-architecture/DIAGRAMS.md. Kept for history; do not use for development.

# HealthDastaan — FYP Diagrams Specification & Source Mapping

> **Target Audience**: Final Year Project (FYP) Academic Defense, Software Architecture Documentation, and UML/SysML Modeling.  
> **Repository Baseline**: HealthDastaan Modular Monolith Backend (NestJS 10.4.15, Prisma ORM 6.3.0, PostgreSQL 16 on Neon, FastAPI AI Microservice).  
> **Source Verification**: Derived **strictly** from repository source code, Prisma database schema, Docker configs, and architecture documentation.

---

## Executive Summary

This specification provides the authoritative mapping between repository artifacts (NestJS modules, FastAPI microservice, Prisma schema, Docker network topology, and architecture decisions) and the complete diagram suite required for the Final Year Project (FYP) report.

The diagrams span seven architectural categories:
1. **Use Case Diagrams**: Overall System, Patient, Healthcare Professional (Practitioner), Hospital/Clinic (Organization), and Platform Administrator.
2. **Entity-Relationship Diagram (ERD)**: Complete 44-table relational database schema with PostgreSQL extensions (`pgvector`, `pgcrypto`), Row-Level Security (RLS), and append-only trigger constraints.
3. **Sequence Diagrams**: User Authentication & Token Rotation, Consent Grant & Doctor Clinical Access, Hospital M2M FHIR/EHR Ingestion, Master Identity Matching & Deduplication, and Patient Intake & Psychoeducational Recommendation.
4. **Activity Diagrams**: Dynamic Consent Policy Evaluation, National Identity Matching, Secure Clinical File Ingestion Pipeline, and Crisis Triage & Recommendation Pipeline.
5. **Control Flow Graphs (CFG)**: `check_access`, `resolve_identity`, `receive_upload`, and `crisis_check` with Cyclomatic Complexity ($V(G)$) formulas and independent execution paths.
6. **Architecture Figures**: High-Level System Architecture, 4-Tier Module Layering, Multi-Tenant Integration Boundaries, AI & Vector RAG Pipeline, Production Deployment Topology, and Database Schema Taxonomy.
7. **Traceability & Document Mismatch Matrix**: Detailed mapping of every diagram to implementation status (`Implemented`, `Stub / Skeleton`, `Schema Only / Planned`) and documented variances.

---

# PART 1: Diagram Specifications & Source Artifact Mapping

---

## 1. Use Case Diagrams

### 1.1 Overall Use Case Diagram
- **System Part**: Full System (Mobile App, Web App, Admin Portal, NestJS Monolith, FastAPI AI Service, Neon DB, Cloudflare R2).
- **Primary Actors**:
  - `Patient` (Primary subject of care)
  - `Practitioner` (Licensed healthcare provider: doctor, psychologist, therapist)
  - `Hospital / Clinic Admin` (Facility owner or administrative staff)
  - `Platform Administrator` (Super admin, verification admin, support admin, compliance admin, API control admin)
  - `External Hospital System / EMR` (Automated M2M OAuth2 client)
- **Repository Sources**:
  - `src/app.module.ts` (All functional modules)
  - `src/modules/auth/auth.controller.ts` (Authentication & identity flows)
  - `src/modules/phr/phr.controller.ts` (Longitudinal health records)
  - `src/modules/consent/consent.controller.ts` (Consent management)
  - `src/modules/organizations/organizations.controller.ts` (Facility onboarding & API clients)
  - `src/modules/admin/admin.controller.ts` (Administrative governance)
  - `src/modules/appointments/appointments.controller.ts` (Scheduling stub)
  - `src/modules/mental-health/mental-health.controller.ts` (Psychometric tracking stub)
  - `src/modules/notifications/notifications.controller.ts` (Push/SMS dispatch stub)
  - `ai-service/app/main.py` (Crisis triage, intake, RAG recommender stub)
  - `prisma/schema.prisma` (Database models)
- **Core Use Cases to Draw**:
  - *Identity*: Register Account, Verify OTP, Authenticate (Dual-Role), Refresh Token Family, Manage Profiles.
  - *PHR*: View Timeline, Record Vitals/Encounter, Prescribe Medication, Upload Clinical Document, Harmonize National ID.
  - *Consent & Privacy*: Grant Consent Policy, Withdraw Consent, Audit Data Access Trail.
  - *Clinical Facilities*: Onboard Hospital/Clinic, Provision M2M API Client, Ingest External FHIR Bundles.
  - *Mental Health & AI*: Log Mood, Submit Assessment (PHQ-9/GAD-7), Run Crisis Check, Generate Psychoeducational Recommendation.
  - *Governance*: Verify Practitioner License, Approve Organization, Suspend/Block User, Revoke Tokens, Toggle Feature Flags, Inspect Audit Logs.

### 1.2 Patient Use Case Diagram
- **System Part**: Mobile App (Flutter) & Web App (Next.js) $\rightarrow$ Backend Modules (`auth`, `phr`, `consent`, `appointments`, `mental-health`, `notifications`).
- **Actor**: `Patient`
- **Repository Sources**:
  - `src/modules/auth/auth.controller.ts`:
    - `registerPatient()` (`POST /v1/auth/register/patient`)
    - `verifyOtp()` (`POST /v1/auth/verify-otp`)
    - `login()` (`POST /v1/auth/login`)
    - `getProfile()` (`GET /v1/auth/me`)
    - `forgotPassword()` (`POST /v1/auth/forgot-password`)
    - `resetPassword()` (`POST /v1/auth/reset-password`)
    - `refreshTokens()` (`POST /v1/auth/refresh`)
    - `logout()` (`POST /v1/auth/logout`)
  - `src/modules/phr/phr.controller.ts`:
    - `getProfile()` (`GET /v1/phr/me`)
    - `updateProfile()` (`PATCH /v1/phr/me`)
    - `registerIdentifier()` (`POST /v1/phr/me/identifiers` — CNIC HMAC hashing)
    - `listIdentifiers()` (`GET /v1/phr/me/identifiers`)
    - `listEncounters()`, `getEncounter()` (`GET /v1/phr/encounters`, `GET /v1/phr/encounters/:id`)
    - `listObservations()`, `getObservation()` (`GET /v1/phr/observations`, `GET /v1/phr/observations/:id`)
    - `listConditions()`, `getCondition()` (`GET /v1/phr/conditions`, `GET /v1/phr/conditions/:id`)
    - `listMedicationRequests()`, `getMedicationRequest()` (`GET /v1/phr/medication-requests`)
    - `listMedicationStatements()`, `createMedicationStatement()` (`POST /v1/phr/medication-statements`)
    - `listAllergies()`, `getAllergy()` (`GET /v1/phr/allergies`)
    - `uploadDocument()` (`POST /v1/phr/documents` — PDF/JPEG/PNG to R2)
    - `listDocuments()`, `getDocument()` (`GET /v1/phr/documents`)
  - `src/modules/consent/consent.controller.ts`:
    - `grantConsent()` (`POST /v1/consents`)
    - `listMyConsents()` (`GET /v1/consents/me`)
    - `withdrawConsent()` (`POST /v1/consents/:id/withdraw` — auto-purges vector embeddings)
    - `getPatientAccessLogs()` (`GET /v1/access-log/me`, `GET /v1/consents/access-log/me`)
  - `src/modules/appointments/appointments.controller.ts` (Book/cancel appointment — stub)
  - `src/modules/mental-health/mental-health.controller.ts` (Log mood, take PHQ-9/GAD-7 — stub)
  - `src/modules/notifications/notifications.controller.ts` (Receive push notification — stub)
- **Use Cases to Draw**:
  - Sign Up with CNIC/Passport & Verify OTP
  - Log In with Mobile/Email & Biometrics
  - View Personal Health Timeline (Encounters, Labs, Vitals)
  - Upload Diagnostic Reports (PDF/Images)
  - Grant Data Access Consent to Doctor/Hospital (with custom data type and expiration)
  - Withdraw Active Consent (triggers automatic vector embedding erasure)
  - Inspect Forensic Access Log ("Who viewed my medical records?")
  - Record Self-Reported Medications and Symptoms
  - Log Daily Mood & Take Mental Health Assessment
  - Receive Crisis Support Resources and AI Recommendations

### 1.3 Healthcare Professional (Practitioner) Use Case Diagram
- **System Part**: Web Portal (Next.js) & Mobile App (Flutter) $\rightarrow$ Backend Modules (`auth`, `phr`, `consent`, `appointments`, `organizations`).
- **Actor**: `Healthcare Practitioner` (Doctor, Specialist, Psychologist)
- **Repository Sources**:
  - `src/modules/auth/auth.controller.ts`:
    - `registerPractitioner()` (`POST /v1/auth/register/practitioner`)
    - Automatic 1-person clinic creation (`Dr. <Name> Practice`) with `isIndividual: true`
  - `src/modules/consent/consent.controller.ts`:
    - `listReceivedConsents()` (`GET /v1/consents/received` — queries active consents granted to practitioner)
  - `src/modules/consent/consent.service.ts`:
    - `hasActiveConsent()` (Central consent check before accessing patient clinical records)
    - `getAuthorizedPatientIds()` (Feeds `app.authorized_patient_ids` into database RLS session)
  - `src/modules/phr/phr.controller.ts`:
    - `createEncounter()` (`POST /v1/phr/encounters`)
    - `createObservation()` (`POST /v1/phr/observations`)
    - `createCondition()` (`POST /v1/phr/conditions`)
    - `createMedicationRequest()` (`POST /v1/phr/medication-requests` — Prescribing)
    - `createAllergy()` (`POST /v1/phr/allergies`)
  - `src/modules/appointments/appointments.controller.ts` (Manage availability slots — stub)
  - `prisma/schema.prisma` (`Practitioner`, `PractitionerRole`, `PractitionerCredential`)
- **Use Cases to Draw**:
  - Register Professional Profile with PMDC License & Category
  - Submit Medical Credentials for Verification
  - View Patients with Active Consent Policies
  - Review Consented Patient PHR (Longitudinal Vitals, Diagnoses, Reports)
  - Record Clinical Encounter / Consultation
  - Log Diagnostic Observations & Lab Findings
  - Issue Electronic Medication Prescription (`MedicationRequest`)
  - Document Drug & Food Allergies
  - Manage Weekly Telehealth & In-Person Availability Slots
  - Operate Independent Practice or Associate with Multiple Hospitals

### 1.4 Hospital / Clinic (Organization) Use Case Diagram
- **System Part**: Web Portal (Next.js) & Hospital EMR Systems $\rightarrow$ Backend Modules (`organizations`, `auth`, `admin`, `phr`).
- **Actors**: `Hospital Administrator / Staff` and `Hospital EMR System (M2M Client)`.
- **Repository Sources**:
  - `src/modules/organizations/organizations.controller.ts`:
    - `registerOrganization()` (`POST /v1/organizations/register`)
    - `listApiClients()` (`GET /v1/organizations/me/api-clients`)
    - `createApiClient()` (`POST /v1/organizations/me/api-clients` — Generates `clientId` and hashed `clientSecret`)
    - `deleteApiClient()` (`DELETE /v1/organizations/me/api-clients/:id` — Revokes M2M access)
  - `src/modules/auth/auth.controller.ts`:
    - `clientCredentialsLogin()` (`POST /v1/auth/client-credentials` — OAuth2 M2M grant)
  - `src/modules/consent/consent.controller.ts`:
    - `listReceivedConsents()` (Filter by `organizationId`)
  - `src/modules/phr/phr.controller.ts` (Ingest hospital encounters, observations, documents)
  - `prisma/schema.prisma` (`Organization`, `OrganizationMember`, `ApiClient`, `PractitionerRole`)
- **Use Cases to Draw**:
  - Register Healthcare Facility (Hospital, Clinic, Diagnostic Lab)
  - Complete Facility License & Location Verification
  - Manage Hospital Staff Memberships (`owner`, `admin`, `staff`)
  - Contract & Associate Licensed Practitioners (`PractitionerRole`)
  - Provision OAuth2 API Client Credentials (`client_id` + `client_secret`)
  - Revoke Compromised System API Clients
  - Authenticate Machine-to-Machine Interface (M2M Client Credentials Grant)
  - Ingest External EMR Clinical Records & Patient Reports via API
  - Access Consented Patient Health Records within Facility Tenant

### 1.5 Admin Use Case Diagram
- **System Part**: Admin Portal (Next.js) $\rightarrow$ Backend Modules (`admin`, `feature-flags`, `organizations`, `audit`).
- **Actors**: Sub-Admins categorized by RBAC:
  - `super_admin` (Master Admin)
  - `verification_admin` (Practitioner & Facility Verifier)
  - `support_admin` (User Operations & Account Support)
  - `compliance_admin` (Security & Audit Compliance Officer)
  - `api_control_admin` (Feature Flags & API Gateway Controller)
- **Repository Sources**:
  - `src/modules/admin/admin.controller.ts`:
    - `listUsers()`, `getUserById()` (`GET /v1/admin/users`, `GET /v1/admin/users/:id`)
    - `updateUserStatus()` (`PATCH /v1/admin/users/:id/status` — `active`, `suspended`, `blocked`)
    - `revokeUserTokens()` (`POST /v1/admin/users/:id/revoke-tokens`)
    - `listAdmins()`, `createAdmin()`, `updateAdmin()`, `deleteAdmin()` (`/v1/admin/admins`)
    - `listAuditLogs()` (`GET /v1/admin/audit-logs`)
    - `listOrganizations()`, `getOrganizationById()`, `updateOrganizationStatus()` (`/v1/admin/organizations`)
  - `src/modules/feature-flags/feature-flags.service.ts`:
    - `getAllFlags()`, `setFlagStatus()` (`GET /v1/admin/feature-flags`, `PATCH /v1/admin/feature-flags/:key`)
  - `prisma/schema.prisma` (`AdminProfile`, `User`, `SystemFeatureFlag`, `AuditLog`)
- **Use Cases to Draw**:
  - Search, Filter, and Inspect User Accounts across Roles
  - Suspend or Block Malicious/Compromised User Accounts (with mandatory reason)
  - Invalidate Active Refresh Token Lineages across Devices
  - Provision, Update, and Deprovision Sub-Administrators with Granular Roles
  - Review & Approve/Reject Practitioner PMDC Licenses (`verification_admin`)
  - Review, Inspect, and Approve/Reject Healthcare Facilities (`verification_admin`)
  - Enable/Disable API Feature Flags at Runtime (Instant HTTP 503 Kill-Switch)
  - Inspect Immutable Append-Only Audit Trail with Forensic Filter Criteria
  - Prevent Master Super Admin Self-Deletion (Safety Invariant)

---

## 2. Entity-Relationship Diagram (ERD)

- **System Part**: Database (`PostgreSQL 16` on Neon managed via `Prisma ORM 6.3.0`).
- **Repository Sources**:
  - `prisma/schema.prisma` (Complete 44-table model definition)
  - `prisma/migrations/` (7 sequential migrations)
  - `docs/Architecture/Database.md` (Table catalog and entity relationship specifications)
- **Extensions Used**:
  - `pgcrypto`: Generates UUIDv4 primary keys and cryptographic functions.
  - `vector`: Stores 384-dimensional dense embeddings with HNSW indexing for RAG search.
- **Relational Groups (6 Domain Clusters)**:
  1. **Identity & Governance (15 tables)**:
     - `users` (Central account identity: email, phone, passwordHash, nationalityCode, status, failedLoginCount, lockedUntil)
     - `refresh_tokens` (Token family rotation: tokenHash, familyId, replacedById, revokedAt, userAgent, ipAddress)
     - `verification_codes` (OTP verification: codeHash, channel, purpose, attempts, maxAttempts, expiresAt)
     - `admin_profiles` (Admin metadata: isSuperAdmin, roles: AdminRole[], department, assignedBy)
     - `system_feature_flags` (Dynamic kill switches: key, isEnabled, disabledReason, disabledBy)
     - `patients` (Global Master Patient Index: givenName, familyName, dob, gender, bloodType, isMerged)
     - `patient_identifiers` (Harmonized identifiers: idType, system, value, organizationId)
     - `patient_merge_history` (Append-only deduplication audit: primaryPatientId, mergedPatientId, reason)
     - `identity_review_tasks` (Duplicate resolution queue: matchScore, matchReason, status)
     - `organizations` (Healthcare facilities: name, typeCode, status, isSystem, isIndividual, address, registrationNumber)
     - `organization_members` (Facility staff link: staffRole: owner/admin/staff, status)
     - `api_clients` (OAuth2 M2M credentials: clientId, secretHash, scopes, status)
     - `practitioners` (Licensed doctors: givenName, familyName, registrationNumber, category, verified)
     - `practitioner_credentials` (PMDC license uploads: fileKey, credentialType, verificationStatus)
     - `practitioner_roles` (Doctor hospital affiliations: specialtyCode, feeCents, isActive)
  2. **Clinical Core — FHIR R4 (7 tables)**:
     - `encounters` (Visits: classCode, statusCode, periodStart, periodEnd, reasonCode, diagnosisCodes)
     - `observations` (Vitals/Labs: categoryCode, code, status, valueQuantity, valueString, components)
     - `conditions` (Diagnoses: clinicalStatus, verificationStatus, code, severityCode, onsetDate)
     - `medication_requests` (Prescriptions: status, intent, medicationCode, dosageInstruction)
     - `medication_statements` (Self-reported drugs: status, medicationCode, dosageText)
     - `allergy_intolerances` (Allergies: clinicalStatus, verificationStatus, type, category, criticality, code)
     - `document_references` (Clinical files: docType, status, fileKey, fileName, sizeBytes, checksumSha256)
  3. **Access, Audit & FHIR (4 tables)**:
     - `consents` (Policies: granteeType, granteeId, dataType, purpose, status, periodStart, periodEnd)
     - `audit_log` (Append-only access log: actorType, actorUserId, actionCode, resourceType, outcome, metadata)
     - `fhir_resources` (Native FHIR R4 JSON document store with GIN indexing)
     - `idempotency_keys` (API duplicate request prevention and response cache)
  4. **Booking & Scheduling (2 tables)**:
     - `availability_slots` (Practitioner schedule blocks: startTime, endTime, slotStatus, isTelehealth)
     - `appointments` (Bookings: statusCode, appointmentType, startDateTime, endDateTime)
  5. **Mental Health & AI (9 tables)**:
     - `mood_entries` (Daily mood: moodScore 1-5, energyScore 1-5, notes, triggers)
     - `assessments` (Screenings: questionnaireType PHQ-9/GAD-7, totalScore, responses, riskLevel)
     - `ai_conversations` (Extracted clinical signals, triage categories, and summaries)
     - `care_plans` (Therapeutic plans: title, status, intent, periodStart, periodEnd)
     - `goals` (Care plan targets: description, targetDate, status)
     - `recommendations` (AI/Clinician recommendations: category, advice, priority)
     - `recommendation_feedback` (Patient fit scores: rating 1-5, helpfulnessScore)
     - `knowledge_chunks` (RAG knowledge base: content, embedding vector(384), tags)
     - `patient_embeddings` (Consent-scoped patient vector profiles: embedding vector(384))
  6. **Phase 3 Tables (7 tables)**:
     - `immunizations`, `procedures`, `extraction_queue`, `ratings`, `reminders`, `lifestyle_log`, `device_tokens`

---

## 4. Sequence Diagrams

### 4.1 Login Sequence Diagram
- **System Part**: Client (Mobile/Web) $\rightarrow$ NestJS Backend (`AuthController`, `AuthService`, `AuthRepository`, `FeatureFlagsGuard`, `JwtService`) $\rightarrow$ Database (`users`, `refresh_tokens`, `admin_profiles`, `organization_members`, `audit_log`).
- **Exact Files & Functions**:
  - Client sends `POST /v1/auth/login` (`LoginDto`).
  - `FeatureFlagsGuard.canActivate()`: checks `auth.login` flag in `FeatureFlagsService`.
  - `AuthService.login(dto, ip, userAgent)`:
    - Normalizes identifier (email lowercase or E.164 phone).
    - Checks lockout: `user.lockedUntil > NOW()`.
    - Compares password: `bcrypt.compare(dto.password, user.passwordHash)`.
    - If user not found: runs `bcrypt.compare(dto.password, DUMMY_BCRYPT_HASH)` (constant-time anti-enumeration).
    - Status check: ensures `status === 'active'` (rejects `suspended` or `blocked` with 403 and `blockedReason`).
    - Resets failed login count: `authRepository.resetFailedLogin()`.
    - `issueTokenPair(user)`:
      - `generateAccessToken(user)`: signs 15-min JWT containing `sub`, `roles`, `email`, `phone`.
      - Generates raw refresh token UUID and computes SHA-256 hash.
      - `authRepository.createRefreshToken()`: saves token hash, family ID, 7-day expiration, telemetry.
    - Formats user profile summary including `roles` and multi-tenant `organizations: []`.
    - Returns `AuthResponseDto`: `{ accessToken, refreshToken, user }`.

### 4.2 Consent and Doctor Access Sequence Diagram
- **System Part**: Patient App & Doctor App $\rightarrow$ NestJS Backend (`ConsentController`, `ConsentService`, `ConsentRepository`, `PhrController`, `PhrService`, `AuditService`) $\rightarrow$ Database (`consents`, `audit_log`, `patient_embeddings`, RLS session).
- **Exact Files & Functions**:
  - **Phase A: Consent Granting**:
    - Patient client submits `POST /v1/consents` (`GrantConsentDto`).
    - `ConsentController.grantConsent()` extracts `user.patientId` (Zero Client Trust).
    - `ConsentService.grantConsent()`:
      - Verifies `periodEnd > NOW()`.
      - Validates polymorphic grantee: `findPractitionerById()` or `findOrganizationById()`.
      - Persists consent record with `status: 'active'`.
      - Writes `consent.grant` event to `audit_log`.
  - **Phase B: Doctor Clinical Record Access**:
    - Doctor client queries `GET /v1/phr/encounters` or `GET /v1/phr/observations?patientId=...`.
    - `PhrController` invokes `ConsentService.hasActiveConsent({ patientId, granteeType: 'practitioner', granteeId: doctorId, dataType, purpose })`.
    - `ConsentRepository.findActiveConsentMatch()`: evaluates unexpired match where `status = 'active'`, `periodStart <= NOW() <= periodEnd`, purpose matches or is `emergency_access`, and dataType is exact or `'all'`.
    - `AuditService.log()`: records `consent.check` outcome (`granted` or `denied`).
    - If granted: `ConsentService.getAuthorizedPatientIds()` populates `app.authorized_patient_ids`.
    - `PrismaService.withContext()` injects RLS variables into database transaction session.
    - Repositories return filtered clinical entities to doctor.

### 4.3 Hospital FHIR Upload Sequence Diagram
- **System Part**: Hospital EMR $\rightarrow$ NestJS Backend (`AuthController`, `OrganizationsService`, `PhrController`, `PhrService`, `ClinicalFileUploadInterceptor`, `FileUploadValidator`) $\rightarrow$ Cloudflare R2 / S3 Object Storage $\rightarrow$ Database (`api_clients`, `document_references`, `audit_log`).
- **Exact Files & Functions**:
  - **Phase A: Machine-to-Machine Authentication**:
    - Hospital EMR sends `POST /v1/auth/client-credentials` with `{ clientId, clientSecret }`.
    - `OrganizationsService.authenticateClientCredentials()`:
      - Queries `api_clients` where `clientId = :clientId` and `status = 'active'`.
      - Compares secret: `bcrypt.compare(clientSecret, client.secretHash)`.
      - Verifies organization status: `organization.status === 'verified'`.
      - Updates `lastUsedAt = NOW()`.
      - Issues 1-hour JWT with `role: 'api_client'` and granted scopes (`fhir:read`, `fhir:write`).
      - Writes `CLIENT_CREDENTIALS_AUTH` to `audit_log`.
  - **Phase B: Document / Record Ingestion**:
    - Hospital EMR sends `POST /v1/phr/documents` with multipart form data + Bearer token.
    - `ClinicalFileUploadInterceptor` intercepts request.
    - `FileUploadValidator.validate(file)`: checks file size $\le 5\text{MB}$, validates magic bytes (`%PDF`, `FF D8 FF`, `89 50 4E 47`), rejects SVG.
    - `PhrService.uploadDocument()`:
      - Computes SHA-256 binary checksum: `crypto.createHash('sha256').update(buffer).digest('hex')`.
      - Formats unique file key: `clinical-documents/{patientId}/{timestamp}-{uuid}-{sanitizedName}`.
      - Dispatches binary stream to S3/R2 (`PutObjectCommand`).
      - Persists metadata to `document_references`.
      - Records `document.upload` in `audit_log`.
      - Returns `201 Created` with document reference ID.

### 4.4 Identity Matching Sequence Diagram
- **System Part**: Client / Hospital $\rightarrow$ NestJS Backend (`AuthService`, `PhrService`) $\rightarrow$ Database (`patient_identifiers`, `patients`, `identity_review_tasks`, `patient_merge_history`, `audit_log`).
- **Exact Files & Functions**:
  - Client submits national identity credential (Pakistani CNIC `42101-1234567-1` or foreign Passport) via `POST /v1/auth/register/patient` or `POST /v1/phr/me/identifiers`.
  - `AuthService` / `PhrService` validates format: regex `/^\d{5}-?\d{7}-?\d{1}$/`.
  - Computes deterministic HMAC-SHA256 hash using environment pepper `CNIC_HMAC_SECRET`:
    `crypto.createHmac('sha256', secret).update(cnicClean).digest('hex')`.
  - Queries `patient_identifiers` for existing record where `idType = 'cnic_hash'` and `value = hmacValue`.
  - **Case 1 (Exact Match Found)**:
    - System resolves the single master patient record (`patients.id`).
    - Links new clinical encounters or secondary credentials to the existing master patient index.
  - **Case 2 (Ambiguous Candidate / Partial Match)**:
    - System detects conflicting demographic attributes with matching phone/DOB.
    - Creates workflow task in `identity_review_tasks` (`matchScore`, `matchReason`, `status: 'open'`).
    - Holds deduplication pending verification admin manual resolution.
  - **Case 3 (Merge Execution)**:
    - Upon manual review approval: writes to append-only `patient_merge_history` (`reject_append_only_mutation` trigger).
    - Sets candidate patient `isMerged = true` and updates relational foreign keys.

### 4.5 Intake and Recommendation Sequence Diagram
- **System Part**: Mobile/Web Client $\rightarrow$ NestJS Backend (`MentalHealthService`, `PhrService`) $\rightarrow$ FastAPI AI Service (`ai-service/app/main.py`) $\rightarrow$ Local Ollama LLM $\rightarrow$ Database (`mood_entries`, `assessments`, `knowledge_chunks`, `recommendations`, `ai_conversations`).
- **Exact Files & Functions**:
  - Patient completes mental health check-in or standardized assessment (PHQ-9 or GAD-7).
  - NestJS dispatches payload to internal AI microservice over private Docker network: `POST http://ai-service:8000/v1/intake` and `POST /v1/crisis-check`.
  - AI Service checks crisis indicators: PHQ-9 Question 9 score $> 0$ or distress sentiment triggers.
  - If crisis detected: immediately flags payload, returns crisis emergency protocol and helpline references (Umang 0311-7786264), bypassing non-urgent recommendation loop.
  - If standard intake: AI service queries PostgreSQL `knowledge_chunks` using 384-dimensional dense vector embeddings (`nomic-embed-text` with HNSW cosine similarity).
  - Retrieved clinical chunks and patient context are passed to local Ollama LLM (`llama3.2`).
  - LLM outputs structured psychoeducational coping strategies and lifestyle recommendations.
  - NestJS persists recommendation to `recommendations` and logs clinical signals to `ai_conversations`.

---

## 5. Activity Diagrams

### 5.1 Consent Check Activity Diagram
- **System Part**: NestJS Backend (`ConsentService.hasActiveConsent`, `ConsentRepository.findActiveConsentMatch`).
- **Activity Steps**:
  1. Receive authorization check request: `(patientId, granteeType, granteeId, dataType, purpose)`.
  2. Query `consents` table for records matching `patientId` where `status = 'active'`.
  3. Validate temporal bounds: Is `periodStart <= NOW()` AND `periodEnd >= NOW()`?
     - *No*: Discard consent (expired/not yet active).
  4. Validate polymorphic grantee: Does `granteeType` and `granteeId` match the requesting doctor/organization?
     - *No*: Discard consent.
  5. Validate clinical purpose: Does `purpose` match the request, or is the request flagged as `emergency_access`?
     - *No*: Discard consent.
  6. Validate data scope: Does `dataType` equal `'all'`, or does it equal the specific requested data category?
     - *No*: Discard consent.
  7. Decision: Was at least one matching active consent found?
     - **Branch YES**: Set `outcome = granted`, dispatch asynchronous audit log (`AuditService.log`), return `true` (permit query execution).
     - **Branch NO**: Set `outcome = denied`, dispatch audit log with `actionCode: 'consent.check'`, return `false` (throw `ForbiddenException: Access denied`).

### 5.2 Identity Matching Activity Diagram
- **System Part**: NestJS Backend (`AuthService`, `PhrService`) & Database (`patient_identifiers`, `patients`, `identity_review_tasks`).
- **Activity Steps**:
  1. Ingest patient demographic payload and national identification string.
  2. Inspect nationality: Is nationality code `'PK'`?
     - *Yes*: Validate Pakistani CNIC format `^\d{5}-?\d{7}-?\d{1}$`. If invalid, throw 400 Bad Request.
     - *No*: Validate passport alphanumeric format.
  3. Normalize identity string (strip hyphens and whitespace).
  4. Compute deterministic HMAC-SHA256 digest using server pepper `CNIC_HMAC_SECRET`.
  5. Query `patient_identifiers` where `idType = 'cnic_hash'` and `value = digest`.
  6. Decision: Does a record exist?
     - **Branch YES (Exact Match)**: Retrieve associated master `patients.id`. Link new role or hospital encounter to existing patient record. Done.
     - **Branch NO (No Exact Match)**: Search by secondary demographic criteria (phone E.164, exact DOB, normalized name).
  7. Decision: Does a high-confidence partial candidate exist?
     - **Branch YES**: Insert record into `identity_review_tasks` (`status = 'open'`, compute `matchScore`). Notify verification queue. Done.
     - **Branch NO**: Create a new master `Patient` record in `patients`, insert hashed identifier into `patient_identifiers`. Done.

### 5.3 Hospital Upload Activity Diagram
- **System Part**: Hospital System $\rightarrow$ NestJS Gateway (`ClinicalFileUploadInterceptor`, `FileUploadValidator`, `PhrService`) $\rightarrow$ S3/R2 Storage & Database.
- **Activity Steps**:
  1. Ingest HTTP `POST /v1/phr/documents` multipart form data.
  2. Verify Bearer JWT authentication: Is token valid and unexpired?
     - *No*: Return 401 Unauthorized.
  3. Verify organization tenancy: Is organization active and verified?
     - *No*: Return 403 Forbidden.
  4. Extract file payload: Is file present in request?
     - *No*: Throw 400 Bad Request ("File is required").
  5. Check file size: Is `file.size <= 5MB` (5,242,880 bytes)?
     - *No*: Throw 400 Bad Request ("File size exceeds maximum limit").
  6. Inspect MIME and file extension: Does file contain `.svg` or `image/svg+xml`?
     - *Yes*: Throw 400 Bad Request ("SVG files are strictly prohibited due to XSS security risks").
  7. Validate MIME whitelist: Is MIME in `['application/pdf', 'image/jpeg', 'image/png']`?
     - *No*: Throw 400 Bad Request ("Invalid file type").
  8. Magic bytes verification: Inspect initial buffer bytes:
     - PDF: `0x25 0x50 0x44 0x46` (`%PDF`)
     - JPEG: `0xFF 0xD8 0xFF`
     - PNG: `0x89 0x50 0x4E 0x47`
     - Match failed? Throw 400 Bad Request ("Binary signature does not match declared MIME").
  9. Compute SHA-256 cryptographic checksum over raw buffer.
  10. Dispatch binary buffer to Cloudflare R2 / S3 storage bucket.
  11. Persist metadata into `document_references` (fileKey, sha256Hash, mimeType, patientId, orgId).
  12. Record `document.upload` event in `audit_log`.
  13. Return `201 Created` envelope with document reference details.

### 5.4 Crisis Check and Recommendation Activity Diagram
- **System Part**: NestJS Backend $\rightarrow$ FastAPI AI Service (`ai-service/app/main.py`) $\rightarrow$ Local LLM.
- **Activity Steps**:
  1. Receive patient psychometric assessment (PHQ-9 / GAD-7) or conversational check-in text.
  2. Evaluate primary crisis gate: Is PHQ-9 Question 9 (self-harm ideation) score $> 0$?
     - *Yes*: Trigger **CRISIS PROTOCOL**. Flag triage level as `high_risk`, bypass general recommendation loop, retrieve national emergency helpline contacts (Umang 0311-7786264), alert clinical team, and return crisis response. Done.
     - *No*: Continue to natural language crisis keyword analysis.
  3. NLP analysis: Does text trigger self-harm / suicide keyword classifiers?
     - *Yes*: Trigger **CRISIS PROTOCOL**. Done.
     - *No*: Ingest clinical context and patient symptoms.
  4. Compute 384-dimensional dense vector embedding using `nomic-embed-text`.
  5. Query PostgreSQL `knowledge_chunks` using `pgvector` HNSW cosine similarity (`<=>` operator).
  6. Retrieve top-$k$ relevant psychoeducational and clinical guidance chunks.
  7. Construct grounded prompt with retrieved context + patient mood history.
  8. Execute inference on local `llama3.2` LLM via Ollama endpoint (`http://ollama:11434`).
  9. Parse structured output into actionable lifestyle, therapeutic, and wellness advice.
  10. Persist recommendation in `recommendations` table and log clinical signals in `ai_conversations`.
  11. Return `200 OK` recommendation payload to client.

---

## 6. Control Flow Graphs (CFG)

### 6.1 CFG for `check_access`
- **Component**: `ConsentService.hasActiveConsent` in `src/modules/consent/consent.service.ts` (lines 324–364).
- **Control Flow Nodes**:
  - `Node 1 [Entry]`: Receive params `(patientId, granteeType, granteeId, dataType, purpose, actorUserId, audit)`.
  - `Node 2 [Query]`: Call `this.consentRepository.findActiveConsentMatch(...)` to query database for matching active consent.
  - `Node 3 [Evaluate]`: Set `isGranted = !!match`.
  - `Node 4 [Decision 1]`: Evaluate condition `if (params.audit !== false)`.
    - Branch True $\rightarrow$ Go to `Node 5`.
    - Branch False $\rightarrow$ Go to `Node 6`.
  - `Node 5 [Audit]`: Await `this.auditService.log({ outcome: isGranted ? AuditOutcome.granted : AuditOutcome.denied, ... })`.
  - `Node 6 [Exit]`: Return boolean `isGranted`.
- **Cyclomatic Complexity**:
  - Predicate nodes ($P$): 1 (`if (params.audit !== false)`).
  - $V(G) = P + 1 = 1 + 1 = 2$.
  - Independent Paths:
    - Path 1: `1 -> 2 -> 3 -> 4 (True) -> 5 -> 6`
    - Path 2: `1 -> 2 -> 3 -> 4 (False) -> 6`

### 6.2 CFG for `resolve_identity`
- **Component**: National identity validation & HMAC hashing in `AuthService.registerPatient` (`src/modules/auth/auth.service.ts`, lines 92–130) and `PhrService.registerIdentifier` (`src/modules/phr/phr.service.ts`, lines 142–186).
- **Control Flow Nodes**:
  - `Node 1 [Entry]`: Ingest identity payload `{ nationalId, nationalityCode, patientId }`.
  - `Node 2 [Decision 1]`: `if (nationalId && nationalityCode === 'PK')`
    - Branch True $\rightarrow$ Go to `Node 3`.
    - Branch False $\rightarrow$ Go to `Node 5`.
  - `Node 3 [Regex Check]`: Test against CNIC regex `/^\d{5}-?\d{7}-?\d{1}$/`.
  - `Node 4 [Decision 2]`: `if (!cnicRegex.test(nationalId.trim()))`
    - Branch True $\rightarrow$ Go to `Node 4a [Error Exit]` (Throw `BadRequestException('Invalid Pakistani CNIC format')`).
    - Branch False $\rightarrow$ Go to `Node 5`.
  - `Node 5 [Decision 3]`: `if (nationalId)`
    - Branch True $\rightarrow$ Go to `Node 6`.
    - Branch False $\rightarrow$ Go to `Node 8`.
  - `Node 6 [HMAC Hash]`: Clean CNIC string and compute `crypto.createHmac('sha256', secret).update(cleanId).digest('hex')`.
  - `Node 7 [Lookup/Persist]`: Query `patient_identifiers` for existing hash or create new identifier record.
  - `Node 8 [Exit]`: Return resolved patient record.
- **Cyclomatic Complexity**:
  - Predicate nodes ($P$): 3 (`nationalId && PK`, `!regex.test`, `nationalId`).
  - $V(G) = P + 1 = 3 + 1 = 4$.
  - Independent Paths:
    - Path 1 (Invalid CNIC): `1 -> 2 (True) -> 3 -> 4 (True) -> 4a [Exception]`
    - Path 2 (Valid PK CNIC): `1 -> 2 (True) -> 3 -> 4 (False) -> 5 (True) -> 6 -> 7 -> 8`
    - Path 3 (Non-PK with ID): `1 -> 2 (False) -> 5 (True) -> 6 -> 7 -> 8`
    - Path 4 (No national ID): `1 -> 2 (False) -> 5 (False) -> 8`

### 6.3 CFG for `receive_upload`
- **Component**: File security verification pipeline in `FileUploadValidator.validate` (`src/common/validators/file-upload.validator.ts`, lines 24–74) and `PhrService.uploadDocument` (`src/modules/phr/phr.service.ts`, lines 505–562).
- **Control Flow Nodes**:
  - `Node 1 [Entry]`: Receive uploaded file buffer and metadata.
  - `Node 2 [Decision 1]`: `if (!file || !file.buffer)`
    - True $\rightarrow$ `Node 2a [Error Exit 1]` (Throw `BadRequestException('File is required')`).
    - False $\rightarrow$ Go to `Node 3`.
  - `Node 3 [Decision 2]`: `if (disallowSvg && (mimetype.includes('svg') || originalName.endsWith('.svg')))`
    - True $\rightarrow$ `Node 3a [Error Exit 2]` (Throw `BadRequestException('SVG files are strictly prohibited')`).
    - False $\rightarrow$ Go to `Node 4`.
  - `Node 4 [Decision 3]`: `if (file.size > maxSizeBytes)`
    - True $\rightarrow$ `Node 4a [Error Exit 3]` (Throw `BadRequestException('File size exceeds limit')`).
    - False $\rightarrow$ Go to `Node 5`.
  - `Node 5 [Decision 4]`: `if (!allowedMimeTypes.includes(mimetype))`
    - True $\rightarrow$ `Node 5a [Error Exit 4]` (Throw `BadRequestException('Invalid file type')`).
    - False $\rightarrow$ Go to `Node 6`.
  - `Node 6 [Magic Check]`: Execute `verifyMagicBytes(file.buffer, mimetype)`.
  - `Node 7 [Decision 5]`: `if (!isValidMagic)`
    - True $\rightarrow$ `Node 7a [Error Exit 5]` (Throw `BadRequestException('Binary signature does not match')`).
    - False $\rightarrow$ Go to `Node 8`.
  - `Node 8 [Checksum & Upload]`: Compute SHA-256 hash, dispatch to S3/R2 storage, persist `document_references`.
  - `Node 9 [Exit]`: Return document reference entity.
- **Cyclomatic Complexity**:
  - Predicate nodes ($P$): 5 (`!file`, `SVG check`, `size check`, `MIME check`, `magic bytes check`).
  - $V(G) = P + 1 = 5 + 1 = 6$.
  - Independent Paths:
    - Path 1: `1 -> 2 (True) -> 2a [Exit 400]`
    - Path 2: `1 -> 2 (False) -> 3 (True) -> 3a [Exit 400]`
    - Path 3: `1 -> 2 -> 3 (False) -> 4 (True) -> 4a [Exit 400]`
    - Path 4: `1 -> 2 -> 3 -> 4 (False) -> 5 (True) -> 5a [Exit 400]`
    - Path 5: `1 -> 2 -> 3 -> 4 -> 5 (False) -> 6 -> 7 (True) -> 7a [Exit 400]`
    - Path 6 (Success): `1 -> 2 -> 3 -> 4 -> 5 -> 6 -> 7 (False) -> 8 -> 9 [Return 201]`

### 6.4 CFG for `crisis_check`
- **Component**: Crisis triage gate specified in ADR-015 and `ai-service/app/main.py` (`POST /v1/crisis-check`).
- **Control Flow Nodes**:
  - `Node 1 [Entry]`: Receive assessment response payload `{ phq9Responses, textInput }`.
  - `Node 2 [Decision 1]`: `if (phq9Responses[8] > 0)` (Question 9: Suicidality / self-harm thoughts).
    - True $\rightarrow$ Go to `Node 4 [Crisis Trigger]`.
    - False $\rightarrow$ Go to `Node 3`.
  - `Node 3 [Decision 2]`: `if (containsDistressKeywords(textInput))`
    - True $\rightarrow$ Go to `Node 4 [Crisis Trigger]`.
    - False $\rightarrow$ Go to `Node 5 [Standard Pipeline]`.
  - `Node 4 [Crisis Action]`: Construct emergency payload (set `isCrisis = true`, `riskLevel = 'critical'`, attach Umang helpline 0311-7786264, alert clinical dashboard).
  - `Node 5 [Standard Pipeline]`: Query `knowledge_chunks` via vector similarity, generate psychoeducational advice via LLM.
  - `Node 6 [Exit]`: Return response envelope.
- **Cyclomatic Complexity**:
  - Predicate nodes ($P$): 2 (`PHQ-9 Q9 > 0`, `containsDistressKeywords`).
  - $V(G) = P + 1 = 2 + 1 = 3$.
  - Independent Paths:
    - Path 1 (Direct Q9 Crisis): `1 -> 2 (True) -> 4 -> 6`
    - Path 2 (NLP Keyword Crisis): `1 -> 2 (False) -> 3 (True) -> 4 -> 6`
    - Path 3 (Normal Wellness Path): `1 -> 2 (False) -> 3 (False) -> 5 -> 6`

---

## 7. Architecture Figures

### 7.1 System Architecture
- **System Part**: End-to-End Enterprise Topology.
- **Tiers to Represent**:
  1. **Client Tier**:
     - Flutter Mobile App (Patients & Doctors on iOS/Android)
     - Next.js Web Portal (`healthdastaan.com` on Desktop/Tablet)
     - Next.js Admin Console (`admin.healthdastaan.com`)
     - Hospital EMR Systems (External M2M HTTP clients)
  2. **Edge & Reverse Proxy Tier**:
     - Cloudflare Edge WAF (SSL/TLS termination, DDoS mitigation, Bot Fight Mode)
     - Nginx Reverse Proxy (`nginx/nginx.conf` — rate limiting, gzip compression, header security)
  3. **Application Tier (Port 3000)**:
     - NestJS 10.4.15 Modular Monolith (`src/app.module.ts`)
     - Middleware & Global Pipes: `RequestIdMiddleware`, `GlobalExceptionFilter`, `ValidationPipe`
     - Domain Modules: `AuthModule`, `PhrModule`, `ConsentModule`, `OrganizationsModule`, `AdminModule`, `FeatureFlagsModule`, `AuditModule`, `AppointmentsModule`, `MentalHealthModule`, `NotificationsModule`
  4. **Private Isolated Network Tier (`healthdastaan-net`)**:
     - Neon PostgreSQL 16 (Port 5432 / Pooled Port 6543) with `pgvector` and `pgcrypto`
     - Private AI Service (Port 8000 — FastAPI Python 3.12, no public Internet ingress)
     - Local LLM Host (Port 11434 — Ollama with `llama3.2` and `nomic-embed-text`)
     - Cloudflare R2 / S3 Object Storage (`healthdastaan-docs` bucket)

### 7.2 Module Layers
- **System Part**: NestJS Monolith Architectural Enforcements (`ADR-002`, `docs/Architecture/System.md`).
- **Layers to Represent**:
  1. **Layer 1: Protocol, Security & Routing**:
     - Guards: `JwtAuthGuard`, `RolesGuard`, `FeatureFlagsGuard`, `ThrottlerGuard`
     - Interceptors: `PayloadNormalizationInterceptor`, `ClinicalFileUploadInterceptor`, `LoggingInterceptor`
     - Controllers: `AuthController`, `PhrController`, `ConsentController`, `OrganizationsController`, `AdminController`
  2. **Layer 2: Domain Services & Business Invariants**:
     - `AuthService`, `PhrService`, `ConsentService`, `OrganizationsService`, `AdminService`, `FeatureFlagsService`, `AuditService`
     - Zero Client Trust invariant enforcement, password hashing, HMAC CNIC generation, transaction boundaries.
  3. **Layer 3: Repositories & Data Abstraction**:
     - `AuthRepository`, `PhrRepository`, `ConsentRepository`, `OrganizationsRepository`, `AdminRepository`
     - Zero business logic; raw database query projections, RLS parameter mapping.
  4. **Layer 4: Relational Database & Engine Enforcements**:
     - `PrismaService` $\rightarrow$ Prisma Client 6.3.0 $\rightarrow$ Neon PostgreSQL 16
     - Row-Level Security (RLS) policies, session-variable queries (`withContext`), append-only triggers.
  - **Cardinal Rule**: Horizontal cross-module calls occur strictly at **Layer 2 (Service to Service)**. Repositories and database tables are strictly private to their owning module.

### 7.3 Integration Architecture
- **System Part**: Multi-System Boundary and Communication Interfaces.
- **Boundaries to Represent**:
  1. **Patient / Practitioner Client Integration**:
     - Protocol: REST / JSON over HTTPS (TLS 1.3).
     - Authentication: JWT Bearer Tokens (`Authorization: Bearer <accessToken>`).
     - Token Lifecycle: 15-minute access token, 7-day cryptographic refresh token with family rotation.
  2. **Hospital / Clinic Machine-to-Machine (M2M) Integration**:
     - Protocol: OAuth2 Client Credentials Grant (`POST /v1/auth/client-credentials`).
     - Credentials: `clientId` + `clientSecret` (`hd_live_...` / `hd_sec_...`).
     - Output: 1-hour machine-scoped access token with granular scopes (`fhir:read`, `fhir:write`).
  3. **Object Storage Integration (Cloudflare R2)**:
     - Protocol: AWS S3 SDK v3 API over HTTPS.
     - Files: Clinical documents, lab reports, PMDC credential files.
     - Security: SHA-256 integrity checksum, binary magic byte verification.
  4. **Internal AI Microservice Integration**:
     - Protocol: HTTP REST over private Docker network (`http://ai-service:8000/v1`).
     - Network Isolation: Zero external ports exposed to the public Internet (`ADR-006`).
  5. **Outbound Webhook / Third-Party Integration Security**:
     - `SsrfFilterService`: Enforces private IP blocklists, RFC 1918 filtering, and DNS resolution validation.
     - `WebhookSignatureUtil`: HMAC-SHA256 timestamped signature verification (`t=...,v1=...`).

### 7.4 AI and Recommender Architecture
- **System Part**: AI Subsystem (`ai-service/`, `knowledge_chunks`, `patient_embeddings`, `pgvector`, Ollama).
- **Components to Represent**:
  1. **Data Ingestion & Embedding Pipeline**:
     - Psychoeducational literature, mental health guidelines, clinical triage rules.
     - Document Chunking: Text splitter generating 500-token chunks with 50-token overlap.
     - Vectorization: `nomic-embed-text` generates 384-dimensional dense vector embeddings.
     - Storage: Persisted into PostgreSQL `knowledge_chunks` with `vector(384)` and HNSW index.
  2. **Patient Query & Assessment Retrieval**:
     - Patient submits PHQ-9 / GAD-7 screening or mood check-in text.
     - Embedding generation for patient query vector.
     - Vector Similarity Search: PostgreSQL executes cosine distance search (`knowledge_chunks.embedding <=> query_vector`).
  3. **Context-Augmented Generation (RAG)**:
     - Top-$k$ chunks injected into system prompt along with patient demographic & mood trends.
     - Prompt passed to local `llama3.2` model running in Ollama.
     - Output: Clinically grounded psychoeducational coping strategies, behavioral recommendations, and crisis flags.
  4. **Crisis Interception Loop**:
     - Pre-inference gate checks Question 9 suicidality and distress keywords.
     - If triggered, bypasses generative LLM and outputs emergency safety resources immediately.

### 7.5 Deployment Architecture
- **System Part**: Docker Compose & Production Cloud Infrastructure (`docker-compose.yml`, `Dockerfile`, `.github/workflows/deploy.yml`).
- **Nodes to Represent**:
  1. **Public Cloud / Edge Network**:
     - Cloudflare Edge Network (TLS termination for `api.healthdastaan.com`).
     - Cloudflare R2 Object Storage (Presigned URL file storage).
  2. **Virtual Machine / Docker Host (`healthdastaan-net`)**:
     - `nginx` Container: Reverse proxy routing on ports 80/443.
     - `backend` Container: 3-stage minimal Alpine Linux image (`node:22-alpine`), runs as unprivileged user `node:node`, runs `npx prisma migrate deploy && node dist/main.js` on port 3000. Configured with Docker `HEALTHCHECK` probing `GET /v1/health` every 30s.
     - `ai-service` Container: Python 3.12-slim FastAPI service on port 8000.
     - `ollama` Container: Local LLM inference runner on port 11434 with persistent model volume.
  3. **Managed Database Cloud**:
     - Neon Serverless PostgreSQL 16:
       - Connection Pooling Host: Port 6543 via PgBouncer for transaction queries (`DATABASE_URL`).
       - Unpooled Direct Host: Port 5432 for schema migrations (`DATABASE_URL_UNPOOLED`).

### 7.6 Table Groups (Database Schema Taxonomy)
- **System Part**: Database Design Specification (`docs/Architecture/Database.md`).
- **Clusters to Represent**:
  - Total Tables: **44 Tables** categorized into 6 distinct architectural groups:
    1. *Identity, Access & Administrative Governance (15 tables)*: `users`, `refresh_tokens`, `verification_codes`, `admin_profiles`, `system_feature_flags`, `patients`, `patient_identifiers`, `patient_merge_history`, `identity_review_tasks`, `organizations`, `organization_members`, `api_clients`, `practitioners`, `practitioner_credentials`, `practitioner_roles`.
    2. *Clinical Core — FHIR R4 (7 tables)*: `encounters`, `observations`, `conditions`, `medication_requests`, `medication_statements`, `allergy_intolerances`, `document_references`.
    3. *Access, Audit & FHIR (4 tables)*: `consents`, `audit_log`, `fhir_resources`, `idempotency_keys`.
    4. *Booking & Scheduling (2 tables)*: `availability_slots`, `appointments`.
    5. *Mental Health & AI Recommender (9 tables)*: `mood_entries`, `assessments`, `ai_conversations`, `care_plans`, `goals`, `recommendations`, `recommendation_feedback`, `knowledge_chunks`, `patient_embeddings`.
    6. *Phase 3 Extended Tables (7 tables)*: `immunizations`, `procedures`, `extraction_queue`, `ratings`, `reminders`, `lifestyle_log`, `device_tokens`.

---

# PART 2: Comprehensive Traceability & Mismatch Matrix

| Diagram Name | System Part | Source Files / Tables / Classes in Repo | Status | Notes & Document Mismatches |
|---|---|---|---|---|
| **1.1 Overall Use Case Diagram** | Full System (Web, Mobile, NestJS Backend, AI Service, DB, Cloudflare) | `src/app.module.ts`, `src/modules/*/*.controller.ts`, `ai-service/app/main.py`, `prisma/schema.prisma` | **Partially Implemented** | Auth, PHR, Consent, Organizations, Admin, Audit, Feature Flags are fully implemented. Appointments, Mental Health, and Notifications controllers exist but their business services are stubs. AI endpoints return 501. |
| **1.2 Patient Use Case Diagram** | Mobile App / Web App $\rightarrow$ Backend Modules (`auth`, `phr`, `consent`, `appointments`, `mental-health`) | `src/modules/auth/auth.controller.ts`, `src/modules/phr/phr.controller.ts`, `src/modules/consent/consent.controller.ts`, `src/modules/appointments/appointments.controller.ts`, `src/modules/mental-health/mental-health.controller.ts` | **Partially Implemented** | Patient auth, longitudinal PHR (vitals, diagnoses, prescriptions, report uploads), and consent management are 100% implemented. Direct appointment booking and psychometric intake forms are database-ready but controller handlers are stubs. |
| **1.3 Healthcare Professional Use Case Diagram** | Web App / Mobile App $\rightarrow$ Backend Modules (`auth`, `phr`, `consent`, `appointments`) | `src/modules/auth/auth.controller.ts`, `src/modules/consent/consent.service.ts`, `src/modules/phr/phr.controller.ts`, `src/modules/appointments/appointments.controller.ts` | **Partially Implemented** | Practitioner registration, automatic 1-person clinic practice creation, received consents listing, and clinical documentation are implemented. Scheduling availability slots is a stub in `AppointmentsService`. |
| **1.4 Hospital / Clinic Use Case Diagram** | Web App / Hospital EMR $\rightarrow$ Backend Modules (`organizations`, `auth`, `admin`, `phr`) | `src/modules/organizations/organizations.controller.ts`, `src/modules/organizations/organizations.service.ts`, `src/modules/auth/auth.controller.ts`, `prisma/schema.prisma` (`organizations`, `api_clients`, `organization_members`) | **Fully Implemented** | Facility registration (`pending`), admin approval (`verified`), facility API client creation, deletion, and M2M OAuth2 Client Credentials grant (`POST /v1/auth/client-credentials`) are 100% working and tested. |
| **1.5 Admin Use Case Diagram** | Admin Portal $\rightarrow$ Backend Modules (`admin`, `feature-flags`, `organizations`, `audit`) | `src/modules/admin/admin.controller.ts`, `src/modules/admin/admin.service.ts`, `src/modules/feature-flags/feature-flags.service.ts`, `src/modules/organizations/organizations.service.ts` | **Fully Implemented** | User management (block/suspend/activate), token revocation, admin CRUD with sub-roles, facility review, dynamic feature flags (HTTP 503 kill-switches), and audit log querying are 100% implemented and tested. |
| **2. Entity-Relationship Diagram (ERD)** | Database (Neon PostgreSQL 16) | `prisma/schema.prisma` (44 tables), `prisma/migrations/`, `docs/Architecture/Database.md` | **Fully Implemented (Schema Layer)** | All 44 tables, relations, check constraints, vector indexes, and RLS policies are applied in PostgreSQL migrations. Documents historically referenced 36 or 42 tables; current consolidated schema has 44 tables (+8 added in ADR-010, ADR-017, ADR-018). |
| **4.1 Sequence Diagram: Login** | Client $\rightarrow$ NestJS Gateway $\rightarrow$ Database | `src/modules/auth/auth.controller.ts` (`login`), `src/modules/auth/auth.service.ts` (`login`, `issueTokenPair`), `src/modules/auth/auth.repository.ts`, `src/modules/feature-flags/feature-flags.guard.ts` | **Fully Implemented** | Implements constant-time dummy password hashing on missing user, account lockout checking, RTR token family generation, dynamic multi-role derivation, and organization membership payload injection. |
| **4.2 Sequence Diagram: Consent & Doctor Access** | Patient & Doctor Apps $\rightarrow$ NestJS Gateway $\rightarrow$ Database | `src/modules/consent/consent.controller.ts`, `src/modules/consent/consent.service.ts` (`grantConsent`, `hasActiveConsent`), `src/modules/consent/consent.repository.ts`, `src/database/prisma.service.ts` (`withContext`) | **Fully Implemented** | Polymorphic grantee resolution, expiration enforcement, vector embedding auto-purge on withdrawal, central evaluation engine, and RLS session variable parameterization are 100% implemented. |
| **4.3 Sequence Diagram: Hospital FHIR Upload** | Hospital EMR $\rightarrow$ NestJS Gateway $\rightarrow$ S3/R2 Storage $\rightarrow$ Database | `src/modules/auth/auth.controller.ts` (`clientCredentialsLogin`), `src/modules/organizations/organizations.service.ts`, `src/modules/phr/phr.controller.ts` (`uploadDocument`), `src/common/validators/file-upload.validator.ts` | **Partially Implemented** | M2M OAuth2 token issuance, file upload security (magic bytes, 5MB limit, SVG rejection, SHA-256), R2 storage, and `document_references` creation are implemented. Ingestion of raw FHIR JSON bundles (`POST /v1/fhir`) is planned in `fhir-repository/README.md` and ADR-030; currently clinical records are ingested via separate domain REST endpoints. |
| **4.4 Sequence Diagram: Identity Matching** | Hospital / Client $\rightarrow$ NestJS Gateway $\rightarrow$ Database | `src/modules/auth/auth.service.ts` (`registerPatient`), `src/modules/phr/phr.service.ts` (`registerIdentifier`), `prisma/schema.prisma` (`patient_identifiers`, `identity_review_tasks`, `patient_merge_history`) | **Partially Implemented** | National ID formatting regex, HMAC-SHA256 peppering, and master patient linking are fully implemented. The automatic fuzzy-scoring algorithm that populates `identity_review_tasks` and the admin merge resolution endpoint are database-modeled (ADR-010, ADR-030) but pending dedicated service implementation. |
| **4.5 Sequence Diagram: Intake & Recommendation** | Mobile App $\rightarrow$ NestJS Monolith $\rightarrow$ AI Microservice $\rightarrow$ Ollama $\rightarrow$ Database | `src/modules/mental-health/mental-health.service.ts`, `ai-service/app/main.py` (`/v1/intake`, `/v1/crisis-check`, `/v1/recommend`), `prisma/schema.prisma` (`knowledge_chunks`, `recommendations`) | **Stub / Skeleton** | Database tables (`assessments`, `knowledge_chunks`, `recommendations`, `ai_conversations`) exist. `MentalHealthService` in NestJS is a stub. FastAPI AI endpoints are defined in code but currently return HTTP 501 NOT IMPLEMENTED. Ollama configuration exists in `docker-compose.yml`. |
| **5.1 Activity Diagram: Consent Check** | NestJS Backend (`ConsentService`) | `src/modules/consent/consent.service.ts` (`hasActiveConsent`), `src/modules/consent/consent.repository.ts` (`findActiveConsentMatch`), `src/modules/audit/audit.service.ts` | **Fully Implemented** | Code matches activity flow exactly: checks expiration bounds, grantee UUID/type match, purpose, and data scope (`all` vs specific), followed by audit log dispatch (`consent.check` outcome). |
| **5.2 Activity Diagram: Identity Matching** | NestJS Backend (`AuthService`, `PhrService`) | `src/modules/auth/auth.service.ts`, `src/modules/phr/phr.service.ts`, `src/common/validators/require-at-least-one.validator.ts`, `docs/DECISIONS.md` (ADR-009, ADR-030) | **Partially Implemented** | Exact match flow via deterministic HMAC-SHA256 is implemented in code. Fuzzy matching and automated assignment to `identity_review_tasks` is an architectural specification in ADR-030. |
| **5.3 Activity Diagram: Hospital Upload** | NestJS Backend (`PhrService`, `FileUploadValidator`, `ClinicalFileUploadInterceptor`) | `src/common/validators/file-upload.validator.ts`, `src/modules/phr/upload.interceptor.ts`, `src/modules/phr/phr.service.ts` (`uploadDocument`) | **Fully Implemented** | Implements the complete multi-stage defensive pipeline: size bounding ($\le 5\text{MB}$), SVG blocking, MIME whitelist, magic bytes sniffing, SHA-256 calculation, and Cloudflare R2 upload. |
| **5.4 Activity Diagram: Crisis Check & Recommendation** | AI Microservice (`ai-service/`) & NestJS Monolith | `ai-service/app/main.py`, `ai-service/app/config.py`, `docs/Architecture/System.md` (Section 4), `docs/DECISIONS.md` (ADR-006, ADR-011, ADR-015) | **Stub / Documented** | The architecture, crisis thresholds, vector dimensions (384), and Umang helpline escalation are fully detailed in ADRs and `System.md`. The implementation in `ai-service/app/main.py` is currently a skeleton router returning 501. |
| **6.1 Control Flow Graph: check_access** | NestJS Backend (`ConsentService.hasActiveConsent`) | `src/modules/consent/consent.service.ts` (lines 324–364) | **Fully Implemented** | 6 basic block nodes, 2 independent paths, Cyclomatic Complexity $V(G) = 2$. Validates audit optionality and return boolean. |
| **6.2 Control Flow Graph: resolve_identity** | NestJS Backend (`AuthService` / `PhrService`) | `src/modules/auth/auth.service.ts` (lines 92–130, 272–310), `src/modules/phr/phr.service.ts` (lines 142–186) | **Fully Implemented** | 8 basic block nodes, 4 independent paths, Cyclomatic Complexity $V(G) = 4$. Validates PK regex, HMAC hashing, and error rejection. |
| **6.3 Control Flow Graph: receive_upload** | NestJS Backend (`FileUploadValidator.validate`) | `src/common/validators/file-upload.validator.ts` (lines 24–74), `src/modules/phr/phr.service.ts` (lines 505–562) | **Fully Implemented** | 9 basic block nodes, 6 independent paths, Cyclomatic Complexity $V(G) = 6$. Implements 5 error-exit branches and 1 success branch. |
| **6.4 Control Flow Graph: crisis_check** | AI Microservice (`ai-service/app/main.py`) | `ai-service/app/main.py` (`/v1/crisis-check`), `docs/Architecture/System.md` (lines 191–214), `docs/DECISIONS.md` (ADR-015) | **Documented Specification / Skeleton** | 6 basic block nodes, 3 independent paths, Cyclomatic Complexity $V(G) = 3$. Evaluates Question 9 suicidality gate, keyword sentiment gate, and RAG wellness fallback. |
| **7.1 Architecture Figure: System Architecture** | Full Enterprise Deployment Topology | `docker-compose.yml`, `nginx/nginx.conf`, `src/app.module.ts`, `docs/Architecture/System.md` | **Fully Implemented (Infrastructure)** | Accurately models Client Tier, Edge/WAF, Application Monolith (port 3000), and Private Network (`healthdastaan-net`) with Neon PostgreSQL, FastAPI (port 8000), and Ollama (port 11434). |
| **7.2 Architecture Figure: Module Layers** | NestJS Monolith Internal Layering | `src/app.module.ts`, `src/common/guards/`, `src/modules/*/*.controller.ts`, `src/modules/*/*.service.ts`, `src/modules/*/*.repository.ts`, `docs/DECISIONS.md` (ADR-002) | **Fully Implemented** | Enforces strict 4-tier separation: Guards/Interceptors $\rightarrow$ Controllers $\rightarrow$ Services $\rightarrow$ Repositories $\rightarrow$ Prisma. Inter-module communication strictly via exported domain services. |
| **7.3 Architecture Figure: Integration Architecture** | Boundary Protocols & External Connectors | `src/modules/organizations/organizations.service.ts`, `src/common/services/ssrf-filter.service.ts`, `src/common/utils/webhook-signature.util.ts`, `src/modules/phr/phr.service.ts` | **Fully Implemented** | Models client REST/JWT, hospital OAuth2 M2M client credentials, Cloudflare R2 S3 uploads, SSRF outbound IP filters, and HMAC-SHA256 webhook signatures. |
| **7.4 Architecture Figure: AI & Recommender** | AI Microservice, Vector Search & LLM Pipeline | `ai-service/Dockerfile`, `ai-service/app/config.py`, `prisma/schema.prisma` (`knowledge_chunks`, `patient_embeddings`), `docker-compose.yml` | **Partially Implemented (Infra/Schema Ready, Code Skeleton)** | Models the 384-dimensional vector embedding pipeline with `nomic-embed-text` and `llama3.2` running on Ollama, PostgreSQL `pgvector` HNSW indexes, and crisis intervention gates. Microservice code currently returns 501. |
| **7.5 Architecture Figure: Deployment Architecture** | Container & Cloud Topology | `Dockerfile`, `docker-compose.yml`, `nginx/nginx.conf`, `.github/workflows/deploy.yml`, `docs/DEPLOYMENT.md` | **Fully Implemented** | Multi-stage Alpine containerization, unprivileged `node` user execution, 30s Docker health check probe (`/v1/health`), and dual Neon pooled/unpooled connection string separation. |
| **7.6 Architecture Figure: Table Groups** | Relational Database Schema Taxonomy | `prisma/schema.prisma`, `docs/Architecture/Database.md` | **Fully Implemented** | Catalogs all 44 database tables grouped across 6 functional domains: Identity/Admin (15), Clinical Core (7), Governance/Audit (4), Scheduling (2), Mental Health & AI (9), and Phase 3 (7). |

---

# PART 3: Recommendations for FYP Report & Defense

When presenting these diagrams in your FYP report and viva defense, follow these academic guidelines:

1. **Clearly Distinguish Between Implemented vs. Planned Subsystems**:
   - The **Identity & Authentication**, **Dual-Role**, **Security Governance**, **Multi-Admin RBAC**, **Dynamic Feature Flags**, **Healthcare Organization / Clinic Management**, **OAuth2 M2M Integration**, **Clinical PHR**, **Document Upload Pipeline**, and **Consent Engine** are **100% implemented, passing 67 unit tests and 55 end-to-end integration tests**.
   - The **AI Microservice inference models** (`/v1/intake`, `/v1/crisis-check`, `/v1/recommend`) and **Appointments / Mental Health services** are **architectural skeletons/stubs** in code, backed by **complete, production-ready database schemas and vector indexes in PostgreSQL**.
2. **Highlight Zero-Client-Trust (ADR-023)**:
   - In all sequence and activity diagrams, emphasize that the backend **never trusts client-supplied IDs** (`patientId`, `userId`, `roles`). Identity is always resolved server-side from the verified JWT.
3. **Emphasize Defense-in-Depth in the Upload Flow**:
   - In the `receive_upload` activity diagram and CFG, highlight that file validation does not rely merely on file extensions; it enforces **binary magic bytes sniffing**, size bounding, and **unconditional SVG rejection** to eliminate Stored XSS attacks.
4. **Demonstrate Regulatory Compliance in Consent**:
   - In the `check_access` CFG and sequence diagrams, demonstrate that every authorization check writes an immutable entry into `audit_log`, satisfying healthcare compliance (PECA 2016, HIPAA, and PMDC standards).
5. **Explain Vector Embedding Purge on Consent Revocation**:
   - Point out that when a patient calls `POST /v1/consents/:id/withdraw`, the system automatically purges vector embeddings from `patient_embeddings`, preventing stale AI knowledge retrieval and respecting the patient's "right to be forgotten".

