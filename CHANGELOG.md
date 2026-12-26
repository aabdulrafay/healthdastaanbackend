# Changelog

> **Status:** Current · **Last updated:** 2026-12-24 · **Owner:** Abdul Rafay · **Source of truth for:** Chronological backend stabilization and documentation hub changes

## Phase 2 UX refinement

Documented client registration type alignment and shared theme verification. No backend runtime changes.

All notable changes to `healthdastaanbackend` are documented in this file following the [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) format.

---

## [Unreleased]

### Added

- Closed final FYP-I requirements (`R1`–`R7`) and S1/S2 security review (`migration 20261226000000_fyp1_final_r1_r7_fields`):
  - `R1` (`FR-007`): Server-calculated BMI (`kg/m^2`) and WHO category in `GET /v1/phr/observations/latest`.
  - `R2` (`FR-014`): Emergency ICE Card endpoints (`GET/PATCH /v1/phr/me/ice-card`) with configurable section visibility.
  - `R3` (`FR-044`): Practitioner affiliation request, org accept/decline, and leave workflow (`/v1/practitioners/me/affiliations*`, `/v1/organizations/me/affiliations*`).
  - `R4` (`FR-061`): Consent-gated organization clinical document upload (`POST /v1/shared/patients/:patientId/documents`) with R2 storage, `front_desk` block, and HAPI `DocumentReference` outbox sync.
  - `R5` (`FR-067`): Front-desk clinic slot creation and withdrawal (`POST /v1/organizations/me/slots`, `DELETE /v1/organizations/me/slots/:id`).
  - `R6` (`FR-069`): Appointment `Arrived` (`POST /v1/appointments/:id/arrive`), `No-show` (`POST /v1/appointments/:id/no-show`), and `arrived -> completed` transitions.
  - `R7` (`FR-080`): Platform admin API client suspend/restore (`PATCH /v1/admin/api-clients/:id/suspend|restore`) with immediate `403 API_CLIENT_SUSPENDED` token invalidation.
  - Added `docs/acceptance/FYP1_ACCEPTANCE.md` and `docs/fyp1/*` evidence pack.

- Closed FYP-I gaps G1–G6:
  - Added organization staff & affiliation management (`/v1/organizations/me`, `/members`, `/practitioners` with `owner`, `admin`, `front_desk`, `practitioner`, `staff` roles), departments & services (`/v1/organizations/me/departments`, `/services`), and doctor-owned clinics (`/v1/practitioners/me/clinics`) via additive migration `20261225105500_org_staff_departments_clinics`.
  - Added front-desk clinic scheduling (`GET /v1/organizations/me/slots`, `GET/POST /v1/organizations/me/appointments`, `POST /v1/appointments/:id/reschedule`) while blocking `front_desk` from shared clinical records and FHIR bundles.
  - Added external FHIR R4 API client secret rotation (`POST /v1/organizations/me/api-clients/:id/rotate`), rate-limited OAuth2 `client_credentials` token issuance, `ScopesGuard` (`INSUFFICIENT_SCOPE`), and `POST /v1/fhir/:resourceType` ingestion with `OperationOutcome` validation (`FHIR_VALIDATION_ERROR`), active-consent enforcement, and HAPI outbox queuing.
  - Added `docs/demo/external-fhir/` (`demo.sh` + Postman collection) and `docs/demo/fhir-sync.md` outbox sync proof.

- Standardized pagination across all list endpoints (`src/common/dto/pagination.dto.ts`) with default `limit=20`, max `100`, `400 PAGINATION_LIMIT_EXCEEDED` in English/Urdu, stable `id` tie-breaking, page-based pagination on `/v1/admin/admins`, `/v1/admin/profile-change-requests`, `/v1/me/profile-change-requests`, `/v1/organizations/me/api-clients`, `/v1/shared/patients`, `/v1/shared/patients/:id/*`, `/v1/directory/practitioners/available-now`, `/v1/phr/record-correction-requests`, `/v1/phr/records/:recordType/:id/history`, and `/v1/phr/me/medication-statements/:id/doses`, plus cursor pagination on `/v1/admin/audit-logs`, `/v1/access-log/me`, `/v1/consultation-requests/me`, `/v1/practitioners/me/consultation-requests`, `/v1/appointment-requests/me`, and `/v1/practitioners/me/appointment-requests`.

