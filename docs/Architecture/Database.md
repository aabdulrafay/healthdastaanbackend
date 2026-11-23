# HealthDastaan Database Architecture & Specification

## 1. Overview and Purpose

HealthDastaan is an interoperable Personal Health Record (PHR) and mental health platform built around FHIR R4 concepts, semantic AI recommendations, and multi-tenant clinic/hospital integration.

The database layer runs on **PostgreSQL 16** with:
- **`pgcrypto`**: Cryptographic functions, UUID generation, hashing.
- **`pgvector`**: 384-dimensional vector embeddings for clinical search and RAG knowledge retrieval.
- **Row-Level Security (RLS)**: Enforced multi-tenant data isolation keyed to transaction-local session variables.

The architecture accommodates 44 tables structured across 3 phases (P1: 28, P2: 9, P3: 7). This unified schema establishes all tables, constraints, vector indexes, triggers, and RLS policies from day one, eliminating costly schema redesigns during later feature implementations.

---

## 2. Table Catalog by Domain and Phase

| Table Name | Phase | Organization Scoped | Patient Scoped | Description |
|---|---|---|---|---|
| **Identity, Access & Administrative Governance (15 tables)** | | | | |
| `admin_profiles` | P1 (NEW) | No | No | Sub-admin roles (super_admin, verification_admin, etc.), department, assignment audit |
| `system_feature_flags` | P1 (NEW) | No | No | Dynamic runtime kill-switches, maintenance mode, and feature gating with audit trail |
| `users` | P1 | No | No | Core authentication accounts, security locks, MFA secrets |
| `refresh_tokens` | P1 (NEW) | No | No | Token family rotation, replay detection, device telemetry |
| `verification_codes` | P1 (NEW) | No | No | OTP codes for activation and password reset |
| `patients` | P1 | No | Master | Global master patient identity index (PHR master ID) |
| `patient_identifiers` | P1 | Optional | Yes | CNIC hashes, MRNs, passport, and external system IDs |
| `patient_merge_history` | P1 | No | Yes | Append-only audit trail of identity deduplication and merges |
| `identity_review_tasks` | P1 (NEW) | Optional | Yes | Duplicate candidate resolution workflows |
| `organizations` | P1 | Self | No | Hospitals, clinics, labs, independent doctors, system org |
| `organization_members` | P1 (NEW) | Yes | No | User-to-organization membership roles (owner, admin, staff) |
| `api_clients` | P1 | Yes | No | M2M OAuth clients for hospital EMR/EHR sync |
| `practitioners` | P1 | No | No | Licensed healthcare professionals and credentials |
| `practitioner_credentials` | P1 (NEW) | No | No | Document verification uploads for PMDC licenses (R2 keys) |
| `practitioner_roles` | P1 | Yes | No | Specific doctor roles, fees, specialties at an organization |
| **Clinical Core (7 tables)** | | | | |
| `encounters` | P1 | Yes | Yes | Ambulatory, virtual, or inpatient clinical consultations |
| `observations` | P1 | Yes | Yes | LOINC vitals, lab results, multi-component values (BP) |
| `conditions` | P1 | Yes | Yes | ICD-10 diagnoses, problem lists, clinical status |
| `medication_requests` | P1 | Yes | Yes | Prescriptions authored by healthcare practitioners |
| `medication_statements` | P1 | Yes | Yes | Patient-reported medications and adherence |
| `allergy_intolerances` | P1 | Yes | Yes | Adverse reactions, drug/food allergies, severity |
| `document_references` | P1 | Yes | Yes | Diagnostic reports, prescriptions, R2 file metadata |
| **Access, Audit & FHIR (4 tables)** | | | | |
| `consents` | P1 | No | Yes | Dynamic patient data sharing policies and purposes |
| `audit_log` | P1 | Optional | Optional | Append-only regulatory access and event audit log |
| `fhir_resources` | P1 | Yes | Optional | Native FHIR R4 JSON document store with GIN index |
| `idempotency_keys` | P1 | No | No | API duplicate request prevention and response caching |
| **Booking & Scheduling (2 tables)** | | | | |
| `availability_slots` | P1 | Yes | No | Practitioner schedule availability blocks |
| `appointments` | P1 | Yes | Yes | Telehealth and in-person patient bookings |
| **Mental Health & AI Recommender (9 tables)** | | | | |
| `mood_entries` | P2 | Yes | Yes | Daily mood (1-5), energy levels, and notes |
| `assessments` | P2 | Yes | Yes | Standardized psychometric screening (PHQ-9, GAD-7) |
| `ai_conversations` | P2 | Yes | Yes | Extracted mental health signals and clinical summaries |
| `care_plans` | P2 | Yes | Yes | Longitudinal therapeutic and mental wellness care plans |
| `goals` | P2 | No | Via Plan | Specific achievable targets belonging to a care plan |
| `recommendations` | P2 | Yes | Yes | Personalized clinician or AI psychoeducational advice |
| `recommendation_feedback` | P2 | Yes | Yes | Patient rating and fit score (1-5) on recommendations |
| `knowledge_chunks` | P2 | No | No | Global RAG knowledge base embeddings (384-dim HNSW) |
| `patient_embeddings` | P2 | Yes | Yes | Consent-scoped vector profiles for semantic matching |
| **Phase 3 Tables (7 tables)** | | | | |
| `immunizations` | P3 | Yes | Yes | Vaccination history, lot numbers, occurrence dates |
| `procedures` | P3 | Yes | Yes | Diagnostic, surgical, or therapeutic interventions |
| `extraction_queue` | P3 | Yes | Yes | Document AI OCR parsing queue and review pipeline |
| `ratings` | P3 | Yes | Yes | Verified post-appointment practitioner reviews (1-5) |
| `reminders` | P3 | Yes | Yes | Medication and appointment notification schedules |
| `lifestyle_log` | P3 | Yes | Yes | Sleep, water intake, steps, activity tracking |
| `device_tokens` | P3 (NEW) | No | No | Push notification push handles (Android, iOS, Web) |

