# HealthDastaan Database Data Dictionary (`64` Prisma Models — CR-02 Schema Draft)

- **Last Updated:** 2026-12-22
- **Schema Source:** `healthdastaanbackend/prisma/schema.prisma` (`63` models, `58` enums), `prisma/migrations/*` (`24` migrations), `prisma/sql/create_app_role.sql`
- **Migration status:** The additional CR-02 schema draft is not represented by a migration; no database has been migrated by this task. Existing RLS counts below describe the migrated baseline, not the current schema draft.

> **P3 Database Hardening Summary (`fix/p3-db-hardening`):**
> - **Fail-Closed RLS (`consents`, `audit_log`) & Forced Patient RLS (`patients`, `patient_identifiers`):** Replaced `ELSE true` / `WITH CHECK (true)` fallbacks with `app_is_admin()` (`app.is_admin`) and `app_is_system()` (`app.system_context`); enabled and forced RLS on `patients`, `patient_identifiers`, `patient_contacts`, and `medication_dose_logs`.
> - **Identifier Canonicalization & Uniqueness (`patient_identifiers`):** Backfilled canonical `https://healthdastaan.com/fhir/sid/*` URIs; added `lookup_hash`-based verified CNIC unique index (`patient_identifiers_verified_national_hash_uidx`), verified passport unique index, and per-org MRN unique index; validated and dropped legacy `patient_identifiers_id_type_value_idx`.
> - **Read/Write Consent Split (`consents`):** Added `ConsentAccessType` (`read`, `write`), `consents.access_type` (`DEFAULT 'read'`), and updated `consents_active_unique_idx` & `idx_consents_check_perf` to keep read and write grants independent.
> - **Clinical Terminology, Contacts, Allergies & Dose Logs:** Added `patient_contacts` (RLS), `code_system` across 7 clinical tables + `observations.unit_code`, `conditions.verification_status` default `'unconfirmed'`, `AllergyCategory`/`AllergyType`/`AllergyCriticality`/`AllergyVerificationStatus` on `allergy_intolerances`, and `medication_dose_logs` (`MedicationDoseStatus`, RLS).
> - **Practitioner License Uniqueness & Cleanup (`practitioners`):** Added `(registration_authority, registration_number)` unique constraint + normalized case-insensitive functional index `practitioners_normalized_authority_number_uidx`; dropped duplicate `practitioners.verified` column.

### CR-02-09..13 additive schema draft (uncommitted; no migration applied)

| Table / columns | Purpose | FHIR / privacy note |
|---|---|---|
| `practitioners.date_of_birth`, `pmdc_register_checked_by_user_id`, `pmdc_register_checked_at` | Practitioner DOB for qualification-year validation; manual PMDC register check evidence | Never inferred; approval refuses a PMDC registration without both check fields |
| `patient_identifiers.issuing_country`, `IdentifierType.foreign_national_id` | ISO alpha-2 issuing country for passport and foreign national ID | Full value encrypted at rest; only HMAC lookup hash is indexed |
| `practitioner_categories`, `qualifications`, `specializations`, the two category mapping tables, `practitioner_qualifications.qualification_year`, `practitioner_specializations` | Reviewed category capability set and compatible qualification/specialization lists | `psychiatrist`, `clinical_psychologist`, and `counselor` are seeded with `active = true`; other categories remain in `practitioner_categories` with `active = false` until enabled by a `super_admin` |
| `record_versions` (`version`, `change_status`, `reason`, `changed_by_user_id`, `correction_request_id`) | Previous values for edits, amendments and removals | No hard delete; supports history endpoint and FHIR upsert |
| `record_correction_requests` (`status`, `reason`, `review_note`, `author_user_id`, `requested_by_user_id`) | Patient requests routed to the recorded provider author | Author-only update with current treatment consent; one pending request per record |
| `profile_change_requests` (`supporting_document_id`, `supporting_credential_id`, `previous_value_encrypted`) | Locked-field change workflow with encrypted identity values and reviewer metadata | Identity `newValue` is stored only in `new_value_encrypted`; queues never return it |
| `medication_statements.recorded_by_user_id`, `allergy_intolerances.recorded_by_user_id`, `document_references.title` | Provider authorship for correction routing and correctable document title | Mapped to FHIR `author` and `attachment.title` |

The drafted `CHECK` constraints, triggers, indexes and fail-closed RLS policies are in [`CR-02_SCHEMA_DIFF_REVIEW.sql`](../05-quality/reports/CR-02_SCHEMA_DIFF_REVIEW.sql). They are review-only until an approved Neon development migration.

---

## 1. Database Roles & `BYPASSRLS` Posture

| Role | Created Where | Privileges | `BYPASSRLS`? | Runtime Usage & Gap |
|---|---|---|---|---|
| `neondb_owner` (or Postgres superuser / schema owner) | Neon / Postgres provisioning (`DATABASE_URL`) | Full DDL/DML ownership on `public` schema, trigger/extension creation | **YES (`BYPASSRLS` effective)** | **Production Fail-Closed (`S2-08`):** `PrismaService.onModuleInit()` now refuses startup in `NODE_ENV=production` if `DATABASE_URL_APP` is unset or `pg_roles` reports `rolsuper = true` or `rolbypassrls = true`. `GET /v1/health/ready` exposes live `rls` role enforcement status. |
| `healthdastaan_app` | `prisma/sql/create_app_role.sql` *(manual SQL script, NOT a Prisma migration)* | `LOGIN NOSUPERUSER INHERIT NOCREATEDB NOCREATEROLE NOREPLICATION`; `SELECT, INSERT, UPDATE, DELETE` on domain tables; **`REVOKE UPDATE, DELETE ON "audit_log"` and `"patient_merge_history"`** | **NO (`NOBYPASSRLS`)** | Active runtime role in `.env` (`DATABASE_URL_APP`). Note: `create_app_role.sql` is excluded from core `prisma/migrations/`, so fresh CI databases created solely via `prisma migrate deploy` must grant or run it separately (`20261203120000_add_pending_registrations` conditionally grants on `pending_registrations` if the role exists). |

---

## 2. Row-Level Security (RLS) Classification (53 migrated baseline tables)

All RLS policies apply only when running under a `NOBYPASSRLS` role (`healthdastaan_app`). Policies use session variables set via `set_config(..., true)` per transaction (`DbContext` / `PrismaService.withContext`).

### A. Tables WITH RLS Enabled & Forced (`33` Tables)
- **Strict Tenant/Patient Isolation (No `ELSE true` fallback) — `26` Tables** (`20261027113037` + `20261204104000` + `20261207191500`):
  - `encounters`, `observations`, `conditions`, `medication_requests`, `medication_statements`, `allergy_intolerances`, `document_references`, `appointments`, `mood_entries`, `assessments`, `ai_conversations`, `care_plans`, `recommendations`, `recommendation_feedback`, `patient_embeddings`, `immunizations`, `procedures`, `extraction_queue`, `ratings`, `reminders`, `lifestyle_log`, `medication_dose_logs`: Policies check `organization_id = app_org_id() OR patient_id = app_patient_id() OR patient_id = ANY(app_authorized_patient_ids()) OR app_identity_correction()`. `appointments` (`20261207191500`) additionally permits assigned `app_practitioner_id()`, `app_is_admin()`, and `app_is_system()`.
  - `availability_slots` (`20261207191500`): RLS enabled & `FORCE`d; permits owning `app_practitioner_id()`, `organization_id = app_org_id()`, booked/unbooked patient operations, `app_is_admin()`, and `app_is_system()`.
  - `patient_contacts`: Scoped to `patient_id = app_patient_id() OR patient_id = ANY(app_authorized_patient_ids()) OR app_is_identity_correction() OR app_is_admin() OR app_is_system()`.
  - `fhir_resources`: Same logic guarding nullable `patient_id` (`organization_id = app_org_id() OR (patient_id IS NOT NULL AND ...) OR app_identity_correction()`).
  - `goals`: Scoped via `EXISTS (SELECT 1 FROM care_plans cp WHERE cp.id = goals.care_plan_id AND ...)`.
- **Fail-Closed Consent, Audit & Core Identity RLS — `4` Tables** (`20261204100000`):
  - **`consents`**: Fail-closed (`ELSE true` removed). Permits owner (`patient_id = app_patient_id()`), grantee (`app_practitioner_id()` / `app_org_id()`), `app_is_identity_correction()`, `app_is_admin()`, or `app_is_system()`; returns 0 rows when unset.
  - **`audit_log`**: Fail-closed (`ELSE true` and `WITH CHECK (true)` removed). Read requires `app_is_admin()`, `app_is_system()`, `patient_id = app_patient_id()`, `organization_id = app_org_id()`, or `actor_user_id = app_user_id()`; insert requires `app_is_context_set() OR app_is_admin() OR app_is_system()`. Append-only trigger `audit_log_prevent_mutation` blocks all `UPDATE`/`DELETE`.
  - **`patients` & `patient_identifiers`**: RLS enabled & `FORCE`d. Permits `app_patient_id()`, creating/owning `app_org_id()`, `app_authorized_patient_ids()`, `app_is_identity_correction()`, `app_is_admin()`, or `app_is_system()`.
- **CR-02 Registration & Contact Verification — `2` Tables**:
  - `pending_contact_changes`: RLS is enabled and forced; access is scoped to the owning `app_user_id()` or admin/system contexts.
  - `registration_rate_limit_buckets`: RLS is enabled and forced; access is restricted to `app_is_system()` contexts.
- **FHIR Sync Outbox — `1` Table**:
  - `fhir_sync_outbox`: RLS is enabled and forced; select/insert permit patient, organization, system, admin, or identity-correction contexts, while update is limited to system, admin, or identity-correction contexts.

### B. Tables WITHOUT RLS (`20` Tables)
`users`, `admin_profiles`, `system_feature_flags`, `refresh_tokens`, `verification_codes`, `pending_registrations`, `mfa_challenges`, `mfa_recovery_codes`, `application_sessions`, `patient_merge_history`, `identity_review_tasks`, `organizations`, `organization_members`, `api_clients`, `practitioners`, `practitioner_credentials`, `practitioner_roles`, `idempotency_keys`, `knowledge_chunks`, `device_tokens`.

---

## 3. Master Patient Index (M3) Dependency Matrix

Every table, column, constraint, and index involved in M3 matching, duplicate review, merge, undo, record movement, and account association:

