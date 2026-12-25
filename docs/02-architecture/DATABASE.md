# Database Architecture & Row-Level Security (RLS)

> **Status:** Current · **Last updated:** 2026-12-22 · **Owner:** Abdul Rafay · **Source of truth for:** Existing database architecture plus CR-02 & B5 schema additions

For column-by-column definitions, foreign keys, and indexes, see [Data Dictionary](../04-data/DATA_DICTIONARY.md).

---

## 1. Overview

HealthDastaan runs on **PostgreSQL 16** (Neon managed PostgreSQL in deployed environments; `pgvector/pgvector:pg16` locally in Docker) with:
- **`pgcrypto`**: UUID generation (`gen_random_uuid()`) and cryptographic helpers.
- **`pgvector`**: 384-dimensional vector columns for planned semantic search and RAG (`knowledge_chunks`, `patient_embeddings`).
- **Fail-Closed Row-Level Security (RLS)**: Enforced via transaction-local PostgreSQL session variables (`set_config(..., true)`) inside `PrismaService.withContext()`.
- **Current Prisma schema draft**: **64 models** and **60 enums**; **26 SQL migrations** are present. The additional schema models/enums are not yet represented by an applied migration. The RLS tables/policies described below reflect only the migrated baseline. Review and approve the exact additive SQL, recovery note, grants, and fail-closed RLS policies before applying anything to Neon development.

### CR-02 additive migration design (draft, not executed)

[`CR-02_SCHEMA_DIFF_REVIEW.sql`](../05-quality/reports/CR-02_SCHEMA_DIFF_REVIEW.sql) is a review-only package containing the additive enum/column/table/FK statements plus:

- **RLS**: `ENABLE` + `FORCE` on `record_versions`, `record_correction_requests`, `profile_change_requests`, all practitioner reference tables and `practitioner_qualifications` / `practitioner_specializations`. Public reference reads use `app_is_admin() OR app_is_system()` for writes; patient ownership, practitioner category consent, author-only correction updates and reviewer review are separate policies. No `DELETE` policy is granted for history or request tables.
- **Correction outbox**: `app_record_correction_allowed()` rechecks the pending request, the recorded author, and active treatment write consent inside the database; `fhir_sync_outbox` insert/update policies only allow `upsert` actions that pass that check.
- **CHECK constraints (all `NOT VALID` until preflight is clean)**: whole PKR fees 0–50,000 and `PKR` currency, issuing country for passport/foreign IDs, PMDC registration format, qualification year minimum, single change-request target, identity-value storage mode, and normalized authority/number uniqueness.
- **Triggers**: qualification year must be current or earlier and at least 16 years after a stored practitioner DOB; never infer a DOB.
- **Recovery**: forward-only compensating migration; no `prisma migrate reset`, no `prisma db push`, no destructive rollback. Record the Neon development branch, checksum, restore point and preflight output before any approved run.

`PrismaService.withContext()` additionally accepts `systemContext`, `isAdmin`, and `recordCorrectionRequestId`, setting transaction-local `app.*` variables only after UUID validation.

---

## 2. Models by Domain

| Domain | Models (selected inventory) | Implementation Status |
|---|---|---|
| **Identity, Auth & Admin (`13`)** | `users`, `admin_profiles`, `system_feature_flags`, `refresh_tokens`, `verification_codes`, `pending_registrations`, `pending_contact_changes`, `registration_rate_limit_buckets`, `patients`, `patient_identifiers`, `patient_contacts`, `identity_review_tasks`, `patient_merge_history` | Includes CR-02 schema additions; deployment pending review |
| **Organizations & Practitioners (`6`)** | `organizations`, `organization_members`, `api_clients`, `practitioners`, `practitioner_credentials`, `practitioner_roles` | Live (`practitioner_credentials` upload endpoint planned for `S2-2`) |
| **PHR Clinical Core (`8`)** | `encounters`, `observations`, `conditions`, `medication_requests`, `medication_statements`, `medication_dose_logs`, `allergy_intolerances`, `document_references` | Live (`medication_dose_logs` added in P3) |
| **Consent, Audit & FHIR (`5`)** | `consents`, `audit_log`, `fhir_resources`, `fhir_sync_outbox`, `idempotency_keys` | Live (`fhir_sync_outbox` + `FhirSyncStatus` added in P4) |
| **Appointments (`3`)** | `availability_slots`, `appointments`, `ratings` | Schema-ready; **Planned (not implemented)** (`M7-1`) |
| **Mental Health, AI & Extensions (`15`)** | `mood_entries`, `assessments`, `ai_conversations`, `care_plans`, `goals`, `recommendations`, `recommendation_feedback`, `knowledge_chunks`, `patient_embeddings`, `immunizations`, `procedures`, `extraction_queue`, `reminders`, `lifestyle_log`, `device_tokens` | Schema-ready; **Planned (not implemented)** (FYP-II) |

