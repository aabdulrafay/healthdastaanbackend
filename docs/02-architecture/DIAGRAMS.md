# Architecture & Workflow Diagrams (Mermaid)

> **Status:** Current · **Last updated:** 2026-12-11 · **Owner:** Abdul Rafay · **Source of truth for:** Core FYP Mermaid diagrams aligned with current OTP-first, BFF, Consent, MPI, and FHIR Outbox code

All diagrams below reflect the verified codebase (replacing legacy specs in [archive/FYP_Diagrams_Specification.md](../archive/FYP_Diagrams_Specification.md)).

---

## 1. Platform Actors & High-Level Use Cases

```mermaid
flowchart LR
    Patient(["Patient\n(Mobile App)"])
    Doctor(["Practitioner / Doctor\n(Web /doctor & Mobile)"])
    OrgStaff(["Clinic / Hospital Staff\n(Web /org)"])
    Admin(["Platform Admin\n(Admin Console)"])
    EHR(["External Hospital EHR\n(M2M OAuth2)"])

    subgraph Auth["M1: Identity & Auth"]
        UC_Reg["OTP-First Signup\n(pending_registrations)"]
        UC_Login["Login & Token Family\nRotation"]
        UC_Dual["Dual-Role Switch\n(patient <-> practitioner)"]
    end

    subgraph Clinical["M2, M4, M5: PHR, Consent & FHIR"]
        UC_PHR["Manage Own PHR &\nEmergency Contacts"]
        UC_Consent["Grant / Withdraw\nRead & Write Consent"]
        UC_Shared["Consented Shared\nPatient Read & Write"]
        UC_FHIR["FHIR $everything &\nAuto Outbox Sync"]
    end

    subgraph Governance["M3, M8, M9: MPI & Admin"]
        UC_Verify["Approve/Reject\nPractitioners & Orgs"]
        UC_MPI["Detect Duplicates,\nMerge & Undo"]
        UC_Flags["Feature Flags &\nImmutable Audit Log"]
    end

    Patient --> UC_Reg & UC_Login & UC_PHR & UC_Consent & UC_FHIR
    Doctor --> UC_Reg & UC_Login & UC_Dual & UC_Shared & UC_FHIR
    OrgStaff --> UC_Reg & UC_Login & UC_Shared & UC_FHIR
    EHR --> UC_Login & UC_Shared & UC_FHIR
    Admin --> UC_Login & UC_Verify & UC_MPI & UC_Flags
```

---

## 2. OTP-First Patient & Practitioner Registration (`UC-01`, `UC-03`)

```mermaid
sequenceDiagram
    autonumber
    actor User as Patient or Practitioner
    participant Client as Mobile / Web BFF
    participant Auth as AuthService
    participant DB as PostgreSQL
    participant Mail as MailService (Resend)

    User->>Client: Submit signup form (CNIC, email/phone, password)
    Client->>Auth: POST /v1/auth/register/patient or /practitioner
    Auth->>DB: Check active duplicates (lookup_hash / email / phone / PMDC)
    alt Active conflict
        Auth-->>Client: 409 Conflict (generic anti-enumeration message)
    else Clear
        Auth->>DB: Insert encrypted challenge in pending_registrations
        Note over DB: ZERO rows created in users, patients, or practitioners
        Auth->>Mail: Send 6-digit OTP (non-blocking)
        Auth-->>Client: 201 Created { challengeId, expiresAt }
    end

    User->>Client: Enter 6-digit OTP
    Client->>Auth: POST /v1/auth/verify-otp { challengeId, otp }
    Auth->>DB: BEGIN Tx + pg_advisory_xact_lock
    Auth->>DB: Validate OTP hash & expiry, create User + Patient (+ Practitioner & solo pending Org)
    Auth->>DB: Run MPI duplicate check (create identity_review_task if score >= 50)
    Auth->>DB: COMMIT
    alt Patient verified
        Auth-->>Client: 200 OK { accessToken, refreshToken, user }
    else Solo Practitioner verified (pending approval)
        Auth-->>Client: 200 OK (awaiting admin approval; login returns 403 PRACTITIONER_NOT_APPROVED until approved)
    end
```

---

## 3. Web & Admin BFF Authentication & Proxy Flow (`HttpOnly` Cookies)