| Mechanism | Dependent Tables & Columns | Constraints & Indexes | Code & Schema Gaps |
|---|---|---|---|
| **Patient Identity Matching (`UC-M3-03`)** | `patients` (`id`, `given_name`, `family_name`, `dob`, `gender`, `user_id`); `patient_identifiers` (`id`, `patient_id`, `id_type`, `system`, `value`, `lookup_hash`, `verified_status`, `organization_id`); `users` (`phone`) | `patient_identifiers_lookup_hash_idx` (`lookup_hash`); `(id_type, value)` index; `@@unique([patientId, idType, system, value])` | `DetectDuplicates` (`identity.service.ts`) only runs on manual admin trigger (`POST /v1/identity/detect-duplicates`) — NEVER automatically at registration (`UC-01`) or FHIR import (`UC-M5-03`). Scoring uses `lookupHash` (weight `80`), normalized DOB (`25`), normalized name/phone. `patient_identifiers.lookup_hash` is NOT `UNIQUE`, permitting multiple active patients with the same CNIC unless checked in code (`registerPatient` checks active user conflict, `addIdentifier` does NOT). |
| **Duplicate Review Queue (`UC-M3-04`, `UC-M3-05`)** | `identity_review_tasks` (`id`, `patient_id`, `candidate_patient_id`, `organization_id`, `match_score`, `match_reason`, `status`, `resolved_by_user_id`, `resolved_at`) | Indexes on `patient_id`, `candidate_patient_id`, `organization_id`, `resolved_by_user_id` | No `UNIQUE (patient_id, candidate_patient_id) WHERE status = 'open'` DB constraint (deduplication is app-level only, vulnerable under concurrency `U07`). Missing `resolution_reason` / notes column (`ResolveReviewTaskDto.reason` is only written to `audit_log` or ignored!). |
| **Merge Execution (`UC-M3-06`)** | `patients` (`family_name` abused as `[MERGED_INTO_<targetId>]`), `patient_identifiers` (reassigned or deleted if duplicate), `patient_merge_history` (`patient_id`, `other_patient_id`, `action`, `done_by_user_id`, `reason`, `snapshot` JSONB), plus reassigned clinical tables via `app.identity_correction = 'true'` | `patient_merge_history_prevent_mutation` trigger (`BEFORE UPDATE OR DELETE`); `REVOKE UPDATE, DELETE ON patient_merge_history FROM healthdastaan_app`; FK `onDelete: Restrict` | **Critical Gaps:** (1) No `merged_into_patient_id` or `is_active` column on `patients` (appending `[MERGED_INTO_...]` to `family_name` corrupts FHIR `Patient.name.family` & search); (2) **`IdentityRepository.reassignClinicalRecords` reassigns 12 tables (`encounters`, `observations`, `conditions`, `medicationRequests`, `medicationStatements`, `allergyIntolerances`, `documentReferences`, `appointments`, `carePlans`, `immunizations`, `procedures`, `consents`, `moodEntries`, `assessments`, `aiConversations`, `recommendations`, `reminders`, `lifestyleLogs` — verify exact list: it MISSES 5 tables: `fhir_resources`, `recommendation_feedback`, `patient_embeddings`, `extraction_queue`, `ratings`!)**; (3) No guard merging two active portal accounts (`source.userId !== null && target.userId !== null`, violating `BR-M3-06`); (4) `consents` reassigned naively without checking `(patientId, granteeType, granteeId, dataType, purpose)` unique conflict (`consents_active_unique_idx` -> P2002 error on merge if both patients consented the same doctor!). |
| **Merge Reversal / Undo (`UC-M3-07`)** | `patient_merge_history` (`snapshot` JSONB storing moved IDs, original `family_name`, deleted `patient_identifiers`), `patients`, `patient_identifiers`, reassigned clinical tables | Same `patient_merge_history` trigger & `app.identity_correction = 'true'` RLS bypass | **Critical Bugs:** (1) `undoMerge` (`identity.repository.ts:624`) recreates deleted duplicate `PatientIdentifier`s **WITHOUT `lookupHash`**, silently breaking future CNIC matching; (2) Only supports `undo` on tables recorded in snapshot (5 missed tables never moved/restored); (3) No lock/guard if post-merge clinical updates occurred (`M3-G07`). |
| **Wrong-Record Movement (`UC-M3-08`)** | All 11 movable types in `MoveRecordDto` (`encounter`, `observation`, `condition`, `medication_request`, `medication_statement`, `allergy_intolerance`, `document_reference`, `appointment`, `care_plan`, `immunization`, `procedure`) + child records when moving `encounter` + `patient_merge_history` (`action='move'`, `record_ref`) | FKs with `patient_id` & `encounter_id` | **Gap:** When moving an `encounter`, `IdentityRepository` cascades `observations`, `conditions`, `medicationRequests`, and `documentReferences` — **missing `immunizations` and `procedures`!** Also does not update `fhir_resources.patient_id` or queue HAPI re-sync (`UC-M3-10`). |
| **Account Claim & Association (`UC-M3-01`, `M3-G03`)** | `patients.user_id` (`@unique`, nullable, `onDelete: Restrict`), `patients.created_by_organization_id` | `@unique` on `patients.user_id`, index on `created_by_organization_id` | No verified account-claim workflow exists for hospital-imported patients (`patients.userId IS NULL`) to safely link a newly registered `User` (`BR-M3-05`, `M3-G03`). |

---

## 4. Detailed Table-by-Table Data Dictionary (44 documented baseline tables)

### Table 1: `users` — RLS: **NO** | MPI Dependency: **Account Association (`user_id`, `phone`, `status`)**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Canonical internal user UUID | N/A (Auth principal; links `Patient`/`Practitioner`) | No RLS on `users`; `AdminService.createAdmin` has no `fullName` column here so admin names are lost. |
| `role` | `UserRole` (`enum`) | No | — | Primary account role (`patient`, `practitioner`, `org_staff`, `admin`) | N/A | Dual-role stored implicitly by presence of `Patient`/`Practitioner`/`OrganizationMember` profiles (`users.role` is single enum column). |
| `email` | `TEXT` (`@unique`) | Yes | `NULL` | Lowercase normalized user email | `Patient/Practitioner.telecom` (`email`) | Check constraint `chk_users_email_lowercase` & `chk_users_email_or_phone`. |
| `phone` | `TEXT` (`@unique`) | Yes | `NULL` | Phone number (E.164 or PK local `03xx`) | `Patient/Practitioner.telecom` (`phone`) | Local `03xx` vs `+923xx` inconsistency causes duplicates unless normalized identically on login/signup (`M1-G02`). Used in MPI phone matching. |
| `password_hash` | `TEXT` | No | — | Bcrypt password hash | N/A | None. |
| `status` | `UserStatus` (`enum`) | No | `'pending_verification'` | Account lifecycle (`pending_verification`, `active`, `suspended`, `locked`, `pending`, `blocked`) | `Patient/Practitioner.active` | Created in `users` BEFORE OTP verification (`BR-M1-01` violation). Unused overlap between `pending` and `pending_verification`, and `locked` vs `locked_until`. |
| `nationality_code` | `VARCHAR(2)` | Yes | `NULL` | ISO 3166-1 alpha-2 country code | `Patient.extension` (nationality) | Missing default enforcement in DB; nullable despite required at registration. |
| `blocked_reason` | `TEXT` | Yes | `NULL` | Admin suspension/block rationale | N/A | Overwritten on status toggle (prior block reasons only in `audit_log`). |
| `blocked_at` | `TIMESTAMPTZ(6)` | Yes | `NULL` | Timestamp when user was blocked/suspended | N/A | None. |
| `blocked_by` | `UUID` (FK->`users`) | Yes | `NULL` | Admin UUID who blocked user | N/A | No `suspended_until` column despite `healthdastaanadmin` UI computing 14-day expiry. |
| `locale` | `TEXT` | No | `'en'` | Preferred UI locale (`en`/`ur`) | `Patient.communication.language` | No DB constraint restricting valid locales. |
| `timezone` | `TEXT` | No | `'Asia/Karachi'` | IANA user timezone | N/A | None. |
| `email_verified_at` | `TIMESTAMPTZ(6)` | Yes | `NULL` | Time email OTP verified | N/A | Org admin registration sets `status='active'` with `emailVerifiedAt = NULL` (OTP skipped!). |
| `phone_verified_at` | `TIMESTAMPTZ(6)` | Yes | `NULL` | Time phone OTP verified | N/A | Unused when SMS OTP is only mocked to logs. |
| `failed_login_count` | `INT` | No | `0` | Consecutive failed password counter | N/A | Resets to 0 after lock or success. |
| `locked_until` | `TIMESTAMPTZ(6)` | Yes | `NULL` | Temporary brute-force lockout end | N/A | None. |
| `mfa_enabled` | `BOOLEAN` | No | `false` | Whether TOTP MFA is active (mandatory on all platform admin logins per `S2-01`) | N/A | Enforced on `/v1/admin/*` and `/v1/identity/*` via `MfaVerifiedGuard`. |
| `mfa_secret_encrypted` | `TEXT` | Yes | `NULL` | AES-256-GCM encrypted TOTP base32 secret | N/A | Populated during `POST /v1/auth/mfa/setup/verify`. |
| `mfa_last_used_step` | `INT` | Yes | `NULL` | Last accepted 30-second TOTP time step (prevents code replay within step window) | N/A | Updated atomically on `setup/verify`, `challenge`, and recovery-code regeneration. |
| `mfa_enrolled_at` | `TIMESTAMPTZ(6)` | Yes | `NULL` | Timestamp when admin TOTP MFA was first enrolled | N/A | Cleared on `POST /v1/admin/admins/:id/mfa/reset`. |
| `last_login_at` | `TIMESTAMPTZ(6)` | Yes | `NULL` | Timestamp of last login | N/A | None. |
| `created_at` | `TIMESTAMPTZ(6)` | No | `now()` | Record creation time | N/A | None. |
| `updated_at` | `TIMESTAMPTZ(6)` | No | `@updatedAt` | Last update time | N/A | None. |

### Table 2: `admin_profiles` — RLS: **NO**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Admin profile UUID | N/A | — |
| `user_id` | `UUID` (`@unique`, FK->`users`) | No | — | Linked `User` UUID (`role='admin'`) | N/A | — |
| `full_name` | `VARCHAR(100)` | Yes | `NULL` | Administrator display name; existing rows may remain unset | N/A | Required and validated for new administrator creation; old rows display `Name not set`. |
| `roles` | `AdminRole[]` (`enum[]`) | No | `'{}'` | Fine-grained admin sub-roles | N/A | Empty default array could permit roleless admin row unless app validates. |
| `is_super_admin` | `BOOLEAN` | No | `false` | Master admin bypass flag | N/A | Redundant alongside `AdminRole.super_admin` enum value (`RolesGuard` checks both). |
| `department` | `TEXT` | Yes | `NULL` | Admin operational unit | N/A | None. |
| `assigned_by` | `UUID` (FK->`users`) | Yes | `NULL` | Provisioning super admin UUID | N/A | None. |
| `assigned_at` | `TIMESTAMPTZ(6)` | No | `now()` | Assignment timestamp | N/A | None. |
| `created_at` | `TIMESTAMPTZ(6)` | No | `now()` | Creation time | N/A | — |
| `updated_at` | `TIMESTAMPTZ(6)` | No | `@updatedAt` | Update time | N/A | — |

### Table 3: `system_feature_flags` — RLS: **NO**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Feature flag UUID | N/A | — |
| `key` | `TEXT` (`@unique`) | No | — | Dot-namespaced feature key | N/A | Missing `is_mandatory_safeguard` / protected flag column (`FR-103`, `BR-M9-09`) & metadata columns (`category`, `criticality` invented in admin UI). |
| `is_enabled` | `BOOLEAN` | No | `true` | Toggle state | N/A | `PATCH` allows disabling ANY flag without safety check (`BR-M9-09`). |
| `disabled_reason` | `TEXT` | Yes | `NULL` | Reason provided when disabled | N/A | None. |
| `disabled_by` | `UUID` (FK->`users`) | Yes | `NULL` | Admin UUID who disabled flag | N/A | None. |
| `disabled_at` | `TIMESTAMPTZ(6)` | Yes | `NULL` | Timestamp flag was disabled | N/A | None. |
| `created_at` | `TIMESTAMPTZ(6)` | No | `now()` | Creation time | N/A | — |
| `updated_at` | `TIMESTAMPTZ(6)` | No | `@updatedAt` | Update time | N/A | — |

### Table 4: `refresh_tokens` — RLS: **NO**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Refresh token row UUID | N/A | — |
| `user_id` | `UUID` (FK->`users`) | No | — | Owner user UUID | N/A | Indexed (`refresh_tokens_active_user_idx` WHERE `revoked_at IS NULL`). |
| `token_hash` | `TEXT` (`@unique`) | No | — | SHA-256 hash of opaque token | N/A | None. |
| `family_id` | `UUID` | No | — | Token rotation lineage UUID | N/A | Enables replay detection revoking whole family. |
| `user_agent` | `TEXT` | Yes | `NULL` | Client User-Agent header | N/A | None. |
| `ip_address` | `TEXT` | Yes | `NULL` | Request IP address | N/A | None. |
| `expires_at` | `TIMESTAMPTZ(6)` | No | — | Expiration timestamp | N/A | None. |
| `revoked_at` | `TIMESTAMPTZ(6)` | Yes | `NULL` | Revocation timestamp | N/A | Revoking refresh token does not revoke active short-lived access JWTs (`M9-G08`). |
| `replaced_by_id` | `UUID` (FK self) | Yes | `NULL` | Next token in rotation chain | N/A | None. |
| `mfa_verified` | `BOOLEAN` | No | `false` | Preserves MFA state across admin refresh rotation (`S2-01`) | N/A | Checked by `JwtStrategy` and `MfaVerifiedGuard`. |
| `created_at` | `TIMESTAMPTZ(6)` | No | `now()` | Creation time | N/A | — |
| `updated_at` | `TIMESTAMPTZ(6)` | No | `@updatedAt` | Update time | N/A | — |


B2 adds four nullable columns to the existing session table. The application scopes protected session queries to the authenticated owner within a transaction.

| Column | Type | Meaning |
|---|---|---|
| `session_created_at` | `TIMESTAMPTZ(6)` | Original creation across refresh-token rotation. |
| `last_activity_at` | `TIMESTAMPTZ(6)` | Latest qualifying authenticated request, carried forward unchanged during refresh. |
| `session_portal` | `TEXT` | `admin`, `doctor`, `org` or `mobile`. Legacy patient-role sessions may be null. |
| `session_expiry_code` | `TEXT` | Terminal `SESSION_IDLE_TIMEOUT` or `SESSION_EXPIRED` on the revoked session row. |

