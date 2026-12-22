# Personal Health Record (PHR) API Guide

> **Status:** Partial update · **Last updated:** 2026-12-10 · **Owner:** Abdul Rafay · **Source of truth for:** `/v1/phr/*` endpoints from `PhrController`

Controller: `src/modules/phr/phr.controller.ts` · Class Guard: `JwtAuthGuard`, `RolesGuard` (default `@Roles('patient')`, overridden where noted) · OpenAPI contract: [../openapi.json](../openapi.json)

---

## Endpoints (`36` Operations)

### Patient Profile, Identifiers & Emergency Contacts

| Method | Path | Roles | Purpose |
|---|---|---|---|
| `GET` | `/v1/phr/me` | `patient` | Get authenticated patient demographic profile and identifiers |
| `PATCH` | `/v1/phr/me` | `patient` | Update demographic profile (`givenName`, `familyName`, `dob`, `gender`, `bloodType`) |
| `POST` | `/v1/phr/me/identifiers` | `patient` | Register CNIC, hospital MRN, passport, or phone identifier (CNIC stored encrypted + HMAC) |
| `GET` | `/v1/phr/me/identifiers` | `patient` | List registered identifiers (masked CNIC) |
| `GET` | `/v1/phr/me/contacts` | `patient` | List emergency contacts (`patient_contacts`) |
| `POST` | `/v1/phr/me/contacts` | `patient` | Add an emergency contact |
| `PATCH` | `/v1/phr/me/contacts/:id` | `patient` | Update an owned emergency contact |
| `DELETE` | `/v1/phr/me/contacts/:id` | `patient` | Delete an owned emergency contact |

### Encounters & Prescriptions (Clinician/Org Writes Only)

| Method | Path | Roles | Purpose |
|---|---|---|---|
| `POST` | `/v1/phr/encounters` | `practitioner`, `org_staff` | Record clinical encounter (`patient` role receives `403 Forbidden`) |
| `GET` | `/v1/phr/encounters` | `patient` | List own encounters (paginated, date & status filtered) |
| `GET` | `/v1/phr/encounters/:id` | `patient` | Get single encounter with linked vitals, conditions, and documents |
| `PATCH` | `/v1/phr/encounters/:id` | `practitioner`, `org_staff` | Update encounter status, period, or reason |
| `POST` | `/v1/phr/medication-requests` | `practitioner`, `org_staff` | Issue clinician-authored prescription (`patient` role receives `403 Forbidden`) |
| `GET` | `/v1/phr/medication-requests` | `patient` | List own prescribed medication requests |
| `GET` | `/v1/phr/medication-requests/:id` | `patient` | Get single medication request |
| `PATCH` | `/v1/phr/medication-requests/:id` | `practitioner`, `org_staff` | Update prescription status |

### Self-Managed Clinical Records (Observations, Conditions, Med Statements, Allergies, Documents)

| Resource | Routes (`@Roles('patient')`) | Notes |
|---|---|---|
| **Observations** | `POST /v1/phr/observations`, `GET /v1/phr/observations`, `GET /v1/phr/observations/:id`, `PATCH /v1/phr/observations/:id` | Vitals & lab results (supports `components[]` for BP); soft-deactivate via `isActive: false` |
| **Conditions** | `POST /v1/phr/conditions`, `GET /v1/phr/conditions`, `GET /v1/phr/conditions/:id`, `PATCH /v1/phr/conditions/:id` | ICD-10 / SNOMED diagnoses & problem list |
| **Medication Statements** | `POST /v1/phr/medication-statements`, `GET /v1/phr/medication-statements`, `GET /v1/phr/medication-statements/:id`, `PATCH /v1/phr/medication-statements/:id` | Patient-reported medications & OTC adherence |
| **Medication Dose Logs** | `POST /v1/phr/me/medication-statements/:id/doses`, `GET /v1/phr/me/medication-statements/:id/doses` | Log taken/missed/skipped doses (`FR-022`) with 7-day & 30-day adherence summary |
| **Allergies** | `POST /v1/phr/allergies`, `GET /v1/phr/allergies`, `GET /v1/phr/allergies/:id`, `PATCH /v1/phr/allergies/:id` | Clinical allergies & adverse reactions |
| **Documents** | `POST /v1/phr/documents` *(flag: `phr.document_upload`)*, `GET /v1/phr/documents`, `GET /v1/phr/documents/:id`, `GET /v1/phr/documents/:id/download` *(+ `/v1/phr/me/documents/:id/download`)*, `PATCH /v1/phr/documents/:id` | `multipart/form-data` (max `5 MB`, PDF/JPEG/PNG, SVG blocked, magic-byte checked) uploaded to R2/MinIO and streamed via backend proxy (`no-store`, `nosniff`, zero direct `fileKey` exposure) |
| **Version history** | `GET /v1/phr/records/:recordType/:id/history` | Patient owner or clinician with active consent to that record category; currently supports observations, conditions, allergies, medication statements, and documents. |

---

## Behaviour, Outbox & Open Defects

- **FHIR Outbox**: Clinical writes atomically enqueue a sync job in `fhir_sync_outbox` inside the same database transaction.
- Patient-authored document updates are restricted to the configured edit window (default 24 hours); later edits require a reason and are recorded as amendments. Setting status to `entered_in_error` hides the document from normal views without hard deletion. Version rows and this route require the pending additive database migration and RLS policies before deployment.
- Observation, condition, allergy, medication-statement, and document update paths use patient-authorship checks and version metadata. Correction-request endpoints, author notifications/review, route-level RLS migration, and end-to-end coverage remain incomplete.
- **No `/v1/phr/records` Route**: Legacy references to `/v1/phr/records` are invalid.
- **Open Defects**:
  - `S2-02`: `PhrService` patient-role creates still accept `dto.organizationId` instead of forcing `SYSTEM_ORGANIZATION_ID` (scheduled `S2-2`).
  - `S2-07`: Patient `CreateAllergyDto` / `CreateObservationDto` enhancements (`category`, `type`, `criticality`, `codeSystem`, `unitCode`) scheduled `S2-2`.

## Document upload form

Send a multipart `file` and `docType`. Accepted document types include `lab_report`, `prescription`, `imaging`, `discharge_summary`, and `other`. The form also accepts an optional `description` and `encounterId`. The backend validates the binary and computes a SHA-256 checksum. It returns a created document reference on success. Use the returned ID for later metadata requests.

## Book of Life timeline

`GET /v1/phr/me/timeline` is scoped to the authenticated patient. Filter with repeated or comma-separated `types` and inclusive ISO date bounds `from` and `to`. Pagination defaults to 20 items. The API orders records by descending event time, ascending record ID and ascending type. Conditions and medication statements use recorded creation time when clinical onset or effective start is missing. Documents use the recorded upload timestamp because the document model has no report date. Inactive observations, records marked entered in error, and non-current documents are excluded. Clinic source labels and verification status come from stored data. The document record ID can be used with the protected document details and download routes.