---

## 3. Core Entity-Relationship Diagrams

### 3.1 Identity, Auth & Facilities

```mermaid
erDiagram
    users ||--o{ refresh_tokens : owns
    users ||--o{ verification_codes : receives
    users ||--o| admin_profiles : "admin metadata"
    users ||--o| patients : "linked patient"
    users ||--o| practitioners : "practitioner profile"
    users ||--o{ organization_members : "staff membership"
    users ||--o{ device_tokens : registers

    organizations ||--o{ organization_members : employs
    organizations ||--o{ api_clients : authorizes
    organizations ||--o{ practitioner_roles : contracts
    organizations ||--o{ patient_identifiers : assigns

    practitioners ||--o{ practitioner_credentials : submits
    practitioners ||--o{ practitioner_roles : operates_as

    patients ||--o{ patient_identifiers : possesses
    patients ||--o{ patient_contacts : "emergency contacts"
    patients ||--o{ patient_merge_history : "merge audit"
    patients ||--o{ identity_review_tasks : evaluates
```

### 3.2 Clinical Core, Consent & FHIR Outbox

```mermaid
erDiagram
    patients ||--o{ encounters : attends
    organizations ||--o{ encounters : hosts
    practitioner_roles ||--o{ encounters : conducts

    encounters ||--o{ observations : records
    encounters ||--o{ conditions : diagnoses
    encounters ||--o{ medication_requests : prescribes
    encounters ||--o{ document_references : attaches

    patients ||--o{ observations : exhibits
    patients ||--o{ conditions : experiences
    patients ||--o{ medication_requests : receives
    patients ||--o{ medication_statements : reports
    medication_statements ||--o{ medication_dose_logs : logs
    patients ||--o{ allergy_intolerances : has
    patients ||--o{ document_references : owns

    patients ||--o{ consents : grants
    patients ||--o{ fhir_resources : snapshots
    patients ||--o{ fhir_sync_outbox : "queues sync"
    organizations ||--o{ fhir_sync_outbox : scopes
```

---

## 4. Row-Level Security (RLS) Architecture

### 4.1 Fail-Closed Guarantee & Runtime Role

Standard PostgreSQL superusers and Neon's default owner role (`neondb_owner`) carry `BYPASSRLS`, which skips RLS checks.
- Runtime queries use `DATABASE_URL_APP`, connecting as `healthdastaan_app` (`NOSUPERUSER`, `NOBYPASSRLS`) provisioned via [prisma/sql/create_app_role.sql](../../prisma/sql/create_app_role.sql).
- `healthdastaan_app` has `SELECT`, `INSERT`, `UPDATE`, `DELETE` on standard tables, and **`SELECT`, `INSERT` only** on append-only `audit_log` and `patient_merge_history`.
- Without transaction-local session variables set by `PrismaService.withContext()`, RLS evaluates all helper functions to `NULL` / `false` and **denies access (fail-closed)**.

### 4.2 Transaction-Local Session Variables

`PrismaService.withContext(ctx, fn)` (`src/database/prisma.service.ts`) validates UUID inputs and executes `SELECT set_config(key, value, true)` inside `$transaction`:

| Session Variable | SQL Helper Function | Purpose |
|---|---|---|
| `app.user_id` | `app_user_id() RETURNS uuid` | Authenticated user ID |
| `app.current_org_id` | `app_org_id() RETURNS uuid` | Active organization ID |
| `app.current_patient_id` | `app_patient_id() RETURNS uuid` | Active patient ID |
| `app.current_practitioner_id` | `app_practitioner_id() RETURNS uuid` | Active approved practitioner ID |
| `app.authorized_patient_ids` | `app_authorized_patient_ids() RETURNS uuid[]` | Comma-separated patient UUIDs consented to caller |
| `app.identity_correction` | `app_identity_correction() RETURNS boolean` | `'true'` only during M3 transactional merge / undo / move |
| `app.is_admin` | `app_is_admin() RETURNS boolean` | `'true'` for authorized admin governance contexts |
| `app.system_context` | `app_is_system() RETURNS boolean` | `'true'` for background workers (outbox, consent expiry) |

### 4.3 RLS Policy Groups