- Added Part C (G4 & G6): practitioner online/offline/busy availability (`GET/PATCH /v1/practitioners/me/availability`, `POST /v1/practitioners/me/heartbeat`, `GET /v1/directory/practitioners/available-now`), lazy 10-min heartbeat & 30-min busy auto-offline, auto-offline on sign-out and patient-mode switch, instant consultation requests (`/v1/consultation-requests`, `/v1/practitioners/me/consultation-requests`) with atomic lock, Jitsi link generation, and `instant_consultation` feature flag, plus slotless appointment time requests (`/v1/appointment-requests`, `/v1/practitioners/me/appointment-requests`) with 2-hour lead time and proposal flow.

- Added `GET /v1/phr/observations/latest` returning the latest active observation per vital sign LOINC code, plus `ai_assistant_preview` feature flag (enabled by default in non-production) and `valueNumeric ?? value` / glucose (`2339-0`) validation support in `vital-observation.util.ts`.
- Added `GET /v1/admin/reference/practitioner-categories` (all admin roles) and `PATCH /v1/admin/reference/practitioner-categories/:code/active` (`super_admin` with required audited reason) plus `PRACTITIONER_CATEGORY_INACTIVE` error code (`ERROR_CATALOGUE.md`, `error-codes.json`).
- Added ADR-041 (`docs/07-decisions/DECISIONS.md`) for launching with three active mental-health practitioner categories (`psychiatrist`, `clinical_psychologist`, `counselor`) and keeping all other categories inactive in `prisma/seed.ts`.
- Added patient-only `POST /v1/phr/me/medication-statements/:id/doses` and `GET /v1/phr/me/medication-statements/:id/doses` (`FR-022`) with 7-day and 30-day adherence summary, unit/E2E tests, and OpenAPI/API catalogue updates.

### Fixed

- Upgraded Alpine packages in `Dockerfile` (`apk update && apk upgrade --no-cache`) to clear container base-image vulnerabilities.
- Included `adminProfile.fullName` and `adminProfile` summary in `/v1/auth/me` (`AuthService.getUserFullName` and `UserProfileSummaryDto`) so admin portal displays and edits administrator names.
- Added idempotent practitioner category, qualification, and specialization seeding to `prisma/seed.ts`.
- Stabilized `identity.e2e-spec.ts` outbox assertions and `uc07-uc12.e2e-spec.ts` shared-document streaming S3 test stub.
- Ran the admin practitioner read under admin RLS context so approval can see submitted qualifications and specializations.
- Set system RLS context when an existing patient adds the practitioner role with reference codes.
- Updated DB E2E tests for B6 approval, locked-field, CNIC masking, signed download, feature-flag and public reference rules, and listed the payment routes in the API catalogue.
- Updated seed and E2E test fixtures to satisfy PMDC registration format, passport issuing country, organization mobile number, person name, and vital pulse unit validation rules.
- Included the shared API error catalogue in the backend Docker build context.
- Accepted stored UCUM Celsius when editing or soft-removing a temperature observation.
- Enforced mapped practitioner reference completeness, preserved recorded qualification years on profile changes, and returned the shared PMDC validation error for invalid registration changes.
- Corrected the correction-request API inventory and packaged the additive B6 migrations, legacy preflight and recovery notes for approval.

### Security

- Added cross-repository security scan report in [SECURITY_SCAN_2026-12-16.md](docs/05-quality/reports/SECURITY_SCAN_2026-12-16.md), updated `SECURITY.md` with Vercel edge header and Android keystore details, closed `CI-02` in `DEFECTS.md`, and logged `DEF-SEC-LOCAL-DOCKER` and `DEF-SEC-MOBILE-RELEASE`.
- Restricted CORS to explicitly configured origins, disabled production Swagger, pinned JWT signing and verification to HS256, and added body size limits.
- Added request and business abuse limits for sensitive operations and serialized overlapping consent checks.
- Used short-lived backend-only signed object downloads, bounded provider requests and removed sensitive values from affected logs.
- Recorded isolated verification and the pending PostgreSQL and private bucket checks in the B4 security review.

