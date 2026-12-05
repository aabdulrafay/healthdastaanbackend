# HL7 FHIR R4 Interoperability Architecture

> **Status:** Current · **Last updated:** 2026-12-05 · **Owner:** Abdul Rafay · **Source of truth for:** HL7 FHIR R4 mappers (8 resources), `$everything` exports, transactional `fhir_sync_outbox` sync, HAPI FHIR boundary, and planned ingestion

---

## 1. Interoperability Architecture

HealthDastaan stores clinical records in FHIR-aligned relational tables (with LOINC, ICD-10, SNOMED CT, and UCUM coding) and transforms them dynamically into **HL7 FHIR Release 4 (R4)** JSON via `FhirModule` (`src/modules/fhir/`).

### Key Principles
1. **Backend-Only HAPI FHIR Boundary**: The external HAPI FHIR R4 server (`HAPI_FHIR_BASE_URL`, `https://fhir.healthdastaan.com`) is reachable **exclusively by `healthdastaanbackend`**. Mobile, Web, and Admin clients never contact HAPI directly.
2. **Automatic Transactional Outbox (No Manual `/sync` Route)**: There is **no** `POST /v1/fhir/patients/:id/sync` endpoint. Every clinical PHR or shared write atomically inserts a job into `fhir_sync_outbox` within the same database transaction (`queueFhirSyncInTx` in `src/modules/fhir/outbox.util.ts`).
3. **Consent-Gated Exports**: Patient self-export (`GET /v1/fhir/me/$everything`) requires `@Roles('patient')`. Practitioner/org access (`GET /v1/fhir/patients/:id/$everything` and `GET /v1/fhir/:resourceType/:id`) enforces active `read` consent (`purpose=treatment`) via `ConsentService` and logs every granted or denied access to `audit_log`.
4. **CNIC Privacy (`BR-M5-06`)**: `PatientMapper.toFhir()` never exports plaintext or encrypted CNIC strings; it emits only the HMAC-SHA256 `lookupHash` under system `https://healthdastaan.com/fhir/sid/pk-cnic`.

---

## 2. Mapped FHIR R4 Resources (`8` Resources + `Bundle`)

Verified from `src/modules/fhir/mappers/` and `src/modules/fhir/fhir.service.ts`:

| FHIR R4 Resource | Internal Table(s) | Mapper Class | Key Code Systems & Notes |
|---|---|---|---|
| **`Patient`** | `patients`, `patient_identifiers`, `patient_contacts` | `PatientMapper` | `urn:ietf:rfc:3986` (`urn:uuid:<id>`), `pk-cnic` (HMAC hash only), org-scoped MRN (`https://healthdastaan.com/fhir/sid/org/<orgId>/mrn`), `passport`, `phone`, and `Patient.contact[]` from `patient_contacts` |
| **`Encounter`** | `encounters` | `EncounterMapper` | `http://terminology.hl7.org/CodeSystem/v3-ActCode` (`AMB`, `IMP`, `EMER`, `VR`) |
| **`Observation`** | `observations` | `ObservationMapper` | LOINC (`http://loinc.org`), UCUM units, supports `component[]` (e.g. systolic/diastolic BP `85354-9`) |
| **`Condition`** | `conditions` | `ConditionMapper` | ICD-10 (`http://hl7.org/fhir/sid/icd-10`) / SNOMED CT (`http://snomed.info/sct`), `clinicalStatus`, `verificationStatus` |
| **`AllergyIntolerance`** | `allergy_intolerances` | `AllergyIntoleranceMapper` | `clinicalStatus`, `verificationStatus`, `type`, `category`, `criticality` |
| **`MedicationRequest`** | `medication_requests` | `MedicationRequestMapper` | Clinician-authored prescriptions, dosage instructions, status |
| **`MedicationStatement`** | `medication_statements` | `MedicationStatementMapper` | Patient-reported medications & adherence |
| **`DocumentReference`** | `document_references` | `DocumentReferenceMapper` | Clinical attachment metadata (R2 object keys, MIME type, category) |
| **`Bundle`** | Aggregated patient resources | `BundleMapper` | `type: 'collection'`, returned with `Content-Type: application/fhir+json` |

---

## 3. Transactional Outbox Sync (`fhir_sync_outbox`)

```mermaid
sequenceDiagram
    participant Caller as Patient / Clinician API
    participant Svc as PhrService / SharedService
    participant DB as PostgreSQL (Tx)
    participant Worker as FhirService Outbox Worker (15s)
    participant HAPI as HAPI FHIR R4 Server

    Caller->>Svc: Create/Update PHR or Shared Record
    Svc->>DB: BEGIN Tx: Write clinical row + queueFhirSyncInTx()
    Note over DB: Upserts pending row in fhir_sync_outbox\n(deduplicated on resource_type, resource_id)
    DB-->>Svc: COMMIT
    Svc-->>Caller: 201 Created / 200 OK

    loop Every 15s (non-test env) via processOutboxBatch()
        Worker->>DB: Claim pending/retryable outbox rows (attempts < maxAttempts=5)
        Worker->>DB: Build FHIR R4 JSON from live row (systemContext)
        Worker->>HAPI: PUT /<ResourceType>/<id>
        alt Success
            Worker->>DB: Save versioned snapshot in fhir_resources + mark synced
        else Failure
            Worker->>DB: Increment attempts, schedule exponential backoff or mark failed
        end
    end
```

- **Queue Deduplication**: `queueFhirSyncInTx` (`outbox.util.ts`) uses `ON CONFLICT ("resource_type", "resource_id") WHERE "status" IN ('pending', 'processing')` so rapid updates collapse into one pending sync job.
- **Immutable Local History**: Synced snapshots are persisted in `fhir_resources` with incrementing `version_id`.
- **Health Probes**:
  - `GET /v1/health/ready` checks both PostgreSQL and HAPI FHIR readiness.
  - `GET /v1/fhir/health` (`@Roles('admin')`) returns HAPI FHIR connectivity and latency.

---

## 4. Planned Capabilities (Not Implemented)

- **Inbound FHIR R4 Ingestion (`M5-01..09`)**: **Planned (not implemented)** — external hospital/lab FHIR Bundle ingestion endpoints and provenance reconciliation are scheduled for FYP-II.
- **Immunization & Procedure Mappers**: `immunizations` and `procedures` tables exist in Prisma schema, but FHIR mappers and endpoints for them are **Planned (not implemented)**.