### Table 5: `verification_codes` — RLS: **NO**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | OTP challenge UUID | N/A | Table requires a **non-null `user_id` FK** (`verification_codes_user_id_fkey`), forcing pre-OTP permanent `User` creation (`BR-M1-01` violation!). Must support temporary pre-registration challenge storage instead. |
| `user_id` | `UUID` (FK->`users`) | No | — | Associated user UUID | N/A | Forces permanent user row before OTP (`UC-01`, `FR-001`). |
| `channel` | `VerificationChannel` (`enum`) | No | — | `email` or `phone` | N/A | `phone` channel not wired to real SMS provider. |
| `purpose` | `VerificationPurpose` (`enum`) | No | — | `verify_account` or `reset_password` | N/A | Missing `mfa_challenge` / `role_addition` / `resend` tracking metadata. |
| `code_hash` | `TEXT` | No | — | Bcrypt-hashed 6-digit OTP | N/A | Partial index `verification_codes_unconsumed_idx` WHERE `consumed_at IS NULL`. |
| `attempts` | `INT` | No | `0` | Wrong OTP entry counter | N/A | Enforced max 5 in service (`OTP_MAX_ATTEMPTS`). |
| `expires_at` | `TIMESTAMPTZ(6)` | No | — | Expiry timestamp | N/A | No scheduled cleanup of expired/abandoned codes (`M1-G01`). |
| `consumed_at` | `TIMESTAMPTZ(6)` | Yes | `NULL` | Consumption timestamp | N/A | Old OTP invalidation only occurs cleanly if consumed on resend (`missing resend-otp`). |
| `created_at` | `TIMESTAMPTZ(6)` | No | `now()` | Creation time | N/A | — |
| `updated_at` | `TIMESTAMPTZ(6)` | No | `@updatedAt` | Update time | N/A | — |

### Table 5B: `pending_registrations` — RLS: **NO** *(Added in P2 migration `20261203120000_add_pending_registrations`)*
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `gen_random_uuid()` | Temporary registration challenge UUID | N/A (Pre-OTP staging) | Cleaned up on expiry or registration completion. |
| `registration_type` | `PendingRegistrationType` (`enum`) | No | — | `patient`, `practitioner`, or `organization` (`S2-06`) | N/A | Staged challenge prevents unverified rows in `users`/`patients`/`practitioners`/`organizations`. |
| `email` / `phone` | `TEXT` | Yes | `NULL` | Normalized contact channel | N/A | Indexed for resend & stale cleanup. |
| `cnic_lookup_hash` / `registration_number` | `TEXT` | Yes | `NULL` | Pre-verified identity/PMDC lookup keys | N/A | Indexed for duplicate/stale challenge cleanup. |
| `channel` / `code_hash` | `VerificationChannel` / `TEXT` | No | — | Legacy single-channel fields retained for compatibility | N/A | New registrations use independent `phone_*` and `email_*` challenge columns. |
| `phone_code_hash` / `email_code_hash` | `TEXT` | Yes | `NULL` | SHA-256 hashes for independent phone/email OTP challenges | N/A | Each channel tracks attempts, resend count, sent time, expiry and verified time independently; codes are not stored in plaintext. |
| `phone_attempts` / `email_attempts`; `phone_resend_count` / `email_resend_count` | `INT` | No | `0` | Per-channel failed attempts and resend counters | N/A | Enforces channel-specific attempt and cooldown policy. |
| `phone_last_sent_at` / `email_last_sent_at`; `phone_expires_at` / `email_expires_at`; `phone_verified_at` / `email_verified_at` | `TIMESTAMPTZ(6)` | Yes | `NULL` | Independent dispatch, expiry and verification timestamps | N/A | Permanent records are finalized only after both channels verify. |
| `last_sent_at` / `expires_at` / `consumed_at` | `TIMESTAMPTZ(6)` | No / No / Yes | `now()` / — / `NULL` | Legacy challenge timestamps plus registration lifecycle | N/A | A staged registration expires without reserving contact or identity values. |
| `payload_json` | `JSONB` | No | — | Registration metadata (bcrypt `passwordHash` + AES-256-GCM encrypted CNIC) | N/A | Zero plaintext passwords or CNICs persisted. |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | N/A | — |

### Table 5F: `pending_contact_changes` — RLS: **YES**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `gen_random_uuid()` | Pending contact change UUID | N/A | — |
| `user_id` | `UUID` (FK->`users`) | No | — | Contact owner | N/A | RLS limits user access to own row; admin/system context permitted. |
| `channel` / `new_value` | `VerificationChannel` / `TEXT` | No | — | Contact channel and proposed normalized value | N/A | Not applied to `users` until successful OTP confirmation. |
| `code_hash` / `attempts` | `TEXT` / `INT` | No | — / `0` | OTP hash and failed-attempt count | N/A | OTP value is never stored in plaintext. |
| `last_sent_at` / `expires_at` / `consumed_at` | `TIMESTAMPTZ(6)` | No / No / Yes | `now()` / — / `NULL` | Delivery, expiry and single-use lifecycle | N/A | Successful changes notify the old contact value. |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | N/A | — |

### Table 5G: `registration_rate_limit_buckets` — RLS: **YES (system context only)**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `scope` / `key_hash` | `TEXT` | No | — | Limit dimension (IP or identifier) and HMACed key | N/A | Raw IPs and identifiers are not persisted in the bucket. |
| `window_from` | `TIMESTAMPTZ(6)` | No | — | Fixed-window start | N/A | Composite primary key with scope and hash. |
| `attempts` | `INT` | No | `1` | Attempts in the window | N/A | Registration check limits and repeated-hit audit events are enforced server-side. |
| `created_at` | `TIMESTAMPTZ(6)` | No | `now()` | Bucket creation time | N/A | Expired buckets may be cleaned without affecting active limits. |

### Table 5C: `mfa_challenges` — RLS: **NO** *(Added in S2-2 migration `20261206120000_s2_2_mfa_and_application_sessions`)*
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Single-use admin MFA challenge ID (`jti` in `mfaToken`) | N/A | — |
| `user_id` | `UUID` (FK->`users`, cascade delete) | No | — | Target platform admin user ID | N/A | Indexed (`[user_id]`). |
| `purpose` | `TEXT` | No | — | `enroll` or `challenge` | N/A | Binds token to enrollment or sign-in challenge flow. |
| `pending_secret_encrypted` | `TEXT` | Yes | `NULL` | AES-256-GCM encrypted candidate TOTP secret during enrollment | N/A | Promoted to `users.mfa_secret_encrypted` only after valid TOTP proof. |
| `attempts` | `INT` | No | `0` | Failed verification attempts against challenge | N/A | Invalidates challenge after 5 failed attempts. |
| `expires_at` / `consumed_at` | `TIMESTAMPTZ(6)` | No / Yes | — / `NULL` | 5-minute TTL and atomic single-use claim timestamp | N/A | Indexed (`[expires_at]`). |
| `ip_address` / `created_at` | `TEXT` / `TIMESTAMPTZ(6)` | Yes / No | `NULL` / `now()` | Request IP and creation time | N/A | — |

### Table 5D: `mfa_recovery_codes` — RLS: **NO** *(Added in S2-2 migration `20261206120000_s2_2_mfa_and_application_sessions`)*
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Recovery code record UUID | N/A | — |
| `user_id` | `UUID` (FK->`users`, cascade delete) | No | — | Owner admin user ID | N/A | Indexed (`[user_id]`). |
| `code_hash` | `TEXT` | No | — | SHA-256 hash of normalized single-use recovery code | N/A | Cleartext codes never stored. |
| `used_at` / `created_at` | `TIMESTAMPTZ(6)` | Yes / No | `NULL` / `now()` | Single-use consumption timestamp and creation time | N/A | Consumed atomically (`WHERE used_at IS NULL`). |

### Table 5E: `application_sessions` — RLS: **NO** *(Added in S2-2 migration `20261206120000_s2_2_mfa_and_application_sessions`)*
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Revocable limited practitioner application session ID (`jti`) | N/A | — |
| `user_id` | `UUID` (FK->`users`, cascade delete) | No | — | Applicant user UUID | N/A | Indexed (`[user_id]`). |
| `scope` | `TEXT` | No | `'practitioner_application'` | Limited OAuth-style application scope | N/A | Rejected outside `@AllowApplicationSession()` endpoints. |
| `expires_at` / `revoked_at` / `created_at` | `TIMESTAMPTZ(6)` | No / Yes / No | — / `NULL` / `now()` | 10-minute TTL and explicit revocation timestamp | N/A | Revoked on logout, rejection, or revocation. |

### Table 6: `patients` — RLS: **NO** | MPI Dependency: **Core Canonical Record (`id`, `user_id`, `given_name`, `family_name`, `dob`, `gender`, `created_by_organization_id`)**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Canonical Master Patient Index UUID | `Patient.id`, `Patient.identifier[official]` | **MPI Core:** Should have `is_active` / `merged_into_patient_id` FK instead of mutating `family_name` with `[MERGED_INTO_...]`! No RLS on `patients`. |
| `user_id` | `UUID` (`@unique`, FK->`users`) | Yes | `NULL` | Linked portal user (NULL if hospital-imported) | N/A | **MPI Account Claim:** No workflow claims `user_id IS NULL` rows; merge doesn't enforce `BR-M3-06` when both have `user_id`. |
| `given_name` | `TEXT` | No | — | Patient given/first name | `Patient.name.given` | Used in fuzzy MPI scoring (`identity.service.ts`). |
| `family_name` | `TEXT` | No | — | Patient family/last name | `Patient.name.family` | **Corrupted on Merge:** `IdentityRepository` writes `[MERGED_INTO_<uuid>]` into `family_name`, polluting FHIR `Patient.name.family`. |
| `dob` | `DATE` | Yes | `NULL` | Date of birth | `Patient.birthDate` | Used in MPI matching (+25 score). Nullable -> missing DOB weakens matching. |
| `gender` | `Gender` (`enum`) | No | `'unknown'` | Administrative gender (`male\|female\|other\|unknown`) | `Patient.gender` | Matches FHIR R4 ValueSet. |
| `blood_type` | `TEXT` | Yes | `NULL` | ABO/Rh blood group (`A+`, etc.) | Custom `Observation` or `Patient.extension` | Not mapped to FHIR R4 in `PatientMapper`; mobile invents `'O+'` when null! |
| `created_by_organization_id` | `UUID` (FK->`organizations`) | Yes | `NULL` | Creating clinic/system org | Provenance | NULL for self-registered mobile patients; set on org imports. |
| `created_at` | `TIMESTAMPTZ(6)` | No | `now()` | Creation time | `Patient.meta.lastUpdated` (proxy) | — |
| `updated_at` | `TIMESTAMPTZ(6)` | No | `@updatedAt` | Update time | `Patient.meta.lastUpdated` | — |

### Table 7: `patient_identifiers` — RLS: **NO** | MPI Dependency: **Exact Match Registry (`id_type`, `system`, `value`, `lookup_hash`, `verified_status`)**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Identifier row UUID | N/A | — |
| `patient_id` | `UUID` (FK->`patients`) | No | — | Owning canonical patient UUID | Reference -> `Patient` | Reassigned/deduplicated during MPI merge. |
| `organization_id` | `UUID` (FK->`organizations`) | Yes | `NULL` | Issuing org (for `hospital_mrn`) | `Patient.identifier.assigner` | Trusted from client DTO in `POST /v1/phr/me/identifiers`! |
| `id_type` | `IdentifierType` (`enum`) | No | — | `cnic_hash\|cnic\|passport\|phone\|hospital_mrn\|fhir_id\|other` | `Patient.identifier.type` | Dual `cnic` & `cnic_hash` legacy values complicate queries. |
| `system` | `TEXT` | No | — | Naming system URI | `Patient.identifier.system` | Standardized URI (`https://nadra.gov.pk/cnic`) not enforced by constraint. |
| `value` | `TEXT` | No | — | Encrypted CNIC (`v1:...`) or plain external ID | `Patient.identifier.value` | **Conflict:** Migration 2 SQL comment says HMAC-only; Migration 9 stores **reversible AES-256-GCM** vs `UNIFIED_SRS_v6.md` **NFR-28 / `BR-M3-02`** ("keyed hashing rather than plaintext"). `PatientMapper` mistakenly reads non-existent `id.valueHmac` for `hospital_mrn`, emitting `undefined`! |
| `lookup_hash` | `TEXT` | Yes | `NULL` | HMAC-SHA256 fingerprint for O(1) lookup | **Internal only (NEVER export to FHIR!)** | **Bugs:** (1) `undoMerge` recreates deleted duplicate rows **without `lookup_hash`**; (2) Not unique per verified national ID in DB; (3) No RLS on table. |
| `verified_status` | `VerifiedStatus` (`enum`) | No | `'unverified'` | `verified` vs `unverified` | Custom extension | `registerPatient` inserts `'unverified'` before OTP and never sets `'verified'` after OTP! `BR-M3-03` unfulfilled. |
| `verified_at` | `TIMESTAMPTZ(6)` | Yes | `NULL` | Verification timestamp | N/A | Never populated in `verifyOtp`. |
| `created_at` | `TIMESTAMPTZ(6)` | No | `now()` | Creation time | N/A | — |
| `updated_at` | `TIMESTAMPTZ(6)` | No | `@updatedAt` | Update time | N/A | Unique index `[patient_id, id_type, system, value]`; indexes `[id_type, value]`, `[lookup_hash]`, `[patient_id]`, `[organization_id]`. |