1. **Clinical & Patient-Scoped Tables (`FORCE ROW LEVEL SECURITY`)**:
   - `encounters`, `observations`, `conditions`, `medication_requests`, `medication_statements`, `medication_dose_logs`, `allergy_intolerances`, `document_references`, `patient_contacts`, `fhir_resources`, `fhir_sync_outbox`, `availability_slots`, `appointments`, `mood_entries`, `assessments`, `ai_conversations`, `care_plans`, `goals` (via parent `care_plans`), `recommendations`, `recommendation_feedback`, `patient_embeddings`, `immunizations`, `procedures`, `extraction_queue`, `ratings`, `reminders`, `lifestyle_log`.
   - Standard `SELECT` allows matching `organization_id = app_org_id()`, `patient_id = app_patient_id()`, `patient_id = ANY(app_authorized_patient_ids())`, or `app_identity_correction()`. `appointments` and `availability_slots` (`20261207191500_m7_1_appointments`) additionally scope to `app_practitioner_id()`.
   - `fhir_sync_outbox` update policy (`20261204130000`) additionally permits `app_is_system()`, `app_is_admin()`, and patient/org owner upsert deduplication (`ON CONFLICT DO UPDATE`).
2. **Patients & Identifiers (`20261204100000`, `FORCE ROW LEVEL SECURITY`)**:
   - `patients` and `patient_identifiers` were hardened with fail-closed RLS policies allowing access by `app_patient_id()`, `app_user_id()`, `created_by_organization_id = app_org_id()`, `app_authorized_patient_ids()`, `app_identity_correction()`, `app_is_admin()`, or `app_is_system()`.
   - Self-registered patients have nullable `created_by_organization_id` (patients are not forced into a tenant organization).
3. **Consent & Append-Only Audit (`20261204100000`, fail-closed)**:
   - `consents`: Legacy `ELSE true` fallback was removed; access is gated strictly to `patient_id`, `grantee_id` (`app_practitioner_id()` / `app_org_id()`), `app_authorized_patient_ids()`, admin, system, or identity correction.
   - `audit_log`: Legacy `WITH CHECK (true)` was replaced with explicit `actor_user_id`, `patient_id`, `organization_id`, admin, system, or identity correction checks; PostgreSQL triggers block `UPDATE` and `DELETE`.
4. **Global / Pre-Auth / Directory Tables (No RLS)**:
   - `users`, `admin_profiles`, `system_feature_flags`, `refresh_tokens`, `verification_codes`, `pending_registrations`, `mfa_challenges`, `mfa_recovery_codes`, `application_sessions`, `patient_merge_history` (append-only trigger), `identity_review_tasks`, `organizations`, `organization_members`, `api_clients`, `practitioners`, `practitioner_credentials`, `practitioner_roles`, `idempotency_keys`, `knowledge_chunks`, `device_tokens`.
5. **CR-02 Registration & Contact Verification Tables (`FORCE ROW LEVEL SECURITY`)**:
   - `pending_contact_changes`: Access is scoped to the owning `app_user_id()` or authorized admin/system contexts.
   - `registration_rate_limit_buckets`: Access is limited to `app_is_system()` contexts.

---

## 5. Migration & Connection Conventions

- **Dual Connection Strings**:
  - `DATABASE_URL`: Pooled URL (`pgbouncer`) for application queries when `DATABASE_URL_APP` is unset (dev/CI).
  - `DATABASE_URL_UNPOOLED`: Direct unpooled connection for `prisma migrate deploy` and DDL operations.
  - `DATABASE_URL_APP`: Unprivileged `healthdastaan_app` (`NOBYPASSRLS`) connection used at runtime by `PrismaService`. *(Note: failing hard in `NODE_ENV=production` when `DATABASE_URL_APP` is missing or privileged is tracked as open defect `S2-08`.)*
- **Migration Rules**:
  - Never use `prisma migrate reset` or `prisma db push` in shared/CI/production pipelines.
  - Generate migrations via `npm run db:migrate` (`prisma migrate dev --create-only`), append any RLS DDL required, review the SQL, and apply with `npm run db:deploy` (`prisma migrate deploy`).
- **Placeholder Runtime URI Format** *(never commit real database hostnames)*:
  ```env
  DATABASE_URL_APP=postgresql://healthdastaan_app:<STRONG_PASSWORD>@<neon-pooler-host>/neondb?sslmode=require
  ```

### Adding a patient- or organization-scoped table