### Added
- Completed technical UI/code walkthrough of Tasks 1–7 in [WALKTHROUGH_2026-12-15.md](docs/05-quality/usability/WALKTHROUGH_2026-12-15.md) and logged four architectural/backend-dependent FYP-II items (`DEF-FYP2-USAB-01`..`04`) in `docs/05-quality/DEFECTS.md`.
- Added moderated usability test protocol in [USABILITY_TEST_PLAN.md](docs/05-quality/usability/USABILITY_TEST_PLAN.md) and participant results template in [RESULTS_2026-12-16.md](docs/05-quality/usability/RESULTS_2026-12-16.md).
- Recorded U1 WCAG 2.2 AA contrast pairings in `docs/02-architecture/design-tokens.json` and `DESIGN_SYSTEM.md`, formalized U-20 brand-asset placement rules, added [UX heuristic review](docs/05-quality/reports/UX_HEURISTIC_REVIEW_2026-12-15.md) with BEFORE/AFTER screenshots in `docs/05-quality/reports/ui-review/u1/`, and updated `DEFECTS.md` and `REFINEMENT_PLAN_2026-12-18.md`.
- Added Git hooks in `.githooks/`, hook setup scripts and the Commit Policy workflow, which reject automatic tool attribution, tool co-author trailers and unknown identities in new commits.
- Turned off automatic commit attribution in the shared editor and assistant settings, and pointed the assistant instruction files to `AGENTS.md`.

- Added CR-02-07 test-mode appointment checkout, clinic payment recording, expiring slot holds, verified mock webhooks, refunds and audited payment access.
- Added reviewable payment migration SQL, recovery guidance and ADR-038. Migration execution awaits approval.

- Added server-enforced administrator and portal session limits, audited session controls, an administrator sign-in email after MFA and a public feature availability endpoint.
- Added the CR-02-04 additive session SQL with a legacy-family backfill and recovery note. The migration awaits approval.
- Updated the bilingual error catalogue, standardized empty pagination for U-25, preserved existing v1 response shapes and masked all HTTP 500 details behind a request ID.

- Completed the backend CR-02-09..13 work: practitioner DOB and qualification-year validation, registration/approval category and PMDC evidence checks, manual PMDC register-check endpoint, capability enforcement on clinical writes, identity-type masking and audited reveal, provider correction requests with author review and version history, and locked-field change requests with reviewer workflow.
- Added additive migration review SQL with CHECK constraints, qualification-age triggers, fail-closed RLS policies and preflight queries; no database was changed.
- Added requirement-specific tests for capability denial/success, super-admin-only capability updates, identity masking/reveal/audit/throttling, entered-in-error FHIR mapping, document-title correction, correction requests, locked fields and zero-trust route samples.
- Added masked CNIC/passport values to authenticated profile summaries and expanded unit coverage for password-confirmed, audited identity reveal.
- Added shared validation rules and bilingual error-catalogue entries for implemented identity, contact, fee, vital-sign, and record-lifecycle validation.
- Added patient-entered document edit-window checks, version snapshots, soft removal as `entered-in-error`, and owner/consent-gated record history groundwork.
- Kept practitioner-category, qualification, specialization, and capability mappings as unseeded proposals pending review.
- Recorded the Authorship guidance and standardized pull request template.
- **CR-02 account rules (approved by the supervisor 2026-12-09)**:
  - Added dual phone/email OTP staging and signed-in contact verification, registration duplicate checks with privacy-safe error codes and hashed rate-limit buckets, role-specific profile status/guards, and administrator full-name storage and audit display.
  - Added four additive Prisma migrations for dual-channel challenges, nullable admin names, registration limits, and pending contact changes. SQL is not applied; review and approve it before any Neon development-branch migration.
  - Updated SRS proposal notes, use cases, auth/API/error contracts, OpenAPI source DTOs, data dictionary, database guide, ADR-033, and traceability documentation.
  - Updated E2E fixtures for channel-specific OTP verification and field-specific duplicate responses. Added a 2026-12-09 verification report; database-backed E2E remains blocked pending confirmation of an isolated database.
  - Fixed OpenAPI export startup so configured test secrets are set before loading the application module; regenerated the OpenAPI contract using an unreachable loopback database endpoint.
