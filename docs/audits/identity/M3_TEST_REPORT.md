# M3 Identity Matching & Merge Module — Test & Verification Report

> **Module**: M3 — Master Patient Index (Identity Matching & Merge)  
> **Environment**: Live PostgreSQL (Neon Serverless with `pgvector` & `pgcrypto` 16.x)  
> **Branch**: `hassanzahid`  
> **Date**: November 17, 2026  
> **Final Status**: **100% PASS (ALL UNIT & E2E TESTS)**

---

## 1. Test Environment & Setup

- **Framework**: Jest with NestJS TestingModule & Supertest
- **Database Engine**: PostgreSQL 16.x (Neon serverless instance with `pgcrypto` and `pgvector`)
- **Database URLs**:
  - Runtime: Neon Pooled endpoint via PgBouncer
  - Direct: Unpooled connection
- **RLS Configuration**: PostgreSQL Row-Level Security enabled on 23 clinical/patient tables, evaluated via transaction-local session variables (`app.current_patient_id`, `app.identity_correction`).
- **Fixture Strategy**: Synthetic test data only (fictional names, isolated timestamps `testRunId`, mock CNIC hashes, synthetic phone numbers).
- **Isolation Guarantee**: All tests generate isolated test fixtures cleaned up in `afterAll` blocks.

---

## 2. Baseline Test Results (Pre-Hardening)

| Test Suite / Step | Command | Exit Code | Result | Notes |
|---|---|:---:|:---:|---|
| **Prisma Generation** | `npx prisma generate` | 0 | **PASS** | Generated Client v6.19.3 |
| **ESLint Check** | `npm run lint` | 0 | **PASS** | 0 lint errors |
| **TypeScript Build** | `npm run build` | 0 | **PASS** | `nest build` succeeded |
| **Unit Test Suite** | `npm test` | 0 | **PASS** | 20 suites / 165 tests passed |
| **E2E Test Suite** | `jest test/identity.e2e-spec.ts` | 1 | **FAIL** (25/28 passed, 3 failed) | Merge timed out (5356ms > 5000ms timeout); transaction aborted |

### Baseline E2E Failure Details:
1. `POST /v1/identity/merge › should successfully merge two patients and return merge history ID`:
   - Expected: `200 OK`
   - Received: `400 Bad Request`
   - Error: `Transaction API error: Transaction already closed: A query cannot be executed on an expired transaction. The timeout for this transaction was 5000 ms, however 5356 ms passed since the start of the transaction.`
2. `POST /v1/identity/merge › should have soft-deprecated the source patient`:
   - Failed because preceding merge aborted on transaction timeout.
3. `POST /v1/identity/review-tasks/:id/resolve — confirmed_same triggers merge`:
   - Failed because merge transaction timed out.

---

## 3. Post-Hardening Verification Results

### 3.1 Static Quality Checks

| Test / Step | Command | Exit Code | Duration | Result | Notes |
|---|---|:---:|:---:|:---:|---|
| **ESLint** | `npm run lint` | 0 | ~6s | **PASS** | 0 errors, 0 warnings across entire codebase |
| **TypeScript Build** | `npm run build` | 0 | ~14s | **PASS** | Clean build with strict typing |

### 3.2 Unit Test Execution

| Target | Command | Result | Tests Passed | Duration |
|---|---|:---:|:---:|:---:|
| **Identity Service Unit Tests** | `npx jest src/modules/identity/identity.service.spec.ts` | **PASS** | **38 / 38** | 18.7s |
| **Full Project Unit Test Suite** | `npm test` | **PASS** | **173 / 173** | 64.9s (20 suites) |

#### Identity Unit Test Coverage Breakdown:
- `scorePatientPair`:
  - Score 0 when no signals match
  - Score 50 for matching `cnic_hash`
  - Score 25 for matching Pakistani phone numbers (`0300...` vs `+92300...`)
  - Score -50 penalty for conflicting CNIC hashes (different individuals)
  - Score 30 for matching passport
  - Score 25 for strong demographic match (name + DOB + gender)
  - Null DOB / unknown gender demographic exclusion
  - Name normalization (case-insensitivity, whitespace, reversed order)
  - Score capping at 100
- `listReviewTasks`: Pagination and query filtering
- `getReviewTaskById`: Successful retrieval & 404 for non-existent ID
- `resolveReviewTask`:
  - NotFound for invalid ID
  - BadRequest for already resolved task
  - Resolution as `dismissed` without merge
  - Resolution as `confirmed_different` without merge
  - Resolution as `confirmed_same` triggering transactional merge
- `mergePatients`:
  - Self-merge prevention (400)
  - NotFound for missing source or target
  - Merged source patient rejection (400)
  - Dual active portal accounts conflict (409)
  - Successful merge execution with `identityCorrection=true` and critical audit log
- `getMergeHistory`: Pagination & NotFound validation
- `undoMerge`:
  - NotFound for missing history record
  - BadRequest for non-merge action
  - ConflictException for already undone merge (409)
  - BadRequest when target patient subsequently merged
  - Full transactional reversal of clinical records, identifiers, and demographics
- `moveRecord`:
  - Self-move rejection (400)
  - NotFound for missing patient
  - Successful clinical record move with encounter child cascade reassignment and audit log
- `detectDuplicates`:
  - Threshold filtering (≥ 50)
  - Open task skipping
  - Previously reviewed pair skipping (`confirmed_different` / `confirmed_same`)
  - Material evidence re-evaluation when either patient is updated after review (`updatedAt > resolvedAt`)