### Table 8: `patient_merge_history` — RLS: **NO** (Append-Only Trigger + REVOKE) | MPI Dependency: **Merge/Undo/Move Audit Ledger (`snapshot`, `record_ref`)**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | History entry UUID | `Provenance` (conceptual) | Trigger `patient_merge_history_prevent_mutation` + `REVOKE UPDATE, DELETE` (`create_app_role.sql`). |
| `patient_id` | `UUID` (FK->`patients`) | No | — | Target/primary patient UUID | `Provenance.target` | Indexed. |
| `other_patient_id` | `UUID` (FK->`patients`) | Yes | `NULL` | Source/secondary patient UUID | N/A | Indexed. |
| `action` | `MergeAction` (`enum`) | No | — | `merge`, `undo`, `move` | `Provenance.activity` | None. |
| `record_ref` | `TEXT` | Yes | `NULL` | `<resourceType>:<recordId>` for `move` | `Provenance.entity.what` | None. |
| `done_by_user_id` | `UUID` (FK->`users`) | No | — | Admin user UUID | `Provenance.agent.who` | None. |
| `reason` | `TEXT` | No | — | Audit reason text | `Provenance.reason` | None. |
| `snapshot` | `JSONB` | Yes | `NULL` | Moved IDs, original `family_name`, deleted identifiers for rollback | N/A | Snapshot schema omits the 5 tables excluded from `reassignClinicalRecords` (`fhir_resources`, `ratings`, etc.). |
| `done_at` | `TIMESTAMPTZ(6)` | No | `now()` | Action timestamp | `Provenance.recorded` | None. |
| `created_at` | `TIMESTAMPTZ(6)` | No | `now()` | Row insert time | N/A | Append-only (no `updated_at`). |

### Table 9: `identity_review_tasks` — RLS: **NO** | MPI Dependency: **Duplicate Candidate Queue**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Review task UUID | N/A | — |
| `patient_id` | `UUID` (FK->`patients`) | No | — | First candidate patient (lexicographically min) | Reference -> `Patient` | Missing DB unique partial index `(patient_id, candidate_patient_id) WHERE status = 'open'`. |
| `candidate_patient_id` | `UUID` (FK->`patients`) | No | — | Second candidate patient | Reference -> `Patient` | Same as above. |
| `organization_id` | `UUID` (FK->`organizations`) | Yes | `NULL` | Context organization UUID | N/A | Often null when matching cross-org patients. |
| `match_score` | `DECIMAL(5,2)` | Yes | `NULL` | Additive match score (0–100+) | N/A | Matching thresholds unapproved (`M3-G01`). |
| `match_reason` | `TEXT` | No | — | Human-readable breakdown of matched signals | N/A | None. |
| `status` | `IdentityReviewStatus` (`enum`) | No | `'open'` | `open\|confirmed_same\|confirmed_different\|dismissed` | N/A | Missing `resolution_reason` column (`ResolveReviewTaskDto.reason` not saved on row!). |
| `resolved_by_user_id` | `UUID` (FK->`users`) | Yes | `NULL` | Reviewer user UUID | N/A | None. |
| `resolved_at` | `TIMESTAMPTZ(6)` | Yes | `NULL` | Resolution timestamp | N/A | None. |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | N/A | Indexes on `patient_id`, `candidate_patient_id`, `organization_id`, `resolved_by_user_id`. |

### Table 10: `organizations` — RLS: **NO**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Tenant organization UUID | `Organization.id` | Reserved `SYSTEM_ORGANIZATION_ID` (`00000000-0000-0000-0000-000000000001`) seeded (`is_system=true`). |
| `name` | `TEXT` | No | — | Organization legal/display name | `Organization.name` | Individual practitioner orgs have no uniqueness rule (`M8-G02`). |
| `type_code` | `TEXT` | No | — | Facility category (`hospital`, `clinic`, `laboratory`, `individual_practice`, `other`) | `Organization.type` | Free `TEXT` instead of enum/check constraint. |
| `parent_organization_id` | `UUID` (FK self) | Yes | `NULL` | Parent network organization UUID | `Organization.partOf` | None. |
| `status` | `OrganizationStatus` (`enum`) | No | `'pending'` | `pending\|verified\|suspended\|rejected` | `Organization.active` | **Defect (`UC-03`, `UC-04`):** `AuthService.registerPractitioner` creates independent org with `status: 'verified'` BEFORE admin approval! |
| `is_system` | `BOOLEAN` | No | `false` | Marks personal-PHR sentinel org | N/A | None. |
| `is_individual` | `BOOLEAN` | No | `false` | Solo practitioner org flag | N/A | Not activated conditionally by `UC-04` because already inserted `'verified'`. |
| `registration_number` | `TEXT` | Yes | `NULL` | Healthcare commission license number | `Organization.identifier.value` | Nullable & not unique-indexed (`M8-G01`). |
| `contact_email` / `contact_phone` | `TEXT` | Yes | `NULL` | Official contacts | `Organization.telecom` | None. |
| `city` / `address` | `TEXT` | Yes | `NULL` | Physical address fields | `Organization.address` | Added in migration 7 (`address`). |
| `country` | `TEXT` | No | `'PK'` | Country ISO code | `Organization.address.country` | None. |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | `Organization.meta.lastUpdated` | Index on `parent_organization_id`. |

### Table 11: `organization_members` — RLS: **NO**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Membership UUID | `PractitionerRole.id` (partial) | Unique `[user_id, organization_id]`. |
| `user_id` | `UUID` (FK->`users`) | No | — | Member user UUID | N/A | None. |
| `organization_id` | `UUID` (FK->`organizations`) | No | — | Facility org UUID | `PractitionerRole.organization` | None. |
| `staff_role` | `OrgStaffRole` (`enum`) | No | — | `owner`, `admin`, `staff` | N/A | Missing clinical vs clerical distinction (`BR-M8-03`, `M8-G04`: any `staff` vs clinical recorder). |
| `status` | `MemberStatus` (`enum`) | No | `'invited'` | `invited`, `active`, `suspended` | N/A | No API endpoints exist to invite, accept, promote, or remove staff (`UC-M8-05..07`). |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | N/A | — |

### Table 12: `api_clients` — RLS: **NO**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | OAuth2 client UUID | `Device` / client audit ref | Used as `sub` in `client-credentials` JWT, which **breaks `JwtStrategy.validate`** (expects `User.id`)! |
| `organization_id` | `UUID` (FK->`organizations`) | No | — | Owning organization UUID | N/A | None. |
| `name` | `TEXT` | No | — | Integration label | N/A | None. |
| `client_id` | `TEXT` (`@unique`) | No | — | Public OAuth2 client identifier | N/A | None. |
| `secret_hash` | `TEXT` | No | — | Bcrypt hash of client secret | N/A | Never returned after creation (`BR-M8-07`). |
| `scopes` | `TEXT[]` | No | — | OAuth2 scope list | N/A | Unvalidated free strings; never enforced by any endpoint (`POST /v1/fhir` missing). |
| `status` | `ApiClientStatus` (`enum`) | No | `'active'` | `active` vs `revoked` | N/A | **Defect (`BR-M9-07`, `E2E-35`):** Missing `revoked_by_suspension` vs independent admin/org revocation flag, AND `revoked_at` doesn't invalidate live access tokens. |
| `last_used_at` / `revoked_at` | `TIMESTAMPTZ(6)` | Yes | `NULL` | Usage & revocation timestamps | N/A | `last_used_at` updated on token issuance only (not API calls). |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | N/A | — |

### Table 13: `practitioners` — RLS: **NO**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Practitioner UUID | `Practitioner.id` | Used polymorphically as `consents.grantee_id`. |
| `user_id` | `UUID` (`@unique`, FK->`users`) | No | — | Linked user UUID | N/A | Created before OTP verification (`BR-M1-01`). |
| `given_name` / `family_name` | `TEXT` | No | — | Legal practitioner name | `Practitioner.name` | Not locked against unauthorized edits (`GET/PATCH /v1/practitioners/me` missing). |
| `gender` | `Gender` (`enum`) | No | `'unknown'` | Administrative gender | `Practitioner.gender` | Mobile signup form hardcodes `'male'`! |
| `registration_number` | `TEXT` | No | — | PMDC / licensing number | `Practitioner.identifier.value` | **Critical:** Only `@@index` (NOT `UNIQUE` with `registration_authority` & `registration_country`) and `registerPractitioner` never checks duplicates (`UC-03` Must reject!). |
| `registration_authority` | `TEXT` | Yes | `NULL` | Council (`PMDC`, etc.) | `Practitioner.qualification.issuer` | None. |
| `category` | `PractitionerCategory` (`enum`) | No | — | 14 specialty categories | `Practitioner.qualification.code` | None. |
| `qualification` | `TEXT` | Yes | `NULL` | Degree summary (`MBBS, FCPS`) | `Practitioner.qualification.code.text` | Not exposed in `UserProfileSummaryDto.practitioner`. |
| `bio` | `TEXT` | Yes | `NULL` | Clinical biography | `Practitioner.extension` | No update endpoint exists (`UC-03` step 5). |
| `registration_country` | `VARCHAR(2)` | Yes | `'PK'` | Licensing country code | `Practitioner.qualification.extension` | None. |
| `verified` | `BOOLEAN` | No | `false` | Legacy duplicate boolean column | `Practitioner.active` | **Deprecated (P2):** Removed from all TypeScript runtime checks (`verificationStatus === 'approved'` is single source of truth; P3 drops column). |
| `verification_status` | `ApprovalStatus` (`enum`) | No | `'pending'` | `pending\|approved\|rejected` | N/A | Atomically guarded (`WHERE verification_status = 'pending'` / `'approved'`). |
| `rejection_reason` | `TEXT` | Yes | `NULL` | Applicant-visible rejection or revocation reason (`S2-05` / `S2-04`) | N/A | Returned in `GET /v1/practitioners/me/application` and `403 PRACTITIONER_REJECTED`. |
| `resubmitted_at` | `TIMESTAMPTZ(6)` | Yes | `NULL` | Timestamp of last application resubmission (`S2-05`) | N/A | Updated by `POST /v1/practitioners/me/application/resubmit`. |
| `verified_by_user_id` / `verified_at` | `UUID` / `TIMESTAMPTZ(6)` | Yes | `NULL` | Approving/rejecting admin & timestamp | N/A | Set atomically inside approval/rejection transaction. |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | N/A | — |

### Table 14: `practitioner_credentials` — RLS: **NO**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Credential document UUID | N/A | Uploaded via `POST /v1/practitioners/me/credentials` and deleted while pending via `DELETE .../credentials/:id`. |
| `practitioner_id` | `UUID` (FK->`practitioners`) | No | — | Applicant practitioner UUID | N/A | Indexed. |
| `doc_type` | `TEXT` | No | — | Document kind (`pmdc_license`, `degree`, `cnic_front`, etc.) | N/A | Validated against allowlist. |
| `file_key` | `TEXT` | No | — | Cloudflare R2 / S3 private object key | N/A | Never exposed publicly; streamed only via admin backend proxy. |
| `file_name` / `content_type` / `size_bytes` | `TEXT` / `TEXT` / `INT` | No | — | Upload metadata | N/A | Validated via `FileUploadValidator` (<= 5MB, magic bytes). |
| `status` | `ApprovalStatus` (`enum`) | No | `'pending'` | Document review outcome (`pending\|approved\|rejected`) | N/A | Updated alongside application approve/reject; only `pending` rows can be deleted. |
| `reviewed_by_user_id` / `reviewed_at` / `reject_reason` | `UUID` / `TIMESTAMPTZ` / `TEXT` | Yes | `NULL` | Admin review outcome fields | N/A | Populated by `AdminRepository.updatePractitionerVerification`. |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | N/A | — |

### Table 15: `practitioner_roles` — RLS: **NO**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Practitioner-in-Org role UUID | `PractitionerRole.id` | Unique `[practitioner_id, organization_id, specialty_code]`. |
| `practitioner_id` | `UUID` (FK->`practitioners`) | No | — | Practitioner UUID | `PractitionerRole.practitioner` | None. |
| `organization_id` | `UUID` (FK->`organizations`) | No | — | Facility or solo org UUID | `PractitionerRole.organization` | **Created prematurely on signup with `is_active = true`** inside a `verified` solo org (`UC-03`). |
| `specialty_code` | `TEXT` | No | — | Role specialty code | `PractitionerRole.specialty` | None. |
| `languages` | `TEXT[]` | No | — | Spoken languages (`en`, `ur`) | `Practitioner.communication` | No `/v1/practitioners/me` endpoint to edit. |
| `service_mode` | `ServiceMode` (`enum`) | No | `'both'` | `online\|in_person\|both` | `PractitionerRole.extension` | Same — no edit/directory endpoint. |
| `fee_amount` / `fee_night_amount` / `fee_currency` | `DECIMAL(10,2)` / `DECIMAL(10,2)` / `TEXT` | Yes / Yes / No | `NULL` / `NULL` / `'PKR'` | Day (`06:00–21:59`) & night (`22:00–05:59` PKT) consultation fees | Non-FHIR | Editable via `PATCH /v1/practitioners/me`. |
| `is_active` | `BOOLEAN` | No | `true` | Active role flag | `PractitionerRole.active` | True even before admin verification! |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | N/A | — |

