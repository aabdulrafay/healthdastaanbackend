> ARCHIVED on 2026-12-05 – replaced by docs/03-api/guides/IDENTITY.md. Kept for history; do not use for development.

# Identity Module — M3 Master Patient Index API Reference

> **Module**: M3 — Identity Matching & Merge  
> **Base Path**: `/v1/identity`  
> **Auth**: All endpoints require `Authorization: Bearer <JWT>`  
> **Admin Roles**: `super_admin`, `verification_admin`, `support_admin`, `compliance_admin`

---

## Overview

The Identity Module maintains the **Master Patient Index (MPI)** by detecting duplicate patient records, creating identity review workflows, safely merging duplicate patients, supporting full transactional undo, and moving mislinked clinical records with an immutable audit history.

### Business Rules
- Only Admin roles may access any endpoint in this module.
- Only `super_admin` may trigger manual detection, perform merges, and undo merges.
- `verification_admin` may list tasks, view task detail, resolve tasks (triggering merges via `confirmed_same`), and move mislinked clinical records.
- Merges, undos, and record moves are **transactional** and use `app.identity_correction = true` for RLS bypass.
- `patient_merge_history` is **append-only** (enforced by PostgreSQL trigger `trg_prevent_patient_merge_history_tamper`).
- Source patients are **soft-deprecated** (never hard-deleted — ADR-028).
- Patients with dual active portal accounts (`userId`) cannot be merged without prior administrative resolution (`409 Conflict`).
- Already-merged records cannot be re-merged or moved (`400 Bad Request`).
- Deterministic row-level locking (`SELECT ... FOR UPDATE` in alphabetical UUID order) serializes concurrent merges and prevents deadlocks.
- Review task resolution is atomic (single-statement conditional update); concurrent resolution attempts are rejected.
- Conflicting active consents during merge are gracefully superseded (`withdrawn`), captured in the merge snapshot, and restored to active on undo.
- Previously dismissed or confirmed-different pairs are re-evaluated during duplicate scans if material identity evidence changes (`updatedAt > resolvedAt`).

---

## Match Scoring & Detection Engine

The duplicate detection engine uses a deterministic additive scoring model with conflicting identity penalties:

| Signal | Score | Description |
|---|---|---|
| Matching CNIC lookup fingerprint (`lookup_hash`) | **+50** | Identical HMAC-SHA256 lookup hash of national CNIC |
| Matching `passport` identifier | **+30** | Identical passport number |
| Matching `phone` identifier | **+25** | Identical normalized Pakistani phone (`+923xxxxxxxxx`) |
| Strong demographic match | **+25** | Normalized name match AND same DOB AND same non-unknown gender |
| **Conflicting CNIC penalty** | **-50** | Both records possess registered CNIC fingerprints that do not match |
| **Maximum score (capped)** | **100** | Minimum score capped at 0 |

A candidate pair must score **≥ 50** to create a review task. Pairs that have already been reviewed (`confirmed_different` or `confirmed_same`) or already have an open task are automatically skipped during rescanning, unless either patient's record was modified with new identity evidence after the review was resolved (`patient.updatedAt > previousReview.resolvedAt`).

---

## Endpoints

### 1. Run Duplicate Detection

```
POST /v1/identity/detect-duplicates
```

**Required Role**: `super_admin`

**Description**: Runs deterministic duplicate detection across all active non-merged patients. Creates `identity_review_tasks` for pairs scoring ≥ 50. Skips open and previously reviewed tasks.

**Request Body**:
```json
{
  "patientId": "550e8400-e29b-41d4-a716-446655440001"
}
```

| Field | Type | Required | Description |
|---|---|---|---|
| `patientId` | UUID | No | Scope detection to a single patient vs all patients |

**Response** `200 OK`:
```json
{
  "success": true,
  "data": {
    "message": "Duplicate detection complete. 3 new review task(s) created, 1 existing task(s) skipped.",
    "tasksCreated": 3,
    "tasksSkipped": 1
  },
  "requestId": "<uuid>"
}
```

---

### 2. List Review Tasks

```
GET /v1/identity/review-tasks
```

**Required Role**: `super_admin`, `verification_admin`, `support_admin`