Use a PascalCase Prisma model and map it to the existing plural snake_case table convention. Map camelCase fields to snake_case columns where names differ. Model ownership with the relevant UUID foreign keys and add indexes for the actual owner and date filters. Identify how reads and writes establish owner or tenant context. Review the migration for fail-closed RLS and verify it with the unprivileged runtime role using isolated test data. Apply the migration through the [runbook](../06-operations/RUNBOOK.md).

### Pending CR-02 schema review

The current worktree adds practitioner reference tables, record-version and correction-request tables, profile-change requests, and identity-country fields to `schema.prisma`. These are schema drafts only: there is no generated migration SQL or recovery note, no migration has run, and the new record/request tables do not yet have reviewed fail-closed RLS policies. Obtain approval of the exact additive SQL and recovery note before applying anything to the Neon development branch. Do not deploy the corresponding routes before schema, privileges, and RLS are verified.

### B2 migration review and recovery

Review [20261210120000_session_activity_limits](../../prisma/migrations/20261210120000_session_activity_limits/migration.sql) before applying it to the confirmed Neon development branch. The migration adds four nullable columns to `refresh_tokens` in one transaction and uses the earliest stored creation timestamp in each live token family. Because qualifying historical activity was never recorded, that timestamp is the conservative baseline for inactivity. Existing legacy administrative and professional-only accounts use the portal suggested by their stored account role. A legacy patient-role row keeps an unspecified portal to preserve mobile use.

A failed transaction rolls back its DDL and backfill together. If application rollout fails after the migration commits, restore the prior application build and keep the additive columns and values. Verify the applied migration and count rows with `session_created_at IS NOT NULL` immediately after migration and before starting the new application. Save the count with the deployment record. Pending, unrelated schema drafts require their own review.

### B3 payment migration review and recovery

[Migration SQL](../../prisma/migrations/20261211120000_test_appointment_payments/migration.sql) adds one appointment status, two nullable appointment columns, two payment enums, and a payments table with uniqueness, ownership, and amount constraints. Existing appointments keep their current status and have no payment data backfilled. The SQL enables and forces RLS on payment rows. It grants the runtime role read and write statements subject to the policies and gives it no delete privilege on payments. Clinicians receive a projection from the authorized appointment. The slot claim uses an atomic conditional update and transitions for existing bookings take the appointment lock first.

The payment SELECT policy binds patients to both the patient ID and the owning user ID. An administrator read also requires an active, unlocked, MFA-enrolled account with support, compliance, or super-admin privileges. The API separately requires a verified MFA session. Patient-context inserts require the owning user, the appointment fee snapshot, and a pending payment with a matching booked clinic appointment or unexpired online hold. Internal system transactions settle or refund existing payments. Clinicians never select from the payment table through the status endpoint. The endpoint reads the appointment projection using patient, practitioner, or organization RLS context.

The SQL requires a pending-payment appointment to have a slot, pending payment status, and a hold deadline no later than its start time. A partial unique index permits one active payment hold per slot. Payment constraints enforce valid mock and clinic references and require `paid_at` for paid and refund states. Cancellation clears the hold in the appointment update and checks the start time after acquiring the row lock. Checkout, webhook, expiry, clinic payment, and cancellation serialize on the appointment row before updating payment state. These SQL and locking checks still require live PostgreSQL verification.

The migration uses one transaction. If it fails, the DDL is rolled back. If application rollout fails after the migration commits, restore the previous application build and keep the additive schema and payment rows. Disable the payments flag to stop new online holds. Resolve outstanding `pending_payment` holds using the B3 service on the approved environment so the prior build will not leave them reserved. Record whether any new rows exist and preserve the audit trail. Confirm the Neon development target and obtain separate approval before running the SQL. The earlier B2 and B6 schema work retains its own deployment gates.

### B6 reference data and record lifecycle

The [B6 migration package](../05-quality/reports/CR-02_MIGRATION_REVIEW.md) contains two ordered additive migrations. The first commits the new identifier enum value. The second installs reference and lifecycle schema, checks, indexes and fail-closed RLS in one transaction. Legacy data must be reviewed with the separate read-only preflight. Clinical mapping activation and migration execution require separate approval.


### G1–G3 Organization Staff, Departments, Services & Clinics (`20261225105500_org_staff_departments_clinics`)

Additive migration adding `front_desk` and `practitioner` to `OrgStaffRole`, creating `departments` and `organization_services` with forced organization-scoped RLS policies, and adding nullable foreign-key/audit columns on `organization_members`, `practitioner_roles`, and `appointments`. Recovery note: if a rollback is ever required, drop the two new tables and nullable columns only after verifying zero rows depend on them; existing enum values in `OrgStaffRole` remain safe and unused.
