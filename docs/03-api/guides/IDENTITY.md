# Identity & Master Patient Index (MPI) API Guide

> **Status:** Current · **Last updated:** 2026-12-05 · **Owner:** Abdul Rafay · **Source of truth for:** `/v1/identity/*` endpoints, duplicate scoring weights, and audit codes from `IdentityController` and `IdentityService`

Controller: `src/modules/identity/identity.controller.ts` · Guards: `JwtAuthGuard`, `RolesGuard` · OpenAPI contract: [../openapi.json](../openapi.json)

---

## Endpoints (`9` Operations)

| Method | Path | Allowed Roles | Purpose |
|---|---|---|---|
| `GET` | `/v1/identity/review-tasks` | `super_admin`, `verification_admin`, `support_admin` | List duplicate review tasks (`status`, `patientId`, `page`, `limit`) |
| `GET` | `/v1/identity/review-tasks/:id` | `super_admin`, `verification_admin`, `support_admin` | Get review task detail with both candidate patient profiles & identifiers |
| `POST` | `/v1/identity/review-tasks/:id/resolve` | `super_admin`, `verification_admin` | Resolve task (`confirmed_same` triggers atomic merge; `confirmed_different` / `dismissed`) |
| `POST` | `/v1/identity/detect-duplicates` | `super_admin` | Trigger deterministic duplicate detection across active patients (or single `patientId`) |
| `POST` | `/v1/identity/merge` | `super_admin` | Manually merge `sourcePatientId` into `targetPatientId` with mandatory `reason` |
| `GET` | `/v1/identity/patients/:id/merge-history` | `super_admin`, `verification_admin`, `support_admin`, `compliance_admin` | List append-only merge, undo, and record-move history for a patient |
| `POST` | `/v1/identity/merge/:historyId/undo` | `super_admin` | Transactional full reversal of a merge from snapshot |
| `GET` | `/v1/identity/patients/:id/records` | `super_admin`, `verification_admin` | List movable clinical records for a patient |
| `POST` | `/v1/identity/move-record` | `super_admin`, `verification_admin` | Move a mislinked clinical record (cascades child records for encounters) |

---

## Deterministic Duplicate Scoring Engine (`IdentityService.scorePatientPair`)

Candidate pairs scoring **≥ 50** generate an `open` `identity_review_tasks` row (score clamped to `[0, 100]`):

| Signal | Weight | Condition |
|---|---|---|
| **CNIC HMAC match** | **`+50`** | Matching `cnic_hash` `lookup_hash` |
| **Passport match** | **`+30`** | Identical `passport` identifier |
| **Phone match** | **`+25`** | Identical normalized Pakistani E.164 phone |
| **Demographic match** | **`+25`** | Normalized name match + identical DOB + identical non-unknown gender |
| **Conflicting CNIC penalty** | **`-50`** | Both patients have CNIC fingerprints that do not match |

Previously reviewed pairs (`confirmed_different` / `confirmed_same`) are skipped on rescan unless a patient's `updatedAt > resolvedAt`.

---

## Audit Log Action Codes & Integrity Rules

| Action Code | Trigger |
|---|---|
| `IDENTITY_DETECT_DUPLICATES` | Duplicate detection scan executed |
| `IDENTITY_REVIEW_TASK_RESOLVED` | Review task resolved (`confirmed_same`, `confirmed_different`, `dismissed`) |
| `PATIENT_MERGE` | Patient merge completed (manual or via `confirmed_same`) |
| `PATIENT_MERGE_UNDO` | Merge reversed via snapshot |
| `CLINICAL_RECORD_MOVED` | Individual clinical record moved (`<resourceType>:<recordId>`) |

- Merges acquire `SELECT ... FOR UPDATE` locks in sorted UUID order, execute with `app.identity_correction = 'true'`, reject merging two active portal accounts (`409 Conflict`), and append immutable rows to `patient_merge_history`.

## Moving an individual record

Fetch the source patient's record list before choosing a record. Send the returned record UUID as `recordId` with its `resourceType`, the source and target patient UUIDs, and a reason of 5–1,000 characters. Use the record UUID for `recordId`. Supported move types come from `MovableClinicalResourceType` in `src/modules/identity/dto/move-record.dto.ts`. See the [OpenAPI DTO](../openapi.json) for the request fields and enum.