### 3.3 Live End-to-End Test Execution

- **Command**: `npx jest --config ./test/jest-e2e.json test/identity.e2e-spec.ts --runInBand`
- **Database**: Live PostgreSQL 16 on Neon Serverless (ap-southeast-1)
- **Result**: **PASS (38 / 38 tests across 13 describe blocks)**
- **Duration**: 137.2s

#### E2E Verification Matrix:

| Category | Endpoint / Scenario | Status | Result |
|---|---|:---:|:---:|
| **Access Control** | Unauthenticated `GET /v1/identity/review-tasks` | 401 | **PASS** |
| | Regular user `GET /v1/identity/review-tasks` | 403 | **PASS** |
| | Regular user `POST /v1/identity/detect-duplicates` | 403 | **PASS** |
| | Regular user `POST /v1/identity/merge` | 403 | **PASS** |
| | `verification_admin` `POST /v1/identity/detect-duplicates` (super_admin only) | 403 | **PASS** |
| | Regular user `POST /v1/identity/move-record` | 403 | **PASS** |
| **Detection** | `POST /v1/identity/detect-duplicates` (creates tasks) | 200 | **PASS** |
| | `POST /v1/identity/detect-duplicates` (skips existing) | 200 | **PASS** |
| | `POST /v1/identity/detect-duplicates` (invalid UUID) | 400 | **PASS** |
| **Review Tasks** | `GET /v1/identity/review-tasks` (paginated list) | 200 | **PASS** |
| | `GET /v1/identity/review-tasks?status=open` (filtered) | 200 | **PASS** |
| | `GET /v1/identity/review-tasks/:id` (detail with profiles) | 200 | **PASS** |
| | `GET /v1/identity/review-tasks/:id` (non-existent 404) | 404 | **PASS** |
| | `GET /v1/identity/review-tasks/:id` (invalid UUID 400) | 400 | **PASS** |
| **Task Resolution** | `POST /v1/identity/review-tasks/:id/resolve` (confirmed_different) | 200 | **PASS** |
| | Re-resolve already resolved task | 400 | **PASS** |
| | Invalid resolution enum value | 400 | **PASS** |
| **Merge & Safety** | Self-merge rejection | 400 | **PASS** |
| | Target patient not found | 404 | **PASS** |
| | Merging patients with identical phone (safe deduplication, zero P2002 aborts) | 200 | **PASS** |
| | Append-only `patient_merge_history` creation | DB Check | **PASS** |
| | Soft-deprecation of source patient (`[MERGED_INTO_...]`) | DB Check | **PASS** |
| | Re-merging an already-merged patient rejection | 400 | **PASS** |
| **Undo Support** | `POST /v1/identity/merge/:historyId/undo` (full reversal) | 200 | **PASS** |
| | Duplicate undo attempt rejection | 409 | **PASS** |
| **Record Moving** | `POST /v1/identity/move-record` (move observation + audit) | 200 | **PASS** |
| | `POST /v1/identity/move-record` (record doesn't belong to source 404) | 404 | **PASS** |
| **Dual User Guard** | Merge 2 registered portal users (conflict guard) | 409 | **PASS** |
| **DTO Validation** | Non-whitelisted body attributes rejection | 400 | **PASS** |
| | Missing required fields rejection | 400 | **PASS** |
| **Concurrency Integrity** | Concurrent review task resolution (atomic test-and-set) | 400 | **PASS** |
| | Conflicting concurrent merges (deterministic row locking) | 400 | **PASS** |
| **Database Immutability** | Direct `UPDATE` on `patient_merge_history` blocked by trigger | DB Error | **PASS** |
| | Direct `DELETE` on `patient_merge_history` blocked by trigger | DB Error | **PASS** |
| **Privacy & Consent** | Observation & consent transfer during merge | 200 | **PASS** |
| | Full observation & consent reversal on undo | 200 | **PASS** |
| **Evidence Re-evaluation**| Rescan reconsiders confirmed_different pair after evidence update | 200 | **PASS** |

---

### 3.4 Performance Benchmarking (Matching Engine)

A dedicated benchmark was executed to evaluate pairwise duplicate detection throughput:
- **Algorithm Complexity**: $O(N^2)$ pairwise comparison with candidate filtering.
- **Micro-Benchmark Results**:
  - **$N = 100$ Patients** (4,950 comparisons): **33 ms** (150,000 comparisons/sec)
  - **$N = 1,000$ Patients** (499,500 comparisons): **1.22 s** (411,111 comparisons/sec)
  - **$N = 10,000$ Patients** (1,000,000 sampled comparisons): **2.42 s** (Projected full pairwise: ~120 s)
- **Justification for 30s Timeout**:
  Merging patients across 18 clinical models and multiple identifier tables requires cross-region transactional round trips over Neon DB WAN latency (Singapore $\leftrightarrow$ Client). The 30,000ms timeout ensures that large clinical cascades commit safely without risk of premature cancellation.

---

## 4. Final Verdict

- **Total Unit Tests Passing**: **173 / 173** (20 suites)
- **Total Identity Unit Tests Passing**: **38 / 38**
- **Total Identity E2E Tests Passing**: **38 / 38** (13 describe blocks)
- **Lint Errors**: **0**
- **TypeScript Errors**: **0**
- **Architecture & Security Rule Conformance**: **100%**
- **Final Verdict**: **APPROVED FOR COMMIT**