- Added refinement-phase rules, the `CLAUDE.md` pointer, and the 25 December refinement plan; recorded the 2026-12-08 cross-repository lint, type-check, test, analyzer, and build results in the quality reports.
- **M7-1 Appointments Scheduling & Lifecycle (`feat/m7-1-appointments`, `UC-13..UC-18`)**:
  - Added Prisma migration `20261207191500_m7_1_appointments` (`FeeBand` enum, `practitioner_roles.fee_night_amount`, `availability_slots.slot_type`/`meeting_link` with fail-closed RLS, `appointments` fee snapshot + cancellation/completion columns with `app_practitioner_id()` RLS, and `encounters_appointment_id_uidx`).
  - Implemented `AppointmentsModule` endpoints guarded by `@RequireFeatureFlag('appointments')`: `POST/GET/DELETE /v1/practitioners/me/slots`, `GET /v1/practitioners/me/appointments`, `GET /v1/directory/practitioners/:id/slots`, `POST /v1/appointments`, `GET /v1/appointments/me`, `POST /v1/appointments/:id/cancel`, and `POST /v1/appointments/:id/complete` (creates finished `Encounter` + queues `fhir_sync_outbox`), plus `feeNightAmount` on `PATCH /v1/practitioners/me` and `Asia/Karachi` `22:00–06:00` day/night fee computation.
  - Added `SLOT_OVERLAP`, `SLOT_ALREADY_BOOKED`, `APPOINTMENT_NOT_CANCELLABLE`, and `APPOINTMENT_NOT_COMPLETABLE` to `ERROR_CATALOGUE.md` / `error-codes.json` / `GlobalExceptionFilter`, regenerated `docs/03-api/openapi.json`, created `docs/03-api/guides/APPOINTMENTS.md`, and updated `USE_CASES.md`, `API_CATALOGUE.md`, `DATA_DICTIONARY.md`, `DATABASE.md`, and `REQUIREMENTS_TRACEABILITY_MATRIX.md`.
- **Temporary Console OTP Testing Mode (`ADR-032`, `rafay/otp-console`)**: Added `OTP_CONSOLE_ENABLED` (default `"false"`) and `OTP_CONSOLE_UNTIL` (optional ISO cutoff date) via Zod env validation, `ConfigService`, `NotificationsService`, and `MailService` so simulated SMS/email OTP codes print only to the server console during Gate G3 testing without ever appearing in API responses, DB rows, or audit logs.

### Changed
- Recorded the 2026-12-10 consolidated local verification: 46 unit suites / 407 tests PASS; type-check, lint, build, Prisma validation, OpenAPI export, JSON parsing, and the npm high/critical audit threshold PASS. Database-backed E2E, migration, seed, Docker/Trivy, gitleaks, Lychee and hosted checks remain blocked or unverified locally.
- Updated API catalogue/OpenAPI, validation rules, error catalogue, data dictionary, database guide, use cases, FHIR guide, ADR-034..036, traceability matrix and progress report. Clinical category mappings stay unseeded proposals pending separate approval.
- Centralized practitioner reference and vital-range proposals in `src/config/domain-proposals.ts`; the configured hard vital rejection bounds remain active, while unapproved category mappings remain unseeded and unenforced.
- Recorded the 2026-12-08 cross-repo verification and Gate G4 assessment in `docs/05-quality/reports/TEST_REPORT_2026-12-07.md`, updated UC-13..UC-18 RTM statuses to actual appointment DB E2E PASS evidence, and closed the obsolete M7 stub defect. Gate G4 remains NO pending live mobile/web walkthrough, real HAPI R4, real storage, Android/device, live UC-01..UC-12 regression, and host-bound E2E resolution.
- Recorded the partial U4 browser review and remaining cross-client verification gaps.
- Reconciled `docs/05-quality/reports/TEST_REPORT_2026-12-06.md`, `TEST_REPORT_2026-12-07.md`, `DEFECTS.md`, `REQUIREMENTS_TRACEABILITY_MATRIX.md`, and `docs/README.md` against the verified `development` commits (`bc2557a`, `0cc71b9`, `3c74ae1`, `d2c8d54`: `883` automated tests, loopback `UC-01..UC-12`, live `TEST_ADMIN_LIVE=1` MFA, and explicit environment/device Gate G3 blockers).

