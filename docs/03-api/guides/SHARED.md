# Shared Clinical Access API Guide

> **Status:** Current · **Last updated:** 2026-12-05 · **Owner:** Abdul Rafay · **Source of truth for:** `/v1/shared/patients/*` consent-gated clinician & organization endpoints (`UC-08`, `UC-09`)

Controller: `src/modules/shared/shared.controller.ts` · Guards: `JwtAuthGuard`, `RolesGuard` (`@Roles('practitioner', 'org_staff')`) · OpenAPI contract: [../openapi.json](../openapi.json)

---

## Endpoints (`9` Operations)

| Method | Path | Required Consent | Purpose |
|---|---|---|---|
| `GET` | `/v1/shared/patients` | Any active consent | Lists patients who granted active consent to the caller or their verified organization |
| `GET` | `/v1/shared/patients/:patientId/summary` | Active `read` consent | Aggregated consented summary (allergies, conditions, medications, vitals) |
| `GET` | `/v1/shared/patients/:patientId/observations` | Active `read` (`vitals`/`labs`/`all`) | Lists shared vitals and lab observations (paginated) |
| `POST` | `/v1/shared/patients/:patientId/observations` | Active `write` (`vitals`/`labs`/`all`) | Records a practitioner/org observation (auto-queues `fhir_sync_outbox`) |
| `GET` | `/v1/shared/patients/:patientId/conditions` | Active `read` (`conditions`/`all`) | Lists shared conditions/diagnoses |
| `POST` | `/v1/shared/patients/:patientId/conditions` | Active `write` (`conditions`/`all`) | Records a confirmed condition/diagnosis (auto-queues `fhir_sync_outbox`) |
| `GET` | `/v1/shared/patients/:patientId/allergies` | Active `read` (`allergies`/`all`) | Lists shared allergies |
| `GET` | `/v1/shared/patients/:patientId/medications` | Active `read` (`medications`/`all`) | Lists shared prescriptions and medication statements |
| `GET` | `/v1/shared/patients/:patientId/documents` | Active `read` (`documents`/`all`) | Lists shared clinical document references |

---

## Zero-Trust & RLS Enforcement

- Every endpoint resolves grantee identity from the verified JWT + live DB approval (`Practitioner.verificationStatus === 'approved'` or `Organization.status === 'verified'`).
- Read endpoints require `ConsentAccessType.read`; write endpoints require `ConsentAccessType.write`.
- Database queries execute via `PrismaService.withContext({ authorizedPatientIds: [patientId], ... })`, enforced by PostgreSQL `FORCE ROW LEVEL SECURITY`.
- Every access check (granted or denied) writes an immutable audit row to `audit_log`.

