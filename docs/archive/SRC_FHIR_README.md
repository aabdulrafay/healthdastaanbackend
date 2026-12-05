> ARCHIVED on 2026-12-05 – replaced by docs/02-architecture/INTEROPERABILITY.md and docs/03-api/guides/FHIR.md. Kept for history; do not use for development.

# FHIR R4 Repository & Core Mappers Module

This module implements the **HL7 FHIR Release 4 (R4)** interoperability layer for HealthDastaan, enabling seamless bi-directional integration with standard healthcare systems, electronic health record (EHR) platforms, and the deployed central HAPI FHIR server at **`https://fhir.healthdastaan.com/`**.

---

## 1. Architecture Overview

The FHIR layer is an **independent domain module** (`FhirModule`) registered in `AppModule`. It coordinates cleanly across `PhrModule` and `ConsentModule` while preserving strict 4-tier boundaries:

```
                      Client / External EHR
                                │
                       [HTTPS / Bearer JWT]
                                │
                                ▼
                        FhirController
                                │
                                ▼
                           FhirService
                                │
              ┌─────────────────┴─────────────────┐
              ▼                                   ▼
      PhrRepository / Repositories          HapiFhirClient
   (Consent Check via                      (HTTP to https://
    verifyClinicalAccess())              fhir.healthdastaan.com)
              │                                   │
              ▼                                   ▼
    PostgreSQL (`fhir_resources`)         HAPI FHIR R4 Store
```

### Key Architectural Tenets:
1. **Zero Client Trust & Strict Consent Enforcement**:
   - Access to clinical resources in FHIR format requires strict consent validation.
   - For patient self-access, ownership is verified (`patient.id === req.user.id`).
   - For practitioners and organizations, `ConsentService.verifyClinicalAccess()` validates active consent for the requested clinical category (`all`, `vitals`, `consultation`, `diagnostics`, `medications`, `allergies`, `documents`).
2. **On-the-Fly Dynamic Mapping + Local Auditable Repository**:
   - Internal relational PHR entities (`patients`, `encounters`, `observations`, `conditions`, `document_references`) are dynamically converted to pure FHIR R4 JSON structures.
   - Persisted resources in the `fhir_resources` table maintain immutable historical versioning (`version_id` auto-incrementing on each change).
3. **External Interoperability via HAPI FHIR**:
   - A dedicated `HapiFhirClient` communicates with the production HAPI FHIR server (`https://fhir.healthdastaan.com/`).
   - Supports manual and automated syncing of patient clinical records (`POST /v1/fhir/patients/:id/sync`).

---

## 2. Directory Structure