### Table 16: `encounters` — RLS: **YES** (Strict) | MPI Dependency: **Reassigned on Merge (`reassignClinicalRecords`) & Movable (`MoveRecordDto` + cascades child records)**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Encounter UUID | `Encounter.id` | `PhrController` allows `patient` role to create & update (`UC-05` violation!). |
| `organization_id` | `UUID` (FK->`organizations`) | No | — | Facility org UUID | `Encounter.serviceProvider` | `CreateEncounterDto` trusts client-supplied `organizationId`! |
| `patient_id` | `UUID` (FK->`patients`) | No | — | Canonical patient UUID | `Encounter.subject` | Encounter move (`identity.repository.ts`) **omits `immunizations` & `procedures` cascades**! |
| `fhir_id` / `source_system` | `TEXT` | Yes | `NULL` | External FHIR ID & system | `Encounter.identifier` | Partial unique `(organization_id, fhir_id) WHERE fhir_id IS NOT NULL`. |
| `appointment_id` | `UUID` (FK->`appointments`) | Yes | `NULL` | Linked appointment UUID | `Encounter.appointment` | Check M7 unbuilt. |
| `practitioner_role_id` | `UUID` (FK->`practitioner_roles`) | Yes | `NULL` | Attending clinician role | `Encounter.participant.individual` | Trusted from client body in `PhrService`. |
| `status` | `EncounterStatus` (`enum`) | No | — | `planned\|in_progress\|finished\|cancelled\|entered_in_error` | `Encounter.status` | None. |
| `encounter_class` | `EncounterClass` (`enum`) | No | `'ambulatory'` | `ambulatory\|virtual\|emergency\|inpatient` | `Encounter.class` | None. |
| `reason` | `TEXT` | Yes | `NULL` | Visit reason text | `Encounter.reasonCode.text` | None. |
| `period_start` / `period_end` | `TIMESTAMPTZ(6)` | No / Yes | — / `NULL` | Encounter interval | `Encounter.period.start` / `.end` | Check constraint `chk_encounters_period_order` (`period_end IS NULL OR period_end >= period_start`). |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | `Encounter.meta.lastUpdated` | Index `(patient_id, period_start DESC)`. |

### Table 17: `observations` — RLS: **YES** (Strict) | MPI Dependency: **Reassigned on Merge & Movable**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Observation UUID | `Observation.id` | — |
| `organization_id` | `UUID` (FK->`organizations`) | No | — | Originating org (System UUID if self-reported) | `Observation.performer` | **Critical (`Zero Trust #1`):** `PhrService.createObservation` trusts `dto.organizationId` from body! |
| `patient_id` | `UUID` (FK->`patients`) | No | — | Canonical patient UUID | `Observation.subject` | `PhrService.listObservations` checks `ConsentDataType.vitals` even for `category='laboratory'`! |
| `fhir_id` / `source_system` | `TEXT` | Yes | `NULL` | External ID & source tag | `Observation.identifier` | Partial unique `(organization_id, fhir_id)`. Patient writes don't distinguish self-reported status clearly (`status` defaults `'final'`). |
| `encounter_id` | `UUID` (FK->`encounters`) | Yes | `NULL` | Linked encounter UUID | `Observation.encounter` | None. |
| `status` | `ObservationStatus` (`enum`) | No | `'final'` | `registered\|preliminary\|final\|amended\|cancelled\|entered_in_error` | `Observation.status` | `UC-05` step 2 requires patient self-reported data clearly marked self-reported / unconfirmed vs clinic-confirmed. |
| `category` | `TEXT` | No | — | `vital-signs`, `laboratory`, etc. | `Observation.category` | Free text, not allowlisted (`M4-G01`). |
| `code` / `code_display` | `TEXT` | No / Yes | — / `NULL` | LOINC/observation code & label | `Observation.code` | No code/unit/range bounds validation (`UC-05` "Must reject: invalid units or codes"). |
| `value_numeric` / `value_string` / `components` | `DECIMAL(14,4)` / `TEXT` / `JSONB` | Yes | `NULL` | Quant/qual/panel values (e.g. BP sys/dia) | `Observation.valueQuantity` / `.valueString` / `.component` | Check constraint `chk_observations_has_value`. Height/BMI calculation (`FR-007`) & glucose fasting context (`M4-G02`) not stored cleanly. |
| `unit` | `TEXT` | Yes | `NULL` | UCUM unit (`mmHg`, `mg/dL`, `kg`) | `Observation.valueQuantity.unit` | Unvalidated string. |
| `reference_low` / `reference_high` | `DECIMAL(14,4)` | Yes | `NULL` | Lab reference bounds | `Observation.referenceRange.low/.high` | None. |
| `effective_time` | `TIMESTAMPTZ(6)` | No | — | Measurement timestamp | `Observation.effectiveDateTime` | Indexes `[patient_id, effective_time DESC]`, `[patient_id, code, effective_time DESC]`. |
| `recorded_by_user_id` | `UUID` (FK->`users`) | Yes | `NULL` | Authoring user UUID | `Observation.performer` | Needed to show recorder on timeline (`UC-05` step 2, `UC-09`). |
| `is_active` | `BOOLEAN` | No | `true` | Soft-delete flag | Non-FHIR (`entered_in_error` mapping) | Patient `PATCH` can alter clinic-authored rows (`BR-M4-04` defect!). |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | `Observation.meta.lastUpdated` | — |

### Table 18: `conditions` — RLS: **YES** (Strict) | MPI Dependency: **Reassigned on Merge & Movable**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Condition UUID | `Condition.id` | — |
| `organization_id` | `UUID` (FK->`organizations`) | No | — | Authoring organization UUID | Non-standard extension / provenance | Trusted from client `dto.organizationId`! |
| `patient_id` | `UUID` (FK->`patients`) | No | — | Canonical patient UUID | `Condition.subject` | None. |
| `fhir_id` / `source_system` | `TEXT` | Yes | `NULL` | External ID & source tag | `Condition.identifier` | Partial unique `(organization_id, fhir_id)`. |
| `encounter_id` | `UUID` (FK->`encounters`) | Yes | `NULL` | Encounter UUID | `Condition.encounter` | None. |
| `code` / `code_display` | `TEXT` | No / Yes | — / `NULL` | ICD-10 / SNOMED-CT code & label | `Condition.code` | Mobile `ConditionsListScreen` hardcodes `'73211009'` default. |
| `clinical_status` | `ConditionClinicalStatus` (`enum`) | No | — | `active\|recurrence\|relapse\|inactive\|remission\|resolved` | `Condition.clinicalStatus` | None. |
| `verification_status` | `ConditionVerificationStatus` (`enum`) | No | `'confirmed'` | `unconfirmed\|provisional\|differential\|confirmed\|refuted\|entered_in_error` | `Condition.verificationStatus` | **Critical (`BR-M4-01`, `UC-05`):** DB defaults to `'confirmed'`, and `CreateConditionDto` lets patients set `'confirmed'`; must force `'unconfirmed'` for patient self-entries! Also patients can `PATCH` clinic-confirmed records (`BR-M4-04`). |
| `onset_date` / `abatement_date` | `DATE` | Yes | `NULL` | Start & resolution dates | `Condition.onsetDateTime` / `.abatementDateTime` | No DB constraint `abatement_date >= onset_date`. |
| `recorded_by_user_id` | `UUID` (FK->`users`) | Yes | `NULL` | Recorder user UUID | `Condition.recorder` | None. |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | `Condition.meta.lastUpdated` | — |

### Table 19: `medication_requests` — RLS: **YES** (Strict) | MPI Dependency: **Reassigned on Merge & Movable**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Prescription UUID | `MedicationRequest.id` | **No FHIR Mapper or `$everything` export implemented!** |
| `organization_id` | `UUID` (FK->`organizations`) | No | — | Prescribing clinic UUID | `MedicationRequest.performer` / provenance | Trusted from client `dto.organizationId`! |
| `patient_id` | `UUID` (FK->`patients`) | No | — | Canonical patient UUID | `MedicationRequest.subject` | **Critical (`UC-05`):** Patients can call `POST`/`PATCH /v1/phr/medication-requests` because `@Roles` is missing! |
| `fhir_id` / `source_system` | `TEXT` | Yes | `NULL` | External FHIR ID & source | `MedicationRequest.identifier` | Partial unique `(organization_id, fhir_id)`. |
| `encounter_id` | `UUID` (FK->`encounters`) | Yes | `NULL` | Encounter UUID | `MedicationRequest.encounter` | None. |
| `requester_role_id` / `requester_name` | `UUID` / `TEXT` | Yes | `NULL` | Prescribing clinician | `MedicationRequest.requester` | Client can spoof `requesterRoleId` & `requesterName`! |
| `code` / `code_display` | `TEXT` | No | — | RxNorm/drug code & label | `MedicationRequest.medicationCodeableConcept` | — |
| `dosage_text` | `TEXT` | Yes | `NULL` | Dosage instructions | `MedicationRequest.dosageInstruction.text` | — |
| `status` | `MedicationRequestStatus` (`enum`) | No | — | `active\|on_hold\|cancelled\|completed\|entered_in_error\|stopped\|draft\|unknown` | `MedicationRequest.status` | — |
| `authored_on` | `TIMESTAMPTZ(6)` | No | — | Prescription date/time | `MedicationRequest.authoredOn` | Index `[patient_id, authored_on DESC]`. |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | — | — |

### Table 20: `medication_statements` — RLS: **YES** (Strict) | MPI Dependency: **Reassigned on Merge & Movable**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Self-reported / summary med UUID | `MedicationStatement.id` | **No FHIR Mapper or `$everything` export implemented!** Also misses dose-adherence occurrence tracking (`FR-022`, `BR-M4-06`, `UC-M4-12`). |
| `organization_id` | `UUID` (FK->`organizations`) | No | — | Org UUID | Provenance | Trusted from client `dto.organizationId`! |
| `patient_id` | `UUID` (FK->`patients`) | No | — | Canonical patient UUID | `MedicationStatement.subject` | Mobile app never queries this endpoint (mistakenly uses `medication-requests`). |
| `fhir_id` / `source_system` | `TEXT` | Yes | `NULL` | External ID & source | `MedicationStatement.identifier` | Partial unique `(organization_id, fhir_id)`. |
| `code` / `code_display` | `TEXT` | No | — | Medication code & label | `MedicationStatement.medicationCodeableConcept` | — |
| `dosage_text` | `TEXT` | Yes | `NULL` | Dosage text | `MedicationStatement.dosage.text` | — |
| `status` | `MedicationStatementStatus` (`enum`) | No | — | `active\|completed\|entered_in_error\|intended\|stopped\|on_hold\|not_taken\|unknown` | `MedicationStatement.status` | — |
| `information_source` | `InformationSource` (`enum`) | No | `'patient'` | `patient\|practitioner\|other` | `MedicationStatement.informationSource` | DTO allows patient to submit `'practitioner'`! |
| `effective_start` / `effective_end` | `TIMESTAMPTZ(6)` | Yes | `NULL` | Start & end dates | `MedicationStatement.effectivePeriod` | — |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | — | — |

### Table 21: `allergy_intolerances` — RLS: **YES** (Strict) | MPI Dependency: **Reassigned on Merge & Movable**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Allergy UUID | `AllergyIntolerance.id` | **No FHIR Mapper or `$everything` export implemented!** |
| `organization_id` | `UUID` (FK->`organizations`) | No | — | Org UUID | Provenance | Trusted from client `dto.organizationId`! |
| `patient_id` | `UUID` (FK->`patients`) | No | — | Canonical patient UUID | `AllergyIntolerance.patient` | — |
| `fhir_id` / `source_system` | `TEXT` | Yes | `NULL` | External ID & source | `AllergyIntolerance.identifier` | Partial unique `(organization_id, fhir_id)`. |
| `substance_code` / `substance_display` | `TEXT` | No | — | Allergen code & display | `AllergyIntolerance.code` | **Missing columns per `UC-05`:** `category` (`food\|medication\|environment\|biologic`), `type` (`allergy\|intolerance`), and `criticality` (`low\|high\|unable-to-assess`) are missing! |
| `reaction` | `TEXT` | Yes | `NULL` | Reaction manifestation | `AllergyIntolerance.reaction.manifestation` | — |
| `severity` | `AllergySeverity` (`enum`) | Yes | `NULL` | `mild\|moderate\|severe` | `AllergyIntolerance.reaction.severity` | — |
| `clinical_status` | `AllergyClinicalStatus` (`enum`) | No | `'active'` | `active\|inactive\|resolved` | `AllergyIntolerance.clinicalStatus` | — |
| `recorded_date` | `TIMESTAMPTZ(6)` | No | — | Recorded timestamp | `AllergyIntolerance.recordedDate` | — |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | — | — |

### Table 22: `document_references` — RLS: **YES** (Strict) | MPI Dependency: **Reassigned on Merge & Movable**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Document metadata UUID | `DocumentReference.id` | Zero binary/signed download endpoints exist (`UC-M6-07`). |
| `organization_id` | `UUID` (FK->`organizations`) | No | — | Uploading/issuing org UUID | `DocumentReference.custodian` | Trusted from client `dto.organizationId`! |
| `patient_id` | `UUID` (FK->`patients`) | No | — | Canonical patient UUID | `DocumentReference.subject` | — |
| `fhir_id` / `source_system` | `TEXT` | Yes | `NULL` | External ID & source | `DocumentReference.identifier` | Partial unique `(organization_id, fhir_id)`. |
| `encounter_id` | `UUID` (FK->`encounters`) | Yes | `NULL` | Encounter UUID | `DocumentReference.context.encounter` | — |
| `doc_type` | `DocumentType` (`enum`) | No | — | `lab_report\|prescription\|imaging\|discharge_summary\|other` | `DocumentReference.type` | — |
| `status` | `DocumentStatus` (`enum`) | No | `'current'` | `current\|superseded\|entered_in_error` | `DocumentReference.status` | — |
| `file_key` | `TEXT` | No | — | Cloudflare R2 private key | `DocumentReference.content.attachment.url` | **Mapper bug:** `DocumentReferenceMapper` outputs `urn:filekey:<key>` instead of backend URL; R2 orphan risk if DB insert fails (`BR-M6-06`). |
| `file_name` / `content_type` / `size_bytes` | `TEXT` / `TEXT` / `INT` | No | — | File metadata | `DocumentReference.content.attachment.title/.contentType/.size` | Missing MIME/magic validation for malformed PDF content/malware scan (`M6-G01`). |
| `checksum_sha256` | `TEXT` | Yes | `NULL` | SHA-256 hex digest | `DocumentReference.content.attachment.hash` | **Mapper bug:** `DocumentReferenceMapper` passes hex string directly instead of base64-encoded bytes required by FHIR R4 `base64Binary`! |
| `description` | `TEXT` | Yes | `NULL` | Description | `DocumentReference.description` | — |
| `uploaded_by_user_id` | `UUID` (FK->`users`) | No | — | Uploader user UUID | `DocumentReference.author` | Preserved properly from JWT `userId`. |
| `uploaded_at` | `TIMESTAMPTZ(6)` | No | `now()` | Upload timestamp | `DocumentReference.date` | — |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | — | — |

### Table 23: `consents` — RLS: **YES (`FAIL-OPEN ELSE true`!)** | MPI Dependency: **Reassigned on Merge (Subject to unique-index collision)**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Consent grant UUID | `Consent.id` | **FAIL-OPEN RLS (`migration 20261116183000`):** `consents_select_policy`, `consents_insert_policy`, and `consents_update_policy` use `ELSE true` when `app_is_context_set()` is false! |
| `patient_id` | `UUID` (FK->`patients`) | No | — | Granting canonical patient | `Consent.patient` | Reassigned in MPI merge **without resolving `consents_active_unique_idx` collisions**! |
| `grantee_type` | `ConsentGranteeType` (`enum`) | No | — | `organization` vs `practitioner` | `Consent.provision.actor.role` | — |
| `grantee_id` | `UUID` (polymorphic, NO FK) | No | — | `organizations.id` or `practitioners.id` | `Consent.provision.actor.reference` | No DB FK; integrity depends on service check (`ConsentService` checks grantee existence, but not pending practitioner/org status consistently). |
| `data_type` | `ConsentDataType` (`enum`) | No | — | `all\|demographics\|vitals\|labs\|conditions\|medications\|allergies\|documents\|encounters\|mental_health\|ai_signals` | `Consent.provision.class` | `PhrService.listObservations` checks `vitals` even for `labs`; `$everything` ignores granular `data_type` filters. |
| `purpose` | `ConsentPurpose` (`enum`) | No | — | `treatment\|care_coordination\|ai_recommendation\|emergency_access` | `Consent.provision.purpose` | Check `emergency_access` delegation policy (`M2-G05`). |
| `status` | `ConsentStatus` (`enum`) | No | `'active'` | `active\|withdrawn\|expired` | `Consent.status` | `expired` only updated lazily on read; no background cron sweeps expired consents. |
| `period_start` / `period_end` | `TIMESTAMPTZ(6)` | No | `now()` / — | Validity interval | `Consent.provision.period` | Check constraint `chk_consents_period_order` (`period_end > period_start`). Missing **`access_type` (`read\|write`) column (`FR-031`, `FR-035`, `BR-M2-01`, `UC-06`)!** |
| `granted_at` | `TIMESTAMPTZ(6)` | No | `now()` | Grant timestamp | `Consent.dateTime` | — |
| `withdrawn_at` / `withdrawn_reason` | `TIMESTAMPTZ(6)` / `TEXT` | Yes | `NULL` | Withdrawal metadata | Custom extension | — |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | — | Partial unique `consents_active_unique_idx` omits `access_type`, blocking independent active `read` + `write` grants (`UC-06` "Read and write permissions are independent")! |

### Table 24: `audit_log` — RLS: **YES (`FAIL-OPEN ELSE true`!)** (Append-Only Trigger + REVOKE)
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Immutable audit event UUID | `AuditEvent.id` | **FAIL-OPEN RLS (`migration 20261116183000`):** `audit_log_select_policy` uses `ELSE true` when `app_is_context_set()` is false; `audit_log_insert_policy` uses `WITH CHECK (true)`. Protected against mutation by `audit_log_prevent_mutation` trigger & `REVOKE UPDATE, DELETE`. |
| `actor_type` | `ActorType` (`enum`) | Yes | `NULL` | `user` vs `api_client` | `AuditEvent.agent.type` | Nullable despite every audit row having an actor or system source. |
| `actor_user_id` | `UUID` (FK->`users`) | Yes | `NULL` | Human actor user UUID | `AuditEvent.agent.who` | — |
| `actor_api_client_id` | `UUID` (FK->`api_clients`) | Yes | `NULL` | Machine API client UUID | `AuditEvent.agent.who` | Unused while `client_credentials` auth is broken. |
| `patient_id` | `UUID` (FK->`patients`) | Yes | `NULL` | Target patient UUID (determines visibility in `/v1/access-log/me`) | `AuditEvent.entity[patient].what` | Nullable; admin audit searches (`GET /v1/admin/audit-logs`) do NOT write audit rows (`BR-M2-07`, `FR-104`). |
| `organization_id` | `UUID` (FK->`organizations`) | Yes | `NULL` | Context organization UUID | `AuditEvent.source.site` | Note `AccessLogEntryDto` Swagger type calls this `orgId` (`consent-response.dto.ts:1009`) whereas schema field is `organizationId`! |
| `action_code` | `TEXT` | No | — | Standardized event code (`consent.grant`, `USER_BLOCKED`, etc.) | `AuditEvent.subtype` | Inconsistent casing (`snake.dot` vs `UPPER_SNAKE`) across modules; not an enum. |
| `resource_type` / `resource_id` | `TEXT` | Yes | `NULL` | Affected entity type & ID | `AuditEvent.entity.type/.what` | — |
| `outcome` | `AuditOutcome` (`enum`) | No | — | `granted\|denied\|success\|failure` | `AuditEvent.outcome` | Missing `outcome_reason` / denial description column (`BR-M2-06`). |
| `ip_address` / `user_agent` / `request_id` | `TEXT` | Yes | `NULL` | HTTP correlation metadata | `AuditEvent.agent.network` | Must never log tokens or raw CNICs in `metadata`. |
| `metadata` | `JSONB` | Yes | `NULL` | Event payload details | `AuditEvent.entity.detail` | No automated redaction validator enforcing zero PHI/CNIC leakage (`M2-G08`, `U10`). |
| `recorded_at` / `created_at` | `TIMESTAMPTZ(6)` | No | `now()` | Event & insert timestamps | `AuditEvent.recorded` | Append-only (no `updated_at`). `AccessLogEntryDto` labels timestamp as `timestamp` while Prisma model uses `recordedAt`! |

### Table 25: `fhir_resources` — RLS: **YES** (Strict) | MPI Dependency: **MISSED in `IdentityRepository.reassignClinicalRecords` & `moveClinicalRecord`!**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | FHIR resource store UUID | Internal store row | **CRITICAL MPI BUG:** `IdentityRepository.reassignClinicalRecords` and `moveClinicalRecord` NEVER update `fhir_resources.patient_id` or `json.subject`, leaving orphaned stale FHIR payloads after merge/undo/move! |
| `organization_id` | `UUID` (FK->`organizations`) | No | — | Tenant org UUID | Tenant scope | — |
| `resource_type` | `TEXT` | No | — | FHIR R4 resource type (`Patient`, etc.) | `Resource.resourceType` | — |
| `resource_id` | `TEXT` | No | — | FHIR logical ID | `Resource.id` | — |
| `version_id` | `INT` | No | `1` | Monotonic resource version | `Meta.versionId` | Unique `[resource_type, resource_id, version_id]`. |
| `patient_id` | `UUID` (FK->`patients`) | Yes | `NULL` | Canonical patient UUID | Subject reference | GIN index `fhir_resources_json_gin_idx` on `json`; RLS handles nullable `patient_id`. |
| `json` | `JSONB` | No | — | Stored FHIR R4 JSON | Full FHIR JSON | Table appears **unused by `FhirService`**, which dynamically maps typed tables and calls HAPI directly instead of reading/writing `fhir_resources` (`BR-M5-02` gap)! |
| `is_deleted` | `BOOLEAN` | No | `false` | Logical deletion marker | Deleted state | — |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | `Meta.lastUpdated` | — |

