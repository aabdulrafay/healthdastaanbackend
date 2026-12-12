# FHIR R4 & Health API Guide

> **Status:** Current · **Last updated:** 2026-12-05 · **Owner:** Abdul Rafay · **Source of truth for:** `/v1/fhir/*` and `/v1/health*` endpoints from `FhirController` and `HealthController`

Controllers: `src/modules/fhir/fhir.controller.ts` & `src/modules/health/health.controller.ts` · OpenAPI contract: [../openapi.json](../openapi.json) · Architecture details: [../../02-architecture/INTEROPERABILITY.md](../../02-architecture/INTEROPERABILITY.md)

---

## Endpoints (`6` Operations)

### FHIR R4 Endpoints (`/v1/fhir/*`, `JwtAuthGuard` + `RolesGuard`)

| Method | Path | Roles | Content-Type | Purpose |
|---|---|---|---|---|
| `GET` | `/v1/fhir/health` | `admin` | `application/json` | Probes HAPI FHIR connectivity and latency (Admin only) |
| `GET` | `/v1/fhir/me/$everything` | `patient` | `application/fhir+json` | Exports authenticated patient's own HL7 FHIR R4 Bundle (includes `Patient.contact` from `patient_contacts`) |
| `GET` | `/v1/fhir/patients/:id/$everything` | `practitioner`, `org_staff` | `application/fhir+json` | Exports consented clinical records (`purpose=treatment`, `accessType=read`) as a FHIR R4 `collection` Bundle |
| `GET` | `/v1/fhir/:resourceType/:id` | `patient`, `practitioner`, `org_staff` | `application/fhir+json` | Exports a single consented FHIR R4 resource |

Supported `resourceType` values: `Patient`, `Observation`, `Condition`, `AllergyIntolerance`, `MedicationStatement`, `MedicationRequest`, `Encounter`, `DocumentReference`.

### System Health Endpoints (`/v1/health*`, Public)

| Method | Path | Purpose |
|---|---|---|
| `GET` | `/v1/health` | System liveness probe (PostgreSQL and AI service connectivity) |
| `GET` | `/v1/health/ready` | System readiness probe (PostgreSQL and HAPI FHIR connectivity; returns `503` if unavailable) |

---

## Important Clarifications

- **No Manual Sync Route**: `POST /v1/fhir/patients/:id/sync` was removed in P4. Clinical writes automatically enqueue `fhir_sync_outbox` rows flushed asynchronously to HAPI FHIR.
- **Self-Export Route**: Patients must use `GET /v1/fhir/me/$everything`, not `/v1/fhir/patients/:id/$everything`.
- **CNIC Masking (`BR-M5-06`)**: Patient CNICs are exported only as HMAC-SHA256 `lookupHash` values under `https://healthdastaan.com/fhir/sid/pk-cnic`.