### Fixed
- Fixed short passport masking so a malformed identifier is fully masked, and fixed Condition FHIR mapping so `entered_in_error` becomes the valid `entered-in-error` code with clinical status and abatement omitted.
- Corrected auth verification transactions to use `$executeRaw` for PostgreSQL `pg_advisory_xact_lock` calls. Fixed profile-guard ordering so authentication and role checks run first, and completed profile/outbox test fixtures. CI run `48239769335` passes lint, 38 unit suites / 334 tests, migrations, seed, build, OpenAPI verification, and all 16 E2E suites / 268 tests. The Docker Build Check, Documentation, and AI Service CI workflows also pass.
- Added the patient-scoped Book of Life timeline across seven clinical record types (DEF-HIGH-14).
- Protected login and consent withdrawal from disablement, rejected unapproved flags, and documented authoritative flag metadata and audited updates (DEF-MED-15).
- Patched the AI service Debian runtime OpenSSL and zstd packages (CI-03).
- Added `libc-bin` and `libc6` to the AI service Debian security-package upgrade after main-branch Trivy run `48270051976` detected `CVE-2026-136270`; all PR #41 checks, including Trivy run `48271152949`, pass. The fix awaits merge before main is updated.
- **Dependency Vulnerabilities & Security Workflow Hardening (`CI-02` / `CI-03`, `fix/ci-02-03-security-deps`)**:
  - Upgraded `zod` (`^4.6.7`, updated `ZodError.issues` in `src/config/env.validation.ts`), aligned `prisma`/`@prisma/client` (`6.12.0`), and applied targeted npm `overrides` (`body-parser`, `multer`, `js-yaml`, `lodash`, `picomatch`, `tmp`, `glob`) without major NestJS upgrades — eliminating all `16` High/Critical advisories (`npm audit --audit-level=high` exits `0`).
  - Hardened `.github/workflows/container-scan.yml` (pinned `trivy-action` SHA `v0.36.0`, blocking `exit-code: '1'`, added `ai-service/Dockerfile` scan), raised `.github/workflows/dependency-audit.yml` to `--audit-level=high`, removed dead `develop` branch triggers, and stripped unused global `npm`/`corepack` from `Dockerfile` runtime stage (`./node_modules/.bin/prisma`).
- **Clinical Document Proxy Streaming & Viewers (`DEF-HIGH-31`, `fix/def-high-31-document-viewer`)**:
  - Added `GET /v1/phr/documents/:id/download` (+ `/v1/phr/me/documents/:id/download` alias) and consent-gated `GET /v1/shared/patients/:patientId/documents/:documentId/download` using shared hardened S3/R2 binary streaming (`Cache-Control: private, no-store`, `X-Content-Type-Options: nosniff`, sanitized `Content-Disposition`, MIME whitelist, `403`/`404`/`503` handling, pre-disclosure consent recheck, and immutable audit logging).
  - Removed raw storage `fileKey` from patient & shared `DocumentReference` API responses and attached authoritative backend-proxy `downloadUrl` paths (`BR-M6-02`).
- **Identity Merge Completeness & FHIR Consistency (`DEF-HIGH-25`, `fix/def-high-25-identity-merge`)**:
  - Updated `IdentityRepository.reassignClinicalRecords` and `reverseClinicalRecords` to transfer and reverse `recommendationFeedback`, `rating`, `extractionQueue`, `patientEmbedding`, and non-`Patient` `fhirResource` rows while preserving immutable audit/history (`audit_log`, `patient_merge_history`, `identity_review_tasks`) and soft-marking `Patient`-typed `fhir_resources` during merge.
  - Eliminated silent exception swallowing in merge/undo clinical reassignment so database errors roll back atomically.
  - Fixed `IdentityService.undoMerge` to clear `target.userId` before restoring `source.userId` when `accountTransferred` is true (preventing `P2002` on `patients_user_id_key`).
  - Expanded `moveClinicalRecord` encounter cascades to `immunization`, `procedure`, and linked `extractionQueue` items (plus `rating` on `appointment` moves), and updated `OutboxUtil.queueFhirSyncInTx` conflict updates to rewrite `patient_id`/`organization_id` alongside enqueueing merge/undo/move FHIR re-syncs.