### Table 26: `idempotency_keys` — RLS: **NO**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Idempotency ledger UUID | N/A | Unique `[actor_type, actor_id, request_key]`. **Table is completely UNUSED in codebase** (`BR-M5-04`, `FR-113`, `UC-M5-05` unimplemented). |
| `actor_type` / `actor_id` | `ActorType` / `UUID` | No | — | Requesting user or API client | N/A | Requires `organizationId` scoping too (`BR-M5-04`). |
| `request_key` | `TEXT` | No | — | Client `Idempotency-Key` header | N/A | — |
| `request_hash` | `TEXT` | Yes | `NULL` | Canonical payload SHA-256 | N/A | Used to reject modified replay with 409/422 (`E2E-27`). |
| `status_code` / `response_ref` / `response_body` | `INT` / `TEXT` / `JSONB` | Yes | `NULL` | Cached response state | N/A | Missing `'in_progress'` lock status column (`M5-G06`). |
| `expires_at` / `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | — / `now()` | Expiration & timestamps | N/A | — |

### Table 27: `availability_slots` — RLS: **YES** (Strict — `20261207191500_m7_1_appointments`)
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Slot UUID | `Slot.id` | Managed by `AppointmentsModule` (`UC-13`, `UC-14`). |
| `organization_id` / `practitioner_role_id` | `UUID` (FKs) | No | — | Owning org & practitioner role | `Schedule.actor` | Service checks interval overlaps with advisory lock on `practitioner_id` (`409 SLOT_OVERLAP`; adjacent allowed). |
| `start_time` / `end_time` | `TIMESTAMPTZ(6)` | No | — | Slot boundaries (UTC) | `Slot.start` / `Slot.end` | Check constraint `chk_availability_slots_time_order` (`end_time > start_time`). |
| `slot_type` | `AppointmentType` | No | `'in_person'` | `online` \| `in_person` | `Slot.appointmentType` | Added in `20261207191500`. |
| `meeting_link` | `TEXT` | Yes | `NULL` | Optional URL for online slots | Extension | Returned only on booked appointments, never on public directory slots. |
| `is_booked` | `BOOLEAN` | No | `false` | Reservation flag | `Slot.status` (`busy`/`free`) | Claimed atomically on booking and released on cancellation before start. |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | — | — |

### Table 28: `appointments` — RLS: **YES** (Strict) | MPI Dependency: **Reassigned on Merge & Movable**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Appointment UUID | `Appointment.id` | Managed by `AppointmentsModule` (`UC-15`–`UC-18`). |
| `organization_id` / `patient_id` / `practitioner_role_id` | `UUID` (FKs) | No | — | Org, patient, practitioner role | `Appointment.participant` | Reassigned cleanly in `IdentityRepository`; RLS includes `app_practitioner_id()`. |
| `slot_id` | `UUID` (FK->`availability_slots`) | Yes | `NULL` | Reserved slot | `Appointment.slot` | Partial unique index `appointments_slot_id_active_uidx` (`WHERE slot_id IS NOT NULL AND status IN ('pending','booked','arrived')`) enforces `BR-M7-03` atomic single booking. |
| `status` / `appointment_type` | `AppointmentStatus` / `AppointmentType` | No | — | State & `online\|in_person` | `Appointment.status` / `.appointmentType` | — |
| `reason` | `TEXT` | Yes | `NULL` | Chief complaint / reason | `Appointment.reasonCode.text` | — |
| `start_time` / `end_time` | `TIMESTAMPTZ(6)` | No | — | Interval (UTC) | `Appointment.start` / `.end` | Check constraint `chk_appointments_time_order`. |
| `jitsi_link` / `source_system` | `TEXT` | Yes | `NULL` | Meeting URL & source tag | Extension | Copied from `slot.meeting_link` when `online`. |
| `fee_amount` / `fee_currency` / `fee_band` | `DECIMAL(10,2)` / `TEXT` / `FeeBand` | Yes / No / Yes | `NULL` / `'PKR'` / `NULL` | Snapshotted consultation fee & `day\|night` band | Non-FHIR | Copied at booking time from `practitioner_roles` using `Asia/Karachi` (`22:00–05:59` = `night`). |
| `cancelled_by_user_id` / `cancel_reason` / `cancelled_at` | `UUID` / `TEXT` / `TIMESTAMPTZ(6)` | Yes | `NULL` | Cancellation actor, reason & timestamp | `Appointment.cancelationReason` | Set on `POST /v1/appointments/:id/cancel` before `start_time`. |
| `completed_at` | `TIMESTAMPTZ(6)` | Yes | `NULL` | Consultation completion timestamp | — | Set on `POST /v1/appointments/:id/complete` alongside linked `Encounter` (`encounters_appointment_id_uidx`). |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | — | — |

### Table 29: `mood_entries` — RLS: **YES** (Strict, P2 Unbuilt) | MPI Dependency: **Reassigned on Merge**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Mood entry UUID | `Observation` (survey) | `MentalHealthController` empty (P2 deferred scope). |
| `organization_id` / `patient_id` | `UUID` (FKs) | No | — | Org & canonical patient | `Observation.subject` | — |
| `mood` / `energy` | `INT` / `INT?` | No / Yes | — | 1–5 integer ratings | `Observation.valueInteger` | Check constraints `chk_mood_entries_mood_range` & `chk_mood_entries_energy_range`. |
| `note` | `TEXT` | Yes | `NULL` | Free-text note | `Observation.note` | — |
| `entry_time` | `TIMESTAMPTZ(6)` | No | — | Recorded time | `Observation.effectiveDateTime` | — |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | — | — |

### Table 30: `assessments` — RLS: **YES** (Strict, P2 Unbuilt) | MPI Dependency: **Reassigned on Merge**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Assessment UUID | `QuestionnaireResponse` | Mobile PHQ-9/GAD-7 are local-only; no backend endpoint (`MentalHealthController` empty). |
| `organization_id` / `patient_id` | `UUID` (FKs) | No | — | Org & canonical patient | `QuestionnaireResponse.subject` | — |
| `questionnaire_code` / `questionnaire_version` | `TEXT` | No | — | e.g. `PHQ-9`, `GAD-7` | `QuestionnaireResponse.questionnaire` | — |
| `score` / `severity_band` / `answers` | `INT` / `TEXT?` / `JSONB` | No / Yes / No | — | Deterministic score, severity, item responses | `QuestionnaireResponse.item` | Check constraint `chk_assessments_score_non_negative`. |
| `crisis_flag` / `completed_at` | `BOOLEAN` / `TIMESTAMPTZ(6)` | No | `false` / — | Crisis escalation flag & completion time | Extension / `.authored` | — |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | — | — |

### Table 31: `ai_conversations` — RLS: **YES** (Strict, P2 Unbuilt) | MPI Dependency: **Reassigned on Merge**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Conversation summary UUID | Non-FHIR / `Communication` | Unused (P2 AI deferred). |
| `organization_id` / `patient_id` | `UUID` (FKs) | No | — | Org & canonical patient | — | — |
| `signals` / `summary` | `JSONB` / `TEXT?` | No / Yes | — | Extracted triage signals & summary | — | **CONFLICT:** Migration comment & ADR-015 forbid storing raw transcripts, whereas `UNIFIED_SRS_v6.md` **FR-135, FR-164, S09, S14** require consented clinician access to conversation transcripts (`D04` open team decision). |
| `crisis_flag` / `language` | `BOOLEAN` / `TEXT?` | No / Yes | `false` / `NULL` | Crisis flag & locale (`en`/`ur`/`roman-ur`) | — | — |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | — | — |

### Table 32: `care_plans` — RLS: **YES** (Strict, P2 Unbuilt) | MPI Dependency: **Reassigned on Merge & Movable**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Care plan UUID | `CarePlan.id` | No CarePlan PHR endpoints exist yet. |
| `organization_id` / `patient_id` / `practitioner_role_id` | `UUID` (FKs) | No / No / Yes | — | Org, patient, author role | `CarePlan.subject` / `.author` | Reassigned/movable in `IdentityRepository`. |
| `title` / `description` / `status` | `TEXT` / `TEXT?` / `CarePlanStatus` | No / Yes / No | — / `'draft'` | Plan metadata & lifecycle | `CarePlan.title/.description/.status` | — |
| `period_start` / `period_end` | `TIMESTAMPTZ(6)` | Yes | `NULL` | Plan period | `CarePlan.period` | — |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | — | — |

### Table 33: `goals` — RLS: **YES** (Via `care_plans` EXISTS)
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Goal UUID | `Goal.id` | P2 unbuilt. |
| `care_plan_id` | `UUID` (FK->`care_plans`, `Cascade`) | No | — | Parent care plan UUID | `CarePlan.goal` | Inherited indirectly during `care_plans` reassignment/move. |
| `description` / `status` / `target_date` / `progress_note` | `TEXT` / `GoalStatus` / `DATE?` / `TEXT?` | No / No / Yes / Yes | — / `'proposed'` / `NULL` | Goal target & progress | `Goal.description/.lifecycleStatus/.target.dueDate` | — |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | — | — |

### Table 34: `recommendations` — RLS: **YES** (Strict, P2 M13/M14 Unbuilt) | MPI Dependency: **Reassigned on Merge**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Care routing/recommendation UUID | `ServiceRequest` / `CarePlan.activity` | P2 deferred. |
| `organization_id` / `patient_id` / `practitioner_role_id` | `UUID` (FKs) | No / No / Yes | — | Org, patient, clinician | `ServiceRequest.subject/.performer` | — |
| `type` / `reason` / `status` | `RecommendationType` / `TEXT` / `RecommendationStatus` | No | — / `'proposed'` | `expert\|self_help\|exercise`, rationale, status | — | Missing clinician sign-off columns (`signed_off_by`, `signed_off_at`, `care_tier`, `S11` / `FR-124..143`). |
| `supersedes_id` | `UUID` (FK self) | Yes | `NULL` | Replaced recommendation | — | — |
| `knowledge_chunk_ids` | `TEXT[]` | No | — | Grounding chunk refs | Evidence refs | — |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | — | — |

### Table 35: `recommendation_feedback` — RLS: **YES** (Strict, P2 Unbuilt) | MPI Dependency: **MISSED in `IdentityRepository.reassignClinicalRecords`!**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Match feedback UUID | Non-FHIR | **MPI Gap:** `patient_id` is NOT reassigned in `IdentityRepository.reassignClinicalRecords`! |
| `organization_id` / `patient_id` / `recommendation_id` | `UUID` (FKs) | No | — | Org, patient, rec | — | — |
| `fit_score` / `reason` | `INT` / `TEXT?` | No / Yes | — | 1–5 fit rating (`chk_recommendation_feedback_fit_score`) & feedback | — | — |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | — | — |

### Table 36: `knowledge_chunks` — RLS: **NO** (Shared Public/Curated Clinical Knowledge Base, P2 Unbuilt)
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Knowledge chunk UUID | Non-FHIR | Requires `pgvector` HNSW index (`knowledge_chunks_embedding_hnsw_idx`). |
| `source` / `source_url` / `title` / `language` | `TEXT` / `TEXT?` / `TEXT?` / `TEXT` | No / Yes / Yes / No | — | Clinical source metadata | — | — |
| `chunk_index` / `version` / `content` | `INT` / `TEXT` / `TEXT` | No | — | Chunk ordering, version, prose | — | — |
| `embedding` | `vector(384)` | No | — | 384-d semantic embedding | N/A | Uses `Unsupported("vector(384)")` in Prisma. |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | — | — |

### Table 37: `patient_embeddings` — RLS: **YES** (Strict, P2 Unbuilt) | MPI Dependency: **MISSED in `IdentityRepository.reassignClinicalRecords`!**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Vector chunk UUID | Non-FHIR | **MPI Gap:** Missed by `IdentityRepository.reassignClinicalRecords`! |
| `organization_id` / `patient_id` | `UUID` (FKs) | No | — | Org & patient (`onDelete: Cascade`) | — | — |
| `source_type` / `source_id` | `TEXT` / `TEXT?` | No / Yes | — | Derived clinical record origin | — | — |
| `consent_id` | `UUID` (FK->`consents`, `Cascade`) | Yes | `NULL` | Consent governing vector retrieval (`FR-127`) | — | When consent withdrawn, vectors must be invalidated (`UC-M2-09`, `IT-02` — deletion/cascade only occurs if consent row deleted, not on status `'withdrawn'`!). |
| `embedding` | `vector(384)` | No | — | HNSW indexed vector | — | — |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | — | — |

### Table 38: `immunizations` — RLS: **YES** (Strict) | MPI Dependency: **Reassigned on Merge, Movable — BUT MISSED in Encounter Move Cascade!**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Immunization UUID | `Immunization.id` | **No PHR endpoints & no FHIR Mapper** (`UC-M4-08`, `FR-166`). |
| `organization_id` / `patient_id` / `encounter_id` | `UUID` (FKs) | No / No / Yes | — | Org, patient, encounter | `Immunization.patient/.encounter` | **MPI Bug:** Moving an `encounter` (`IdentityRepository`) fails to cascade child `immunizations` to target patient! |
| `fhir_id` / `source_system` | `TEXT` | Yes | `NULL` | External FHIR ID & source | `Immunization.identifier` | Partial unique `(organization_id, fhir_id)`. |
| `vaccine_code` / `vaccine_display` / `status` / `occurrence_date` / `lot_number` | `TEXT` / `TEXT` / `ImmunizationStatus` / `DATE` / `TEXT?` | No..Yes | — | Vaccine code, label, status, date, lot | `Immunization.vaccineCode/.status/.occurrenceDateTime/.lotNumber` | — |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | — | — |

### Table 39: `procedures` — RLS: **YES** (Strict) | MPI Dependency: **Reassigned on Merge, Movable — BUT MISSED in Encounter Move Cascade!**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Procedure UUID | `Procedure.id` | **No PHR endpoints & no FHIR Mapper** (`UC-M4-08`, `FR-166`). |
| `organization_id` / `patient_id` / `encounter_id` | `UUID` (FKs) | No / No / Yes | — | Org, patient, encounter | `Procedure.subject/.encounter` | **MPI Bug:** Moving an `encounter` fails to cascade child `procedures` to target patient! |
| `fhir_id` / `source_system` | `TEXT` | Yes | `NULL` | External ID & source | `Procedure.identifier` | Partial unique `(organization_id, fhir_id)`. |
| `code` / `code_display` / `status` / `performed_start` / `performed_end` | `TEXT` / `TEXT` / `ProcedureStatus` / `TIMESTAMPTZ?` | No..Yes | — | Code, display, status, times | `Procedure.code/.status/.performedPeriod` | — |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | — | — |

### Table 40: `extraction_queue` — RLS: **YES** (Strict, P3 M18 OCR Unbuilt) | MPI Dependency: **MISSED in `IdentityRepository.reassignClinicalRecords`!**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | OCR extraction job UUID | Non-FHIR | **MPI Gap:** Missed by `IdentityRepository.reassignClinicalRecords` (stale `patient_id` remains after merge while parent `document_reference` moves!). |
| `organization_id` / `patient_id` / `document_reference_id` | `UUID` (FKs) | No | — | Org, patient, document | — | — |
| `raw_result` / `status` / `resolved_by_user_id` / `resolved_at` | `JSONB` / `ExtractionStatus` / `UUID?` / `TIMESTAMPTZ?` | No / No / Yes / Yes | — / `'pending'` | Candidate extraction & review state | — | — |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | — | — |

### Table 41: `ratings` — RLS: **YES** (Strict, P2 Unbuilt) | MPI Dependency: **MISSED in `IdentityRepository.reassignClinicalRecords`!**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Verified post-consultation rating UUID | Non-FHIR | **MPI Gap:** Missed by `IdentityRepository.reassignClinicalRecords` (`appointment` moves while `rating.patient_id` stays stale!). Moved to P2 (`FR-059/060/077`). |
| `organization_id` / `patient_id` / `appointment_id` (`@unique`) / `practitioner_role_id` | `UUID` (FKs) | No | — | Ties rating strictly to completed `appointment_id` | — | — |
| `score` / `comment` | `INT` / `TEXT?` | No / Yes | — | 1–5 integer score (`chk_ratings_score_range`) & review | — | — |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | — | — |

### Table 42: `reminders` — RLS: **YES** (Strict, P3 Notifications Unbuilt) | MPI Dependency: **Reassigned on Merge**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Reminder UUID | Non-FHIR | `NotificationsController` is empty. |
| `organization_id` / `patient_id` | `UUID` (FKs) | No | — | Org & canonical patient | — | — |
| `type` / `title` / `body` / `source_type` / `source_id` / `schedule_rule` / `timezone` / `next_fire_at` / `status` | Mixed | Mixed | `'Asia/Karachi'` / `'active'` | Reminder payload & schedule | — | — |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | — | — |

### Table 43: `lifestyle_log` — RLS: **YES** (Strict, P3 M19 Unbuilt) | MPI Dependency: **Reassigned on Merge**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Lifestyle entry UUID | `Observation` (lifestyle) | P3 deferred (`M19`). |
| `organization_id` / `patient_id` | `UUID` (FKs) | No | — | Org & canonical patient | — | — |
| `log_date` / `type` / `value` / `unit` / `note` | `DATE` / `TEXT` / `DECIMAL(10,2)` / `TEXT` / `TEXT?` | No..Yes | — | Sleep/steps/activity entry | — | — |
| `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Timestamps | — | — |