**Query Parameters**:
| Param | Type | Default | Description |
|---|---|---|---|
| `page` | integer | 1 | Page number (1-based) |
| `limit` | integer | 20 | Items per page (max 100) |
| `status` | enum | — | Filter: `open`, `confirmed_same`, `confirmed_different`, `dismissed` |
| `patientId` | UUID | — | Filter tasks involving a specific patient |

**Response** `200 OK`:
```json
{
  "success": true,
  "data": [
    {
      "id": "task-uuid",
      "patientId": "patient-aaa-uuid",
      "candidatePatientId": "patient-bbb-uuid",
      "matchScore": "75.00",
      "matchReason": "Matched on: cnic_hash_match, phone_match (score: 75)",
      "status": "open",
      "resolvedByUserId": null,
      "resolvedAt": null,
      "createdAt": "2026-11-17T07:00:00.000Z",
      "patient": { "id": "...", "givenName": "Ali", "familyName": "Khan", "identifiers": [] },
      "candidatePatient": { "id": "...", "givenName": "Ali", "familyName": "Khan", "identifiers": [] },
      "resolvedByUser": null
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 5,
    "totalPages": 1
  },
  "requestId": "<uuid>"
}
```

---

### 3. Get Single Review Task

```
GET /v1/identity/review-tasks/:id
```

**Required Role**: `super_admin`, `verification_admin`, `support_admin`

**Path Params**:
| Param | Type | Description |
|---|---|---|
| `id` | UUID | Review task UUID |

**Response** `200 OK`: Single review task object with nested patient profiles and identifiers.

---

### 4. Resolve Review Task

```
POST /v1/identity/review-tasks/:id/resolve
```

**Required Role**: `super_admin`, `verification_admin`

**Path Params**:
| Param | Type | Description |
|---|---|---|
| `id` | UUID | Review task UUID |

**Request Body**:
```json
{
  "resolution": "confirmed_same",
  "reason": "CNIC hash and phone match confirmed by hospital records."
}
```

| Field | Type | Required | Description |
|---|---|---|---|
| `resolution` | enum | **Yes** | `confirmed_same` \| `confirmed_different` \| `dismissed` |
| `reason` | string | No | Optional explanation (max 500 chars) |

**Behavior**:
- `confirmed_same` → atomically triggers patient merge (sourcePatient = candidate, targetPatient = primary)
- `confirmed_different` / `dismissed` → marks resolved without merge (prevents recreation in future runs)

---

### 5. Manual Merge

```
POST /v1/identity/merge
```

**Required Role**: `super_admin`

**Request Body**:
```json
{
  "targetPatientId": "550e8400-e29b-41d4-a716-446655440001",
  "sourcePatientId": "550e8400-e29b-41d4-a716-446655440002",
  "reason": "CNIC hash match confirmed. Duplicate from hospital onboarding.",
  "reviewTaskId": "550e8400-e29b-41d4-a716-446655440099"
}
```

| Field | Type | Required | Description |
|---|---|---|---|
| `targetPatientId` | UUID | **Yes** | Surviving master patient (kept as primary identity) |
| `sourcePatientId` | UUID | **Yes** | Deprecated patient (merged into target) |
| `reason` | string | **Yes** | Mandatory audit reason (min 5, max 1000 chars) |
| `reviewTaskId` | UUID | No | Optional linked review task UUID |

**Safety Checks**:
- `targetPatientId === sourcePatientId` returns `400 Bad Request`.
- If either patient is already merged into another record, returns `400 Bad Request`.
- If both patients possess active portal accounts (`userId`), returns `409 Conflict`.
- Identifiers are deduplicated prior to reassignment to avoid transaction abortion from unique constraint violations.
- Stale review tasks referencing the source patient are automatically dismissed.

**Response** `200 OK`:
```json
{
  "success": true,
  "data": {
    "message": "Patient merge completed successfully",
    "mergeHistoryId": "merge-hist-uuid",
    "targetPatientId": "550e8400-e29b-41d4-a716-446655440001",
    "sourcePatientId": "550e8400-e29b-41d4-a716-446655440002",
    "identifiersMoved": 1,
    "clinicalRecordsMoved": {
      "encounters": 3,
      "observations": 7,
      "conditions": 2
    }
  },
  "requestId": "<uuid>"
}
```

---

### 6. Get Merge History