---

## 3. Entity-Relationship Diagrams

### 3.1 Identity & Authentication
```mermaid
erDiagram
    users ||--o{ refresh_tokens : owns
    users ||--o{ verification_codes : receives
    users ||--o| admin_profiles : "admin metadata"
    users ||--o| patients : "linked account"
    users ||--o| practitioners : "practitioner profile"
    users ||--o{ organization_members : "staff member"
    users ||--o{ device_tokens : registers
    users ||--o{ system_feature_flags : "disabled_by"

    organizations ||--o{ organization_members : employs
    organizations ||--o{ api_clients : authorizes
    organizations ||--o{ practitioner_roles : contracts
    organizations ||--o{ patient_identifiers : assigns

    practitioners ||--o{ practitioner_credentials : submits
    practitioners ||--o{ practitioner_roles : operates_as

    patients ||--o{ patient_identifiers : possesses
    patients ||--o{ patient_merge_history : "primary subject"
    patients ||--o{ identity_review_tasks : evaluates
```

### 3.2 Clinical Core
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
    patients ||--o{ allergy_intolerances : suffers
    patients ||--o{ document_references : owns
```

### 3.3 Access, Audit, FHIR & Booking
```mermaid
erDiagram
    patients ||--o{ consents : grants
    organizations ||--o{ fhir_resources : stores
    patients ||--o{ fhir_resources : indexes

    users ||--o{ audit_log : triggers
    api_clients ||--o{ audit_log : executes
    organizations ||--o{ audit_log : scopes
    patients ||--o{ audit_log : concerns

    practitioner_roles ||--o{ availability_slots : offers
    availability_slots ||--o| appointments : fills
    patients ||--o{ appointments : books
    organizations ||--o{ appointments : organizes
```

### 3.4 Mental Health & Recommender
```mermaid
erDiagram
    patients ||--o{ mood_entries : tracks
    patients ||--o{ assessments : completes
    patients ||--o{ ai_conversations : engages
    patients ||--o{ care_plans : follows
    care_plans ||--o{ goals : contains

    patients ||--o{ recommendations : receives
    recommendations ||--o{ recommendation_feedback : rates
    consents ||--o{ patient_embeddings : permits
    patients ||--o{ patient_embeddings : profiles
```

### 3.5 Phase 3 Extensions
```mermaid
erDiagram
    encounters ||--o{ immunizations : administers
    encounters ||--o{ procedures : executes
    document_references ||--o{ extraction_queue : parses
    appointments ||--o| ratings : reviews
    patients ||--o{ reminders : schedules
    patients ||--o{ lifestyle_log : records
```

---

## 4. Row-Level Security (RLS) Architecture

HealthDastaan enforces **multi-tenant isolation at the database engine level** using PostgreSQL Row-Level Security.

### 4.1 Fail-Closed Guarantee
All clinical, patient, and tenant-scoped tables default to **deny all**. If an application query executes without setting transaction-local session variables, PostgreSQL returns **zero rows**.

### 4.2 Session Variables
Transaction context is managed via `set_config(variable, value, true)` (scoped strictly to the current transaction):

| Session Variable | Description | Helper Function |
|---|---|---|
| `app.user_id` | Authenticated user UUID | `app_user_id() RETURNS uuid` |
| `app.current_org_id` | Active tenant organization UUID | `app_org_id() RETURNS uuid` |
| `app.current_patient_id` | Active patient PHR UUID | `app_patient_id() RETURNS uuid` |
| `app.authorized_patient_ids` | Comma-delimited UUIDs of cross-org consented patients | `app_authorized_patient_ids() RETURNS uuid[]` |
| `app.identity_correction` | Administrative flag (`'true'`) for master index merges | `app_identity_correction() RETURNS boolean` |

### 4.3 Policy Rules
RLS is enabled and forced (`FORCE ROW LEVEL SECURITY`) across 23 tables:
- `encounters`, `observations`, `conditions`, `medication_requests`, `medication_statements`, `allergy_intolerances`, `document_references`
- `fhir_resources`, `appointments`, `mood_entries`, `assessments`, `ai_conversations`, `care_plans`, `goals`
- `recommendations`, `recommendation_feedback`, `patient_embeddings`
- `immunizations`, `procedures`, `extraction_queue`, `ratings`, `reminders`, `lifestyle_log`

#### Standard Policy Logic
- **SELECT**:
  ```sql
  organization_id = app_org_id()
  OR patient_id = app_patient_id()
  OR patient_id = ANY(app_authorized_patient_ids())
  OR app_identity_correction()
  ```
- **INSERT / UPDATE / DELETE**:
  ```sql
  organization_id = app_org_id()
  OR patient_id = app_patient_id()
  OR app_identity_correction()
  ```

#### Special Policy Exceptions & Governance Tables
- **`consents` (RLS Protected)**: Gated by patient ownership, authorized practitioner grantee ID (`app_practitioner_id()`), organization ID (`app_org_id()`), or authorized patient list (`app_authorized_patient_ids()`). Hardened with partial unique index `consents_active_unique_idx` preventing duplicate active grants and high-speed composite index `idx_consents_check_perf`.
- **`audit_log` (RLS Protected & Append-Only)**: SELECT is restricted to patient records (`patient_id = app_patient_id()`), actor user (`actor_user_id = app_user_id()`), or facility (`org_id = app_org_id()`). `INSERT` allows audit trail writes (`WITH CHECK (true)`). Mutating queries (`UPDATE`/`DELETE`) are unconditionally blocked by database trigger `audit_log_prevent_mutation`.
- **`fhir_resources`**: `patient_id` may be NULL (for practitioner and organization resources). When NULL, visibility is strictly restricted to `organization_id = app_org_id()`.
- **`goals`**: Has no direct `patient_id` or `organization_id`. Policies join through parent `care_plans`:
  ```sql
  EXISTS (
    SELECT 1 FROM care_plans cp
    WHERE cp.id = goals.care_plan_id
      AND (
        cp.organization_id = app_org_id()
        OR cp.patient_id = app_patient_id()
        OR cp.patient_id = ANY(app_authorized_patient_ids())
        OR app_identity_correction()
      )
  )
  ```

### 4.4 Cross-Organization Access via Consent
The `app_authorized_patient_ids()` function is the extension point for cross-organizational data sharing. When a clinician at Hospital B requests records for a patient treated at Hospital A:
1. `ConsentService` verifies an active, unexpired consent grant in `consents`.
2. The service passes the patient UUID into `authorizedPatientIds` when invoking `prisma.withContext()`.
3. PostgreSQL evaluates `patient_id = ANY(app_authorized_patient_ids())`, granting SELECT visibility while prohibiting unauthorized updates.

---

## 5. Tables Excluded from RLS

The following 19 tables do **not** have Row-Level Security enabled. They are accessible only through privileged central services:

| Table Name | Rationale for Exclusion |
|---|---|
| `users` | Global authentication identity directory required by AuthGuard prior to tenant context resolution. |
| `refresh_tokens` | Handled centrally during token rotation; scoped by secure token hashes and user IDs. |
| `verification_codes` | Ephemeral authentication tokens validated before login session initiation. |
| `patients` | Global Master Patient Index (MPI). Cross-facility identity matching requires global lookups. |
| `patient_identifiers` | Cross-facility deduplication index (matches CNIC hashes and MRNs across all hospitals). |
| `patient_merge_history` | Protected by append-only database triggers; queried exclusively by global identity administrators. |
| `identity_review_tasks` | Identity deduplication queue spanning candidate patients across different organizations. |
| `organizations` | Publicly queryable directory of healthcare facilities and provider institutions. |
| `organization_members` | Tenant authorization registry evaluated during authentication to establish membership. |
| `api_clients` | M2M authentication credentials evaluated by API Gateway / client credential guards. |
| `practitioners` | Public clinician directory (licensing, specialties, verified registration numbers). |
| `practitioner_credentials` | Licensing verification documents audited exclusively by central system administrators. |
| `practitioner_roles` | Public scheduling and directory data (consultation fees, language proficiencies). |
| `availability_slots` | Publicly viewable schedule slots required for patient appointment booking. |
| `idempotency_keys` | Distributed HTTP request cache evaluated by middleware before tenant context resolution. |
| `knowledge_chunks` | Shared clinical and mental health RAG knowledge base (generic medical literature). |
| `device_tokens` | Notification dispatch registry addressed by user UUID for push alerts. |
| `admin_profiles` | Administrative role assignment and permissions evaluated by `RolesGuard` prior to domain service execution. |
| `system_feature_flags` | Global runtime toggle registry cached in-memory and evaluated by `FeatureFlagsGuard` on incoming requests. |

---

## 6. Global Conventions

1. **Primary Keys**: Every table uses `@id @default(uuid()) @db.Uuid`. No auto-increment integers.
2. **Timestamps**:
   - Standard: `createdAt DateTime @default(now()) @map("created_at") @db.Timestamptz(6)` and `updatedAt DateTime @updatedAt @map("updated_at") @db.Timestamptz(6)`.
   - Append-Only: `patient_merge_history` and `audit_log` do not contain `updated_at`.
3. **Monetary Values**: Stored as `Decimal(10,2)` with an ISO-4217 currency column defaulting to `"PKR"`.
4. **Standard Medical Codes**: Stored as strings with accompanying display labels:
   - LOINC: Observations and psychometric questionnaires.
   - ICD-10: Clinical conditions and diagnoses.
   - UCUM: Units of measure.
5. **Clinical Provenance**: Every clinical record includes `fhirId String?` (external system ID) and `sourceSystem String?`.
6. **Data Privacy**: CNIC is **never** stored in plain text. Primary storage utilizes authenticated AES-256-GCM reversible encryption (`patient_identifiers.value`), with a separate deterministic HMAC-SHA256 fingerprint (`patient_identifiers.lookup_hash`) for indexed lookups and MPI deduplication.
7. **Foreign Key Deletion**: Default `onDelete: Restrict`. `Cascade` is permitted only on token tables (`refresh_tokens`, `verification_codes`, `device_tokens`), `goals` (under `care_plans`), `patient_embeddings` (under `consents`), and `extraction_queue`.

---

## 7. How to Add a New Table

When adding a new entity to the schema:
1. Define the model in `prisma/schema.prisma` using PascalCase for the model, `@@map("snake_case_plural")` for the table, and `@map("snake_case")` for all fields.
2. If patient-scoped, include `patientId String @map("patient_id") @db.Uuid`.
3. If organization-scoped, include `organizationId String @map("organization_id") @db.Uuid`.
4. Add composite indexes `@@index([patientId, createdAt(sort: Desc)])` or relevant date fields.
5. Run formatting and validation:
   ```bash
   npx prisma format
   npx prisma validate
   ```
6. Generate a migration with `--create-only`:
   ```bash
   npx prisma migrate dev --create-only --name add_new_table_name
   ```
7. If the table contains patient or tenant data, append RLS statements to the migration:
   ```sql
   ALTER TABLE new_table ENABLE ROW LEVEL SECURITY;
   ALTER TABLE new_table FORCE ROW LEVEL SECURITY;

   CREATE POLICY new_table_select_policy ON new_table FOR SELECT
     USING (organization_id = app_org_id() OR patient_id = app_patient_id() OR patient_id = ANY(app_authorized_patient_ids()) OR app_identity_correction());

   CREATE POLICY new_table_modify_policy ON new_table FOR ALL
     USING (organization_id = app_org_id() OR patient_id = app_patient_id() OR app_identity_correction())
     WITH CHECK (organization_id = app_org_id() OR patient_id = app_patient_id() OR app_identity_correction());
   ```
8. Apply the migration locally:
   ```bash
   npx prisma migrate deploy
   ```

---

## 8. Managing Migrations & Application Roles

### 8.1 Local Docker Environment
1. Start the database container:
   ```bash
   docker compose up -d postgres
   ```
2. Deploy pending migrations:
   ```bash
   npx prisma migrate deploy
   ```
3. Seed the local database:
   ```bash
   npm run prisma:seed
   ```

### 8.2 Production / Neon Setup
Because Neon superuser connections (`neondb_owner`) have `BYPASSRLS` privileges, application queries must connect using a dedicated non-bypass role:

1. **Create the Application Role**:
   Execute `prisma/sql/create_app_role.sql` using psql or the Neon SQL Console:
   ```bash
   psql "$DATABASE_URL_UNPOOLED" -f prisma/sql/create_app_role.sql
   ```
   *(Be sure to replace the placeholder password with a secure generated secret).*

2. **Run Migrations on Neon** (as `neondb_owner`):
   ```bash
   DATABASE_URL="$DATABASE_URL" DATABASE_URL_UNPOOLED="$DATABASE_URL_UNPOOLED" npx prisma migrate deploy
   ```

3. **Run Seed on Neon**:
   ```bash
   DATABASE_URL="$DATABASE_URL" DATABASE_URL_UNPOOLED="$DATABASE_URL_UNPOOLED" npm run prisma:seed
   ```

4. **Configure Runtime App Connection**:
   Set `DATABASE_URL_APP` in your deployment environment variables (e.g. Doppler, AWS, or Kubernetes):
   ```env
   DATABASE_URL_APP=postgresql://healthdastaan_app:<STRONG_PASSWORD>@ep-gentle-bread-b3ypkyol-pooler.c-4.ap-southeast-1.aws.neon.tech/neondb?sslmode=require
   ```

---

## 9. Deviations from Architecture Document v2.0

| Domain | Architecture Doc v2.0 | Implemented Schema | Rationale |
|---|---|---|---|
| `users` | Single `contact` column | Split `email` and `phone` | Permits independent verification tracking (`email_verified_at`, `phone_verified_at`) and distinct unique indexes. |
| `users` | Basic status | Lockout & MFA fields | Added `failed_login_count`, `locked_until`, `mfa_enabled`, `mfa_secret_encrypted` for enterprise authentication security. |
| `patients` | `name: string` | `given_name` & `family_name` | Direct mapping to FHIR `HumanName.given` and `HumanName.family`. |
| `patients` | Strict 1:1 user account | `user_id` is nullable | Allows hospital staff to onboard patients with MRNs before the patient registers a mobile app account. |
| `observations` | Single value column | `components JSONB` added | Required for compound vital signs such as blood pressure (systolic and diastolic pairs). |
| `consents` | Organization FK only | Polymorphic `grantee_id` & `grantee_type` | Allows patients to grant access directly to an individual doctor or an entire hospital system. |
| `medications` | Single combined table | Split into `medication_requests` & `medication_statements` | Clinician-prescribed orders and patient-reported medications have distinct FHIR lifecycles and validation rules. |
| Core Security & Governance | 36 tables | 44 tables (+8 added) | Introduced `refresh_tokens`, `verification_codes`, `identity_review_tasks`, `organization_members`, `practitioner_credentials`, `device_tokens`, `admin_profiles`, and `system_feature_flags`. |
| Mental Health | Unspecified chat column | No raw transcript column | Privacy protection: `ai_conversations` stores extracted `signals` JSON and clinical `summary` only. |