```mermaid
sequenceDiagram
    autonumber
    actor Browser as User Browser
    participant BFF as Next.js BFF (/api/auth/*, /api/proxy/*)
    participant API as HealthDastaan Backend (/v1/*)

    Browser->>BFF: POST /api/auth/login (email/phone/CNIC + password)
    BFF->>API: POST /v1/auth/login
    API-->>BFF: 200 { accessToken, refreshToken, user }
    BFF-->>Browser: 200 { user } + Set-Cookie: HttpOnly; Secure; SameSite (NO tokens in JS/storage)

    Browser->>BFF: GET /api/proxy/v1/shared/patients
    BFF->>BFF: Verify CSRF Origin/Sec-Fetch-Site + match path against BFF allowlist
    BFF->>API: GET /v1/shared/patients (Authorization: Bearer <cookie accessToken>)
    API-->>BFF: 200 { success: true, data: [...] }
    BFF-->>Browser: 200 { success: true, data: [...] }
```

---

## 4. Consent-Gated Shared Clinical Access & RLS (`UC-06`..`UC-10`)

```mermaid
sequenceDiagram
    autonumber
    actor Doc as Approved Doctor / Verified Org
    participant Shared as SharedController / SharedService
    participant Consent as ConsentService
    participant Repo as PhrRepository (withContext)
    participant DB as PostgreSQL (FORCE RLS)

    Doc->>Shared: GET /v1/shared/patients/:patientId/observations
    Shared->>Consent: hasActiveConsent(patientId, grantee, dataType='vitals'|'labs', purpose='treatment', accessType='read', audit=true)
    alt No active matching consent
        Consent->>DB: INSERT audit_log (outcome='denied')
        Consent-->>Shared: false
        Shared-->>Doc: 403 Forbidden
    else Active consent found
        Consent->>DB: INSERT audit_log (outcome='granted')
        Consent-->>Shared: true
        Shared->>Repo: findObservations(patientId, { authorizedPatientIds: [patientId], ... })
        Repo->>DB: SET LOCAL app.authorized_patient_ids = '<patientId>'
        DB-->>Repo: RLS permits matching patient rows
        Repo-->>Doc: 200 OK { success: true, data, meta }
    end
```

---

## 5. Master Patient Index (MPI) Duplicate Resolution (`M3`)

```mermaid
flowchart TD
    NewPat["Patient Created / Identifier Added"] --> Score["Compute Deterministic Score\n+50 CNIC HMAC match\n+30 Passport match\n+25 Phone match\n+25 Name+DOB+Gender\n-50 Conflicting CNIC"]
    Score --> Check{"Score >= 50?"}
    Check -- No --> Done["No review task"]
    Check -- Yes --> Task["Create identity_review_task (open)"]
    Task --> Admin{"Admin Resolution"}
    Admin -- confirmed_different / dismissed --> Close["Mark resolved (skip future scans unless updatedAt > resolvedAt)"]
    Admin -- confirmed_same --> Lock["SELECT ... FOR UPDATE (sorted UUIDs)\nwith app.identity_correction='true'"]
    Lock --> Merge["Move identifiers, clinical records & contacts to targetPatient\nSupersede conflicting consents\nSoft-deprecate sourcePatient"]
    Merge --> Hist["Append immutable patient_merge_history (merge)"]
    Hist --> UndoOpt["Reversible anytime via POST /v1/identity/merge/:historyId/undo"]
```

---

## 6. Clinical Document Upload Pipeline (`UC-05`, `M6`)

```mermaid
flowchart LR
    Upload["POST /v1/phr/documents (multipart/form-data)"] --> Guard["JwtAuthGuard + @Roles('patient') + FeatureFlag('phr.document_upload')"]
    Guard --> Val["FileUploadValidator:\n1. Reject SVG unconditionally\n2. Max size <= 5 MB\n3. MIME in PDF/JPEG/PNG\n4. Verify binary magic bytes"]
    Val --> R2["Upload binary to R2 / MinIO S3"]
    R2 --> Tx["Tx: Insert document_references + queueFhirSyncInTx('DocumentReference')"]
    Tx --> Resp["201 Created (signed download URL on read)"]
```

### Appointment payment relationship

```mermaid
erDiagram
  APPOINTMENT ||--o| PAYMENT : has
  PATIENT ||--o{ PAYMENT : owns
```
