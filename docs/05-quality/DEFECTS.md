# Defects & Cross-Stack Mismatch Ledger

> **Status:** Current · **Last updated:** 2026-12-05 · **Owner:** Abdul Rafay · **Source of truth for:** Team business decisions, cross-stack conflict resolutions, and Open / Closed defects across all four HealthDastaan repositories

Restructured from `docs/contracts/MISMATCH_REPORT.md` (P2–P4 audit baseline + P5–P8 stabilization verification).

---

## 1. Team Business Decisions & Conflict Resolutions (Authoritative)

Per [AGENTS.md](../../AGENTS.md), these decisions stand alongside `UNIFIED_SRS_v6.md` and `M1-M10_TEAM_REVIEW.md` as top-priority truth:

1. **CNIC Encryption & Lookup (`CONF-01` / `ADR-030` / `ADR-BE-013`)**: Pakistani CNIC values are stored using **both** authenticated AES-256-GCM encryption (`CNIC_ENCRYPTION_KEY` in `patient_identifiers.value`) for authorized masked display (`XXXXX-*******-X`) and deterministic HMAC-SHA256 (`CNIC_HMAC_SECRET` in `patient_identifiers.lookup_hash`) for indexed deduplication. Plaintext CNICs are never stored or logged.
2. **AI Raw Transcripts (`CONF-02` / `ADR-015`)**: `ai_conversations` omits raw chat transcripts and stores structured extracted `signals` JSON and clinical `summary` only (until any future consented transcript policy is signed off in `D04`).
3. **Patient Write Permissions (`CONF-03` / `UC-05`)**: Patients receive `403 Forbidden` on `POST/PATCH /v1/phr/encounters` and `POST/PATCH /v1/phr/medication-requests`. Clinicians/organizations write via `/v1/shared/patients/*` under active `write` consent.
4. **Practitioner Verification Contract (`CONF-04` / `UC-04`)**: Canonical endpoints are `POST /v1/admin/practitioners/:id/approve` and `POST /v1/admin/practitioners/:id/reject` (with mandatory reason). Legacy `PATCH .../verification` is deprecated (`S2-04`).
5. **OTP-First Registration & Solo Org Lifecycle (`CONF-05` / `UC-01`, `UC-03`)**: Public registration uses split routes (`/v1/auth/register/patient`, `/v1/auth/register/practitioner`) staged in `pending_registrations` before permanent `users`/`patients`/`practitioners` creation. Independent practitioner solo organizations remain `pending` until admin approval. Dual-role linking requires authenticated `POST /v1/auth/roles/practitioner`.
6. **Canonical Role Enums (`CONF-06`)**: Top-level `UserRole` values are `patient`, `practitioner`, `org_staff`, `admin` (plus `AdminRole` and `org_<OrgStaffRole>`). Legacy strings (`doctor`, `nurse`, `facility_admin`, `hospital_admin`, `org_owner` as top-level `UserRole`) are retired.
7. **Synthetic-Only Pre-Release Scope (`CONF-07` / `D06`, `D12`)**: All current environments use synthetic data only. Claims of `"Production-Ready"` are prohibited until `S2-01` (Admin MFA) and remaining release gates (`G3`–`G5`) pass.
8. **Unresolved SRS / Module Policy Decisions (`D01–D12`, `M1-G01..M10-G07`)**: Tracked in `UNIFIED_SRS_v6.md` §8.2 and `M1-M10_TEAM_REVIEW.md` §8 for team sign-off prior to any real-patient data rollout.

---

## 2. Open Defects