- **Backend CI & CD Role Provisioning (`fix/ci-psql-role-provisioning`)**:
  - Stripped Prisma's `?schema=public` query parameter from `DATABASE_URL_UNPOOLED` before invoking `psql` in `.github/workflows/backend-ci.yml` and `.github/workflows/deploy.yml` (`Provision Restricted NOBYPASSRLS Application Role`), resolving `psql: error: invalid URI query parameter: "schema"`.
  - Preserved `rls`, `db`, `hapi`, and `status` fields on `503 SERVICE_UNAVAILABLE` responses from `/v1/health/ready` in `GlobalExceptionFilter` so readiness checks report RLS compliance even when HAPI FHIR is offline in CI.

### Changed
- **S2-6 Cross-Repo Verification & Gate G3 Assessment (`docs/s2-6-verification`)**:
  - Updated `docs/05-quality/reports/TEST_REPORT_2026-12-06.md` with full isolated verification results across all 4 repositories (`838` automated tests, Android dev debug APK, live loopback `UC-01..UC-12` + `TEST_ADMIN_LIVE=1` MFA, and `29`-code error parity), separating confirmed coding defects from environment-dependent blockers.
  - Updated `docs/05-quality/DEFECTS.md`, `docs/05-quality/REQUIREMENTS_TRACEABILITY_MATRIX.md`, and `docs/README.md` (recording `S2-01` Admin MFA end-to-end pass, closing verified `S2-05..S2-21` client items, recording residual `DEF-HIGH-05` mobile `403` fallback, and retaining Gate G3 = `NO`).

### Fixed
- Made admin TOTP steps single-use across sign-in verification and recovery-code regeneration. Recovery-code rotation now commits the step claim and replacement hashes together. Documented MFA `429 RATE_LIMITED` retry timing in OpenAPI.
- Documented the existing organization registration `201` OTP challenge and added an optional routing destination to `WRONG_PORTAL` login denials after password and account-state checks for patient and platform admin accounts.
- Corrected the OpenAPI response variants for practitioner application access on login (`403`) and OTP verification (`200`), including the rejection reason when available. Added contract and response-envelope assertions.
- **Backend CI & Deployment Verification RLS Enforcement (`fix/s2-2-ci`)**:
  - Updated `.github/workflows/backend-ci.yml` and `.github/workflows/deploy.yml` (`verify-build`) to provision the restricted `healthdastaan_app` (`NOSUPERUSER`, `NOBYPASSRLS`) role via `prisma/sql/create_app_role.sql` after `prisma migrate deploy` and `prisma db seed`, assert `rolsuper|rolbypassrls = false|false`, point `DATABASE_URL_APP` to `healthdastaan_app`, and run E2E tests with `RUN_DB_TESTS=true` so all `254` E2E tests (including the `14` `database-rls.e2e-spec.ts` assertions) execute without skips.

### Changed
- **CI/CD Audit Documentation (`fix/s2-2-ci`)**:
  - Recorded remaining cross-repo CI/CD & dependency audit findings (`CI-01`..`CI-05`) in `docs/05-quality/DEFECTS.md` without modifying other repositories or production settings.
  - Updated `docs/06-operations/DEPLOYMENT.md`, `docs/05-quality/TEST_STRATEGY.md`, and `docs/README.md` (`Last updated: 2026-12-06`).
- Added documentation update rules, a pull request checklist, and offline Markdown link CI. Reconciled archived references and restored missing SRS figures.