```
GET /v1/identity/patients/:id/merge-history
```

**Required Role**: `super_admin`, `verification_admin`, `support_admin`, `compliance_admin`

**Path Params**:
| Param | Type | Description |
|---|---|---|
| `id` | UUID | Patient UUID |

**Query Parameters**:
| Param | Type | Default | Description |
|---|---|---|---|
| `page` | integer | 1 | Page number |
| `limit` | integer | 20 | Items per page (max 100) |

**Response** `200 OK`: Paginated list of merge, undo, and move records for the specified patient.

---

### 7. Undo Merge

```
POST /v1/identity/merge/:historyId/undo
```

**Required Role**: `super_admin`

**Path Params**:
| Param | Type | Description |
|---|---|---|
| `historyId` | UUID | Merge history record UUID (from `patient_merge_history`) |

**Description**: Fully reverses a previous merge using the snapshot data captured at merge time:
1. Reverses clinical records back to source patient using tracked record IDs across all clinical models.
2. Re-assigns moved identifiers back to source patient.
3. Re-creates deleted duplicate identifiers on source patient.
4. Restores original patient names and transfers user account back if applicable.
5. Writes an immutable `undo` entry into `patient_merge_history`.

**Error Responses**:
| Status | Condition |
|---|---|
| `400` | Target patient has subsequently been merged into another patient |
| `400` | Record action is not `merge` |
| `409` | Merge has already been undone |
| `404` | Merge history record not found |

---

### 8. Move Mislinked Clinical Record

```
POST /v1/identity/move-record
```

**Required Role**: `super_admin`, `verification_admin`

**Description**: Reassigns an individual erroneously linked clinical record (encounter, observation, condition, medication request, etc.) to the correct patient identity. When moving an encounter, automatically cascades to all attached child observations, conditions, medication requests, and documents. Writes an immutable `patient_merge_history` record with `action: 'move'` and `recordRef: '<resourceType>:<recordId>'`.

**Request Body**:
```json
{
  "sourcePatientId": "550e8400-e29b-41d4-a716-446655440001",
  "targetPatientId": "550e8400-e29b-41d4-a716-446655440002",
  "resourceType": "encounter",
  "recordId": "550e8400-e29b-41d4-a716-446655440099",
  "reason": "Blood report erroneously filed under brother's profile during intake."
}
```

| Field | Type | Required | Description |
|---|---|---|---|
| `sourcePatientId` | UUID | **Yes** | Current patient UUID owning the clinical record |
| `targetPatientId` | UUID | **Yes** | Correct patient UUID to receive the record |
| `resourceType` | enum | **Yes** | `encounter`, `observation`, `condition`, `medication_request`, `medication_statement`, `allergy_intolerance`, `document_reference`, `appointment`, `immunization`, `procedure` |
| `recordId` | UUID | **Yes** | UUID of the clinical record being moved |
| `reason` | string | **Yes** | Mandatory audit explanation (min 5, max 1000 chars) |

**Response** `200 OK`:
```json
{
  "success": true,
  "data": {
    "message": "Clinical record 'encounter:550e8400-e29b-41d4-a716-446655440099' successfully moved",
    "historyId": "merge-hist-uuid",
    "sourcePatientId": "550e8400-e29b-41d4-a716-446655440001",
    "targetPatientId": "550e8400-e29b-41d4-a716-446655440002",
    "resourceType": "encounter",
    "recordId": "550e8400-e29b-41d4-a716-446655440099",
    "childRecordsMoved": {
      "observations": ["obs-uuid-1", "obs-uuid-2"],
      "conditions": ["cond-uuid-1"]
    }
  },
  "requestId": "<uuid>"
}
```

---

## Audit Log Action Codes

| Action Code | Trigger | Criticality |
|---|---|---|
| `IDENTITY_DETECT_DUPLICATES` | Manual duplicate detection run | Normal |
| `IDENTITY_REVIEW_TASK_RESOLVED` | Review task resolution (any status) | Normal |
| `PATIENT_MERGE` | Patient merge (manual or via confirmed_same) | **Critical** |
| `PATIENT_MERGE_UNDO` | Merge undo executed | **Critical** |
| `CLINICAL_RECORD_MOVED` | Mislinked clinical record moved | **Critical** |