| ID | Severity | Repo | File | Use Case | Status | Summary |
|---|---|---|---|---|---|---|
| **`S2-01`** | **Critical** | `healthdastaanbackend`, `healthdastaanadmin` | `src/modules/auth/auth.service.ts:470`, `admin/app/login/page.tsx` | `UC-02` (Step 5), `UC-M1-19`, `FR-097` | **Open (Release Blocker)** | Admin login enforces password-only auth without TOTP MFA (`users.mfa_enabled` / `mfa_secret_encrypted` unused); `/v1/admin/*` and `/v1/identity/*` lack `mfaVerified=true` gate. |
| **`S2-02`** | **Critical** | `healthdastaanbackend` | `src/modules/phr/phr.service.ts` | `UC-05`, `BR-M4-01` | **Open** | Patient-role creates in `PhrService` still accept `dto.organizationId` instead of forcing `SYSTEM_ORGANIZATION_ID`. |
| **`S2-03`** | **High** | `healthdastaanbackend` | `src/modules/auth/auth.service.ts`, `test/uc01-uc05.e2e-spec.ts:460` | `UC-01` (Reject 4) | **Open** | Concurrent registrations with identical CNIC can return `400` or `409` instead of deterministically returning `409 CONFLICT`. |
| **`S2-04`** | **Medium** | `healthdastaanbackend` | `src/modules/admin/admin.controller.ts:355` | `UC-04` | **Open** | Deprecated `PATCH /v1/admin/practitioners/:id/verification` remains mounted alongside `POST .../approve` and `POST .../reject`. |
| **`S2-05`** | **High** | `healthdastaanbackend`, `healthdastaanweb`, `healthdastaanmobileapp` | `src/modules/practitioners/`, `src/modules/auth/` | `UC-03`, `UC-04` | **Open** | No practitioner credential file upload endpoint or limited `practitioner_application` session exists for pending/rejected practitioners. |
| **`S2-06`** | **High** | `healthdastaanbackend`, `healthdastaanweb` | `src/modules/organizations/organizations.service.ts:43-101` | `UC-M8-01`, `BR-M1-01` | **Open** | `registerOrganization` creates `Organization` (`pending`) and `User` (`pending_verification`) before OTP verification instead of staging in `pending_registrations`. |
| **`S2-07`** | **Medium** | `healthdastaanbackend`, `healthdastaanmobileapp` | `src/modules/phr/dto/create-allergy.dto.ts`, `create-observation.dto.ts` | `UC-05`, `M4-G01` | **Open** | Patient `CreateAllergyDto` lacks `category`/`type`/`criticality`/`verificationStatus`; `CreateObservationDto` lacks LOINC `codeSystem` & UCUM `unitCode` validation. |
| **`S2-08`** | **High** | `healthdastaanbackend` | `src/database/prisma.service.ts:31-35` | `NFR-01`..`30` | **Open** | When `NODE_ENV=production` and `DATABASE_URL_APP` is missing, `PrismaService` logs a warning and falls back to `DATABASE_URL` instead of failing closed. |
| **`S2-09`** | **High** | `healthdastaanmobileapp` | `lib/features/phr/presentation/documents/upload_document_screen.dart:24-31` | `UC-05`, `M6` | **Open** | Mobile document upload sends hardcoded dummy `%PDF-1.5` bytes instead of a picked file. |
| **`S2-10`** | **High** | `healthdastaanmobileapp` | `lib/core/config/app_config.dart:18`, `lib/core/storage/secure_storage_service.dart:17-20` | `UC-02`, `UC-11`, `NFR-19` | **Open** | Dev/staging config falls back to production API URL, FHIR view has clipboard copy action, and `AndroidOptions(encryptedSharedPreferences: true)` is not configured. |
| **`S2-11`** | **Medium** | `healthdastaanweb` | `src/app/org/reports/page.tsx`, `org/settings/page.tsx`, `ContactInquiryForm.tsx`, `doctor/page.tsx` | `UC-08`, `UC-09` | **Open** | Static placeholder figures on `/org/reports`, `/org/settings`, `/doctor`, and simulated contact submission. |
| **`S2-12`** | **Medium** | `healthdastaanadmin` | `app/page.tsx`, `services/*Service.ts`, `components/layout/Sidebar.tsx` | `UC-04`, `UC-M9` | **Open** | Admin dashboard counts only first page; several services swallow API errors as empty lists; compliance admin sees Identity sidebar link despite `403`. |
| **`DEF-HIGH-25`** | **High** | `healthdastaanbackend` | `src/modules/identity/identity.service.ts`, `identity.repository.ts` | `UC-M3-05`..`08` | **Open** | `reassignClinicalRecords` omits 5 patient tables (`fhir_resources`, `recommendation_feedback`, `patient_embeddings`, `extraction_queue`, `ratings`); `undoMerge` omits `lookupHash` on restored identifiers. |
| **`DEF-MED-15`** | **Medium** | `healthdastaanbackend` | `src/modules/feature-flags/feature-flags.service.ts:144-160` | `UC-M9-13`, `BR-M9-09` | **Open** | `setFlagStatus` lacks safeguard preventing disabling critical safety/consent flags; missing flag rows default open (`isEnabled: true`). |
| **`DEF-M5-ING`** | **Medium** | `healthdastaanbackend` | `src/modules/fhir/` | `UC-M5-01`..`09` | **Deferred (FYP-II)** | Inbound external FHIR Bundle ingestion (`POST /v1/fhir`) and `IdempotencyKey` middleware are not yet implemented. |
| **`DEF-M7-00`** | **Medium** | `healthdastaanbackend`, `healthdastaanweb`, `healthdastaanmobileapp` | `src/modules/appointments/appointments.controller.ts` | `UC-M7-01`..`16` | **Planned (`M7-1`)** | Appointments module is an unbuilt stub (`0` routes); scheduled for `M7-1`..`M7-4`. |

---

## 3. Closed Defects (Resolved in P2–P8 Stabilization, 2026-12-04 to 2026-12-05)