### Table 44: `device_tokens` — RLS: **NO**
| Column | Type | Nullable | Default | Meaning | FHIR R4 Resource.Element | Gap or Problem |
|---|---|---|---|---|---|---|
| `id` | `UUID` (`@id`) | No | `uuid()` | Device push token UUID | Non-FHIR | No RLS; logout does not delete user's device token (`UC-02`, `E2E-39`). |
| `user_id` | `UUID` (FK->`users`, `Cascade`) | No | — | Token holder user UUID | — | — |
| `token` | `TEXT` (`@unique`) | No | — | FCM/APNs push token | — | Multi-user device login/re-registration not handled via upsert on `token`. |
| `platform` | `DevicePlatform` (`enum`) | No | — | `android\|ios\|web` | — | — |
| `last_seen_at` / `created_at` / `updated_at` | `TIMESTAMPTZ(6)` | No | `now()` / `@updatedAt` | Activity & timestamps | — | — |

---

## 5. Missing Tables & Missing Columns Required by Priority Workflows

| Item | Required By | FHIR R4 Resource.Element | Impact / Current State |
|---|---|---|---|
| **Table `emergency_contacts` (ICE)** (`id`, `patient_id`, `name`, `relationship`, `phone`, `is_primary`, RLS `patient_id = app_patient_id()`) | `UC-12`, `UC-M4-18`, `FR-030` | `Patient.contact` (`relationship`, `name`, `telecom`) | **Completely missing** from `schema.prisma`, backend API, FHIR `PatientMapper`, and Flutter mobile app. |
| **Table `pending_registrations` (or nullable pre-OTP staging table)** | `UC-01`, `UC-03`, `FR-001`, `BR-M1-01`, `E2E-02` | N/A | Implemented: stages registrations and independent channel OTPs; CR-02 migration is pending review/deployment. |
| **Table `correction_requests`** (`id`, `patient_id`, `resource_type`, `record_id`, `reason`, `status`, `reviewed_by`, `reviewed_at`) | `UC-M2-13`, `UC-M4-19`, `FR-153` | Non-FHIR / `Task` | Required P1 workflow (`FR-153`) when patient disputes a provider-authored record (`BR-M4-04`). |
| **Table `practitioner_affiliations` / `organization_invitations`** | `UC-M8-05..11`, `FR-082`, `FR-083`, `FR-161`, `FR-177` | `PractitionerRole` | Currently `OrganizationMember` / `PractitionerRole` lack invitation tokens, status (`pending/accepted/declined/revoked`), and affiliation approval workflow. |
| **Column `consents.access_type`** (`read \| write`, update `consents_active_unique_idx`) | `UC-06`, `UC-09`, `BR-M2-01`, `FR-031`, `FR-035` | `Consent.provision.action` | Currently impossible to distinguish read consent from write consent or allow independent active read & write grants. |
| **Columns `allergy_intolerances.category`, `.allergy_type`, `.criticality`** | `UC-05` step 1 | `AllergyIntolerance.category`, `.type`, `.criticality` | `UC-05` explicitly requires `(category, type, criticality)` on patient allergies. |
| **Columns `patients.is_active`, `patients.merged_into_patient_id`** | `UC-M3-06`, `M3-AUD-015` | `Patient.active`, `Patient.link` | Replaces brittle `[MERGED_INTO_<uuid>]` string suffix in `patients.family_name`. |
| **Columns `practitioners.reject_reason` & `organizations.reject_reason`** | `UC-04` step 5, `BR-M9-05` | Non-FHIR | Rejected doctors must see their rejection reason in the app (`UC-04`); currently only logged or attached per-credential. |
| **Column `users.token_version` / `tokens_revoked_before`** | `UC-02`, `BR-M9-06`, `M9-G08` | N/A | Required so `POST /v1/admin/users/:id/revoke-tokens` & `suspend` invalidate live JWTs immediately instead of waiting for expiry. |
| **Column `admin_profiles.full_name`** | `FR-097`, `CreateAdminDto`, CR-02-05 | N/A | Added as nullable for legacy records; additive migration pending review/deployment. |
| **Column `system_feature_flags.is_protected_safeguard`** | `FR-103`, `BR-M9-09` | N/A | Prevents disabling mandatory clinical/consent/audit safety controls via feature flags. |
| **Column `api_clients.suspended_by_org_at` (or revocation cause)** | `UC-M8-21`, `BR-M9-07`, `E2E-35` | N/A | Preserves independently revoked `ApiClient` credentials as revoked when an organization is reactivated. |
| **FHIR Outbox / Sync Job Table (`fhir_sync_queue`)** | `UC-05` step 4, `UC-09` step 5, `UC-M5-11`, `UC-M5-12` | `Bundle` sync | Replaces removed manual `POST /v1/fhir/patients/:id/sync` endpoint for automatic asynchronous HAPI synchronization. |

---

## CR-02-10..13 schema additions in the current worktree (not migrated)

The following Prisma models and fields are draft, additive schema changes only. They are not yet represented by an approved SQL migration, and no database has been migrated. Do not deploy the code until the SQL, recovery note, grants, indexes, and RLS policies are reviewed and approved.

| Model/table | Purpose | Current implementation status |
|---|---|---|
| `practitioner_category_references` | Capability flags for practitioner categories | Schema/reference endpoints exist; proposed rows are not seeded; capability lookup fails closed without approved data. |
| `qualification_references` | Reviewed practitioner qualification vocabulary | Schema exists; proposed list is not seeded. |
| `specialization_references` | Reviewed practitioner specialization vocabulary | Schema exists; proposed list is not seeded. |
| `practitioner_category_qualifications`, `practitioner_category_specializations` | Category eligibility joins | Schema exists; proposed mappings are not seeded. |
| `record_versions` | Immutable prior snapshots, reason, actor, and change status | Schema and update-path groundwork exist; RLS policy and history tests are pending. |
| `record_correction_requests` | Patient requests to authors for corrections | Schema only; request, author notification, review routes, audit, and RLS policies are not implemented. |
| `profile_change_requests` | Approval-based changes to locked patient/professional/organization fields | Schema only; locks, create/list/cancel/review/approve/reject flows, encryption handling, MPI checks, FHIR updates, audit, and RLS are not implemented. |
| Identity registration fields | Issuing-country and practitioner identity metadata | Prisma schema and service work exist; migration SQL and data-backfill review are pending. |

This draft does not claim that CR-02-09..13 is complete. Existing sections above retain their earlier audit snapshots; reconcile their table and enum counts after the approved migration and full dictionary review.

## 6. Enum Definitions Reference (`54` Enums in `schema.prisma`)

- **Core Identity & Auth:** `UserRole` (`patient`, `practitioner`, `org_staff`, `admin`), `UserStatus` (`pending_verification`, `active`, `suspended`, `locked`, `pending`, `blocked`), `AdminRole` (`super_admin`, `verification_admin`, `support_admin`, `compliance_admin`, `api_control_admin`), `Gender` (`male`, `female`, `other`, `unknown`), `IdentifierType` (`cnic_hash`, `cnic`, `passport`, `phone`, `hospital_mrn`, `fhir_id`, `other`), `VerifiedStatus` (`verified`, `unverified`), `MergeAction` (`merge`, `undo`, `move`), `IdentityReviewStatus` (`open`, `confirmed_same`, `confirmed_different`, `dismissed`), `VerificationChannel` (`email`, `phone`), `VerificationPurpose` (`verify_account`, `reset_password`), `DevicePlatform` (`android`, `ios`, `web`).
- **Organizations & Practitioners:** `OrganizationStatus` (`pending`, `verified`, `suspended`, `rejected`), `MemberStatus` (`invited`, `active`, `suspended`), `OrgStaffRole` (`owner`, `admin`, `staff`), `PractitionerCategory` (14 roles: `psychiatrist`..`peer_support_worker`), `ApprovalStatus` (`pending`, `approved`, `rejected`), `ApiClientStatus` (`active`, `revoked`), `ServiceMode` (`online`, `in_person`, `both`).
- **PHR & Clinical:** `EncounterStatus`, `EncounterClass`, `ObservationStatus`, `ConditionClinicalStatus`, `ConditionVerificationStatus`, `MedicationRequestStatus`, `MedicationStatementStatus`, `InformationSource`, `AllergyClinicalStatus`, `AllergySeverity`, `DocumentType`, `DocumentStatus`, `ImmunizationStatus`, `ProcedureStatus`.
- **Consent & Audit:** `ConsentGranteeType` (`organization`, `practitioner`), `ConsentDataType` (11 values: `all`, `demographics`, `vitals`, `labs`, `conditions`, `medications`, `allergies`, `documents`, `encounters`, `mental_health`, `ai_signals`), `ConsentPurpose` (`treatment`, `care_coordination`, `ai_recommendation`, `emergency_access`), `ConsentStatus` (`active`, `withdrawn`, `expired`), `AuditOutcome` (`granted`, `denied`, `success`, `failure`), `ActorType` (`user`, `api_client`).
- **M7 / Mental Health / P2-P3:** `AppointmentStatus`, `AppointmentType`, `FeeBand` (`day`, `night`), `RecommendationType`, `RecommendationStatus`, `CarePlanStatus`, `GoalStatus`, `ExtractionStatus`, `ReminderType`, `ReminderStatus`.

### Appointment payments (CR-02-07)

| Field | Storage and meaning |
|---|---|
| `payments.id`, `appointment_id`, `patient_id` | UUID identifiers. One payment per appointment. Foreign keys restrict deletion. |
| `amount_minor`, `currency` | Non-negative integer paisa and fixed `PKR`. The server derives the amount from the appointment fee snapshot. |
| `method` | `online_test` or `pay_at_clinic`. |
| `status` | `pending`, `paid`, `failed`, `cancelled`, `refund_pending` or `refunded`. |
| `provider`, `provider_reference` | Nullable provider name and unique mock reference. Clinic payments have neither value. |
| `idempotency_key` | Unique key with separate online and clinic namespaces. It stays internal. |
| `created_at`, `updated_at`, `paid_at` | Timezone-aware record timestamps and nullable time of payment. |
| `appointments.payment_status`, `payment_hold_until` | Nullable status projection and expiry timestamp. Existing rows remain null. |

The base payment table uses forced RLS. An owning patient can read own rows. Audited internal transactions update payment state. Authorized admins have a read-only API. The clinician API uses the appointment status projection and exposes no payment row details.

### B6 qualification changes

A retained `practitioner_qualifications` row keeps its `qualification_year` unless an approved request supplies a valid replacement. A new or changed year must respect the practitioner's date of birth and current-year bound. The request preserves prior qualification codes and years in its encrypted snapshot. Clinical reference records remain unseeded. See the [B6 migration package](../05-quality/reports/CR-02_MIGRATION_REVIEW.md).


### G1–G3 Organizations, Departments, Services & Clinics (2026-12-25)

| Table / Enum | Column / Value | Description |
|---|---|---|
| `OrgStaffRole` | `front_desk`, `practitioner` | Extended enum for clinic front-desk schedulers and affiliated practitioners alongside `owner`, `admin`, `staff`. |
| `organization_members` | `department_id`, `invited_by_user_id`, `invited_at`, `deactivated_at` | Optional department assignment and invite/deactivation audit metadata. |
| `practitioner_roles` | `department_id` | Optional department assignment visible to the practitioner via `/v1/practitioners/me`. |
| `departments` | `id`, `organization_id`, `name`, `code`, `description`, `is_active`, `created_at`, `updated_at` | Organization clinical departments with forced RLS. |
| `organization_services` | `id`, `organization_id`, `department_id`, `name`, `code`, `fee_amount`, `is_active`, `created_at`, `updated_at` | Organization services optionally linked to a department with forced RLS. |
| `appointments` | `service_id`, `booked_by_user_id` | Nullable service reference and user ID of front-desk/patient creator. |