### Changed
- Verified the documentation branch deployment checks and aligned CI with the documented test isolation and build configuration.
- **Documentation Hub Restructure (`docs/d2-backend`)**:
  - Reorganized `healthdastaanbackend/docs/` into the numbered hub layout (`00-project/` through `08-fyp/` + `archive/`) with `docs/README.md` index and "Where to find what" lookup.
  - Preserved canonical contracts (`UNIFIED_SRS_v6.md`, `M1-M10_TEAM_REVIEW.md`, `USE_CASES.md`, `API_CATALOGUE.md`, `DATA_DICTIONARY.md`, `REQUIREMENTS_TRACEABILITY_MATRIX.md`, `openapi.json`) and historical reports via `git mv`.
  - Restructured `MISMATCH_REPORT.md` into `docs/05-quality/DEFECTS.md` with authoritative team decisions, Open defects (`S2-01..S2-12`), and Closed defects.
  - Archived 17 superseded documents into `docs/archive/` with `ARCHIVED on 2026-12-05` headers.
  - Added fresh code-verified architecture (`SYSTEM.md`, `DATABASE.md`, `SECURITY.md`, `INTEROPERABILITY.md`, `DIAGRAMS.md`), API guides (`docs/03-api/README.md`, `docs/03-api/guides/*.md`), quality specs (`TEST_STRATEGY.md`, `VALIDATION_SPEC.md`), operations docs (`DEPLOYMENT.md`, `ENVIRONMENTS.md`, `RUNBOOK.md`), and newest-first reconciled `DECISIONS.md`.
  - Rewrote root `README.md`, `CONTRIBUTING.md`, and `AGENTS.md` to reference the new hub paths and verified codebase rules.
  - Updated `scripts/export-openapi.ts`, `test/zero-trust.e2e-spec.ts`, and `.github/workflows/backend-ci.yml` to use `docs/03-api/openapi.json` and `docs/03-api/API_CATALOGUE.md`.

---

## [2026-12-06] — S2-01..S2-08 Backend Hardening & Auth Flows Completion (`526c87b`)

### Added
- **`S2-01` (Admin TOTP MFA)**: Added `MfaChallenge` and `MfaRecoveryCode` models (`20261206120000_s2_2_mfa_and_application_sessions`), `/v1/auth/mfa/setup`, `setup/verify`, `challenge`, `recovery-codes/regenerate`, `POST /v1/admin/admins/:id/mfa/reset`, AES-256-GCM secret encryption (`encryptSecret`/`decryptSecret`), step replay tracking, challenge rate limiting, `MfaVerifiedGuard` across `/v1/admin/*` and `/v1/identity/*`, and `test/helpers/mfa.helper.ts`.
- **`S2-05` (Practitioner Application Session & Credentials)**: Added `ApplicationSession` model, `@AllowApplicationSession()`, limited `applicationToken`, `GET /v1/practitioners/me/application`, multipart `POST /v1/practitioners/me/credentials`, `DELETE /v1/practitioners/me/credentials/:id`, and `POST /v1/practitioners/me/application/resubmit`.
- **`S2-04`**: Added explicit audited `POST /v1/admin/practitioners/:id/revoke`.
- **Tests & Error Catalogue Consistency**: Added `src/common/filters/error-catalogue.spec.ts` verifying every `errorCode` in `src/` exists in `docs/03-api/error-codes.json` and `test/s2-2-security.e2e-spec.ts`.

### Changed & Fixed
- **`S2-02`**: Removed `organizationId` from patient PHR create DTOs and hardcoded `SYSTEM_ORGANIZATION_ID` in `PhrService`, while permitting `hospital_mrn` identifiers for active verified hospitals stored `unverified`.
- **`S2-03` & `S2-06`**: Deterministic `409 CONFLICT` under concurrent CNIC registrations and migrated `POST /v1/organizations/register` to OTP-first `pending_registrations` staging.
- **`S2-07`**: Enforced `AllergyCategory`, `AllergyType`, `AllergyCriticality`, `AllergyVerificationStatus`, LOINC `codeSystem` (`http://loinc.org`), and UCUM `unitCode` allowlist; updated `AllergyIntoleranceMapper`.
- **`S2-08`**: Refused production startup when `DATABASE_URL_APP` is unset or connected DB role is superuser or has `BYPASSRLS`; reported live `rls` status on `GET /v1/health/ready`.
- **Auth Flow Alignments (`S2-13`..`S2-22`) & `ERROR_CATALOGUE`**: Mandatory patient phone/DOB/gender, SMS OTP hook without logging OTPs, 60s resend cooldown (`RATE_LIMITED`), password-first state checks, server `portal` validation (`WRONG_PORTAL`), expired-access/application logout, verified recovery channels & atomic reset, mandatory `fid` on human JWTs, and exported updated `docs/03-api/openapi.json`.