| ID | Severity | Repo(s) | Use Case | Resolution Summary |
|---|---|---|---|---|
| **`DEF-CRIT-02`** | Critical | `healthdastaanbackend` | `UC-01`, `UC-03` | Implemented OTP-first `pending_registrations` staging, advisory lock claim in `verifyOtp`, `POST /v1/auth/resend-otp`, CNIC login, `POST /v1/auth/roles/practitioner`, and `POST /v1/auth/switch-role` (`689c843`). |
| **`DEF-CRIT-03`** | Critical | `healthdastaanweb`, `healthdastaanadmin` | `UC-02`, `NFR-19` | Migrated browser authentication from `localStorage`/`sessionStorage`/JS cookies to Next.js server-side BFF `HttpOnly; Secure; SameSite` cookies with allowlisted `/api/proxy/[...path]` (`bc715dc`, `9652f75`). |
| **`DEF-CRIT-04`** | Critical | `healthdastaanbackend` | `UC-03`, `UC-04` | Blocked pending/rejected practitioner login (`403 PRACTITIONER_NOT_APPROVED`, no tokens), dropped `practitioners.verified`, added `JwtStrategy` session `fid` check & live DB role/status evaluation (`689c843`). |
| **`DEF-CRIT-05`** | Critical | `healthdastaanbackend` | `UC-05` | Added `@Roles('patient')` on PHR self routes and restricted `POST/PATCH` encounters and medication-requests to `@Roles('practitioner', 'org_staff')` (`689c843`). |
| **`DEF-CRIT-07`** | Critical | `healthdastaanbackend` | `UC-06`, `UC-10` | Replaced fail-open `ELSE true` / `WITH CHECK (true)` RLS policies on `consents` and `audit_log` with fail-closed policies; enabled `FORCE ROW LEVEL SECURITY` on `patients` and `patient_identifiers` (`a14753a`). |
| **`DEF-CRIT-08`** | Critical | `healthdastaanbackend`, `healthdastaanmobileapp` | `UC-06`, `UC-07`, `UC-10` | Added `ConsentAccessType` (`read`/`write`), removed duplicate `/v1/consents/access-log/me` (`GET /v1/access-log/me` canonical), fixed mobile `/v1/v1/` double prefix (`a14753a`, `e4da815`). |
| **`DEF-CRIT-09`** | Critical | `healthdastaanbackend`, `healthdastaanweb` | `UC-08`, `UC-09` | Added `SharedModule` (`/v1/shared/patients/*` 9 endpoints) with `read`/`write` consent enforcement, `RECORD_CREATED_BY_ORG` audit, and migrated Web `/doctor` & `/org` portals (`7d035d9`, `bc715dc`). |
| **`DEF-HIGH-06`** | High | `healthdastaanweb`, `healthdastaanadmin` | `UC-02`, `UC-04` | Removed deleted `.verified` field checks and fail-open `org_staff` guard on pending organizations (`bc715dc`, `9652f75`). |
| **`DEF-HIGH-09`** | High | `healthdastaanbackend`, `healthdastaanweb` | `UC-03` | Added `GET/PATCH /v1/practitioners/me` (rejecting locked credential fields via `ValidationPipe`) and `/v1/directory/practitioners*` (`7d035d9`, `bc715dc`). |
| **`DEF-HIGH-11`** | High | `healthdastaanbackend`, `healthdastaanadmin` | `UC-04` | Added atomic `POST /v1/admin/practitioners/:id/approve` and `reject` + backend R2 credential stream proxy; removed invented UI defaults in `healthdastaanadmin` (`689c843`, `9652f75`). |
| **`DEF-HIGH-15`** | High | `healthdastaanbackend` | `UC-11` | Removed public `POST /v1/fhir/patients/:id/sync`; implemented `fhir_sync_outbox` auto-queue (`OutboxUtil`) + background worker (`processOutboxBatch`), `GET /v1/fhir/me/$everything`, and admin-only `/v1/fhir/health` (`7d035d9`). |
| **`DEF-HIGH-23`** | High | `healthdastaanadmin` | `UC-M8`, `UC-M9` | Removed unsupported `?type=` query parameter on `/admin/organizations` and invalid `severity`/`status`/non-UUID `actorUserId` on `/admin/audit-logs` (`9652f75`). |
| **`DEF-M1-CLIENT`** | High | `healthdastaanbackend` | `UC-M8` | Fixed `JwtStrategy.validate` to support `payload.type === 'client_credentials'` tokens (`7d035d9`). |
| **`DEF-M4-ICE`** | High | `healthdastaanbackend`, `healthdastaanmobileapp` | `UC-12` | Added `patient_contacts` table, `/v1/phr/me/contacts` CRUD, `PatientMapper` `Patient.contact`, and mobile `EmergencyContactsScreen` (`a14753a`, `7d035d9`, `e4da815`). |
| **`DEF-U03-RTL`** | Medium | `healthdastaanweb`, `healthdastaanmobileapp` | `U03`, `NFR-11` | Wired English/Urdu RTL switching in Web and `app_ur.arb` in Mobile (`bc715dc`, `e4da815`). |

## 4. Documentation defects resolved on 2026-12-05

| ID | Affected repositories | Resolution |
| --- | --- | --- |
| `DOC-01` | All four | Repaired broken links caused by moved documentation, workstation-local file paths and invalid module heading anchors. Added an offline CI link gate. |
| `DOC-02` | Backend | Restored eight missing SRS figures from the matching v6 review document, preserving their existing paths and captions. |
| `DOC-03` | Backend, Web, Admin, Mobile | Isolated CI API endpoints, corrected client formatting failures and aligned the Android and staging workflow checks. |