```
src/modules/fhir/
├── dto/
│   ├── sync-patient-query.dto.ts  # Input validation DTO for sync operations
│   └── index.ts                   # DTO barrel export
├── types/
│   └── fhir-r4.types.ts           # Pure TypeScript FHIR R4 resource definitions
├── mappers/
│   ├── patient.mapper.ts          # Internal Patient <-> FHIR R4 Patient mapper
│   ├── encounter.mapper.ts        # Internal Encounter <-> FHIR R4 Encounter mapper
│   ├── observation.mapper.ts      # Internal Observation <-> FHIR R4 Observation mapper
│   ├── condition.mapper.ts        # Internal Condition <-> FHIR R4 Condition mapper
│   ├── document.mapper.ts         # Internal DocumentReference <-> FHIR R4 DocumentReference mapper
│   ├── bundle.mapper.ts           # FHIR R4 Bundle assembler (collection / searchset)
│   ├── mappers.spec.ts            # Unit tests for all mappers
│   └── index.ts                   # Mapper barrel export
├── fhir.repository.ts             # Direct Prisma abstraction for `fhir_resources` table
├── fhir.repository.spec.ts        # Unit tests for fhir repository
├── hapi-fhir.client.ts            # HTTP Client for external HAPI FHIR Server
├── fhir.service.ts                # FHIR Business logic & consent gating
├── fhir.service.spec.ts           # Unit tests for fhir service
├── fhir.controller.ts             # REST endpoints returning `application/fhir+json`
├── fhir.controller.spec.ts        # Unit tests for fhir controller
├── fhir.module.ts                 # Independent NestJS module definition
└── README.md                      # This documentation
```
├── fhir.repository.ts             # Direct Prisma abstraction for `fhir_resources` table
├── fhir.repository.spec.ts        # Unit tests for fhir repository
├── hapi-fhir.client.ts            # HTTP Client for external HAPI FHIR Server
├── fhir.service.ts                # FHIR Business logic & consent gating
├── fhir.service.spec.ts           # Unit tests for fhir service
├── fhir.controller.ts             # REST endpoints returning `application/fhir+json`
├── fhir.controller.spec.ts        # Unit tests for fhir controller
└── README.md                      # This documentation
```

---

## 3. Supported FHIR R4 Resources & Code Systems

| Resource | Internal Entity | Primary Code Systems Used |
|---|---|---|
| **Patient** | `patients` + `patient_identifiers` | `http://healthdastaan.gov.pk/identifiers/cnic` (National CNIC hash), `http://healthdastaan.gov.pk/identifiers/mrn` (Hospital MRN) |
| **Observation** | `observations` | LOINC (`http://loinc.org`) e.g. `85354-9` (Blood Pressure), `8867-4` (Heart Rate), `8310-5` (Body Temp) |
| **Encounter** | `encounters` | `http://terminology.hl7.org/CodeSystem/v3-ActCode` (`AMB`, `IMP`, `EMER`, `VR`) |
| **Condition** | `conditions` | ICD-10 (`http://hl7.org/fhir/sid/icd-10`), SNOMED CT (`http://snomed.info/sct`) |
| **DocumentReference** | `document_references` | LOINC for clinical notes, standard IANA MIME types for attachments |
| **Bundle** | Aggregated patient record | Type: `collection` or `searchset` with `entry[].resource` array |

---

## 4. API Endpoints

### 1. Health Probe
- **Method / Path**: `GET /v1/fhir/health`
- **Auth**: Public
- **Description**: Probes local FHIR repository readiness and external HAPI FHIR server reachability.
- **Response**:
```json
{
  "status": "UP",
  "hapiFhir": {
    "status": "UP",
    "endpoint": "https://fhir.healthdastaan.com/fhir"
  },
  "timestamp": "2026-11-17T14:30:00.000Z"
}
```

### 2. Patient `$everything` Bundle
- **Method / Path**: `GET /v1/fhir/patients/:id/$everything`
- **Auth**: Bearer JWT (Patient owner or Practitioner/Org with active consent)
- **Response Header**: `Content-Type: application/fhir+json`
- **Description**: Returns all clinical resources for the specified patient wrapped in a FHIR R4 Bundle.

### 3. Retrieve Single FHIR Resource
- **Method / Path**: `GET /v1/fhir/:resourceType/:id`
- **Auth**: Bearer JWT
- **Response Header**: `Content-Type: application/fhir+json`
- **Supported `resourceType`**: `Patient`, `Observation`, `Encounter`, `Condition`, `DocumentReference`.

### 4. Sync Patient to HAPI FHIR
- **Method / Path**: `POST /v1/fhir/patients/:id/sync`
- **Auth**: Bearer JWT (Admin, Practitioner, or Patient)
- **Description**: Gathers all clinical records for the patient, transforms each into FHIR R4, and sends `PUT /<ResourceType>/<id>` requests to `https://fhir.healthdastaan.com/`.

---

## 5. Security & Verification

- **Row Level Security (RLS)**: Enforced via PostgreSQL session variables (`app.current_user_id`, `app.current_org_id`, `app.authorized_patient_ids`) to guarantee cross-tenant isolation.
- **Unit & Integration Tests**:
  - `mappers.spec.ts`: Tests bidirectional mapping, edge cases, and code system formatting.
  - `fhir.repository.spec.ts`: Tests resource persistence, versioning, and queries.
  - `fhir.service.spec.ts`: Tests consent checks and bundle composition.
  - `fhir.controller.spec.ts`: Tests HTTP request handling and response contracts.
  - `test/fhir.e2e-spec.ts`: Full integration tests against PostgreSQL and HAPI FHIR probe.