### Removed
- **`S2-04`**: Removed deprecated `PATCH /v1/admin/practitioners/:id/verification` after confirming zero client callers across Web, Admin, and Mobile repositories.

---

## [2026-12-05] — Stabilization Verification, Start Path & CI Fixes

### Fixed
- **`e91a01f`**: Fixed remaining E2E test setup (`SYSTEM_ORGANIZATION_ID` upsert in `zero-trust.e2e-spec.ts`) and added `TEST_REPORT_2026-12-05.md` and updated `REQUIREMENTS_TRACEABILITY_MATRIX.md`.
- **`1810322`**: Fixed production start path (`dist/src/main.js`) in `package.json` / `Dockerfile` (#27).
- **`1313cf4`**: Fixed CI deploy `CNIC_ENCRYPTION_KEY`, dependency audit `cross-spawn` resolution, and zero-trust E2E `403`/`404` assertions.

---

## [2026-12-04] — P2–P5 Stabilization (Auth/RBAC, RLS Hardening, Shared APIs, FHIR Outbox, Contract Parity)

### Added
- **`8afc3e8` (P5)**: Added `test/zero-trust.e2e-spec.ts` contract parity suite (106 routes vs `openapi.json` and `API_CATALOGUE.md`), full `UC-01..UC-12` E2E suite (`uc01-uc05.e2e-spec.ts`, `uc07-uc12.e2e-spec.ts`), and `GET /v1/health/ready` readiness probe.
- **`7d035d9` (P4)**:
  - Added `SharedModule` (`/v1/shared/patients/*` 9 endpoints) with `read`/`write` consent gating and `RECORD_CREATED_BY_ORG` audit.
  - Added `fhir_sync_outbox` transactional queue (`OutboxUtil`, background `processOutboxBatch` worker, migrations `20261204120000` and `20261204130000`) and `GET /v1/fhir/me/$everything` (including `Patient.contact`).
  - Added `PractitionersModule` (`/v1/practitioners/me`, `/v1/directory/practitioners*`), `/v1/phr/me/contacts` emergency contacts CRUD (`UC-12`), OAuth2 `client_credentials` handling in `JwtStrategy`, and `scripts/export-openapi.ts` (`docs/03-api/openapi.json` after D2 move).
- **`a14753a` (P3)**: Hardened PostgreSQL RLS fail-closed on `consents` and `audit_log`, forced RLS on `patients` and `patient_identifiers`, standardized canonical identifier URIs and `lookup_hash` uniqueness, added `ConsentAccessType` (`read`/`write`), `patient_contacts`, `medication_dose_logs`, clinical terminology enums, and dropped `practitioners.verified`.
- **`689c843` (P2)**: Implemented OTP-first patient and practitioner registration via `pending_registrations` with `pg_advisory_xact_lock`, CNIC login, `POST /v1/auth/resend-otp`, `POST /v1/auth/roles/practitioner`, `POST /v1/auth/switch-role`, `403 PRACTITIONER_NOT_APPROVED`, `JwtStrategy` session `fid` verification, `RolesGuard` validation + `@Roles('patient')` on PHR routes, and atomic practitioner `approve`/`reject` admin endpoints.

### Removed
- **`7d035d9` (P4)**: Removed manual `POST /v1/fhir/patients/:id/sync` endpoint and duplicate `GET /v1/consents/access-log/me` route (`GET /v1/access-log/me` is canonical).

### Fixed
- **`e8a4688`**: Aligned organizations OTP flow and outbox reset in `uc07-uc12.e2e-spec.ts`.

---

## [2026-12-03] — Engineering Rules & Shared Contracts Baseline

### Added
- **`089a8f3`**: Added `AGENTS.md`, `GEMINI.md`, and canonical baseline contracts (`UNIFIED_SRS_v6.md`, `M1-M10_TEAM_REVIEW.md`, `USE_CASES.md`).
