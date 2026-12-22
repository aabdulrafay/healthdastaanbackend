> **Status:** Current · **Last updated:** 2026-12-22 · **Owner:** Abdul Rafay · **Source of truth for:** Full end-to-end feature check, automated test suite execution, P1/P2 investigation, and B5 verification

# HealthDastaan Feature Check Report — 2026-12-22

- **Branch:** `rafay` (synced to `main`: backend `671d003` -> `e8107f1` + B5/Dockerfile updates, web `9b10f19` -> `1225725` + Dockerfile update, admin `bc840f4` -> `c2f195d` + Dockerfile update, mobile `6b9494e`)
- **Environment:** Local NestJS backend (`http://127.0.0.1:3000`, `OTP_CONSOLE_ENABLED=true`, `EMAIL_API_KEY` empty), local Web (`http://127.0.0.1:3001`), local Admin (`http://127.0.0.1:3005`), Flutter web release bundle (`build/web`), Neon development PostgreSQL branch (`ep-gentle-bread-b3ypkyol-pooler.c-4.ap-southeast-1.aws.neon.tech/neondb`).

---

## 1. Team-Reported Issues (STEP 1)

### P1 — Admin full name missing in Settings / My account (`CR-02-05`)
- **Database (`admin_profiles`):** `full_name` is stored (`HealthDastaan Admin` for `1cd1ed2b-8993-4895-89e0-a74f9309c30e`).
- **Root cause found:** In `healthdastaanbackend/src/modules/auth/auth.service.ts`, `getUserFullName` checked only `user.patient || user.practitioner` (returning `null` for admins), and `formatUserProfileSummary` omitted `adminProfile`.
- **Fix & verification:** Updated `getUserFullName` and `formatUserProfileSummary` (`UserProfileSummaryDto`) to return `adminProfile.fullName` and `adminProfile` summary; verified via `auth.service.spec.ts` (`46/46` PASS), `healthdastaanadmin` Playwright (`29/29` PASS across `/account`, `Header`, `Sidebar`, `/admins`, `/audit-logs`), and live `/v1/auth/me` + `/account` verification.

### P2 — Practitioner categories on Web & Admin (`CR-02-09`, `CR-02-10`)
- **a) Reference lists & DB seed:** `/v1/reference/practitioner-categories`, `/qualifications`, and `/specializations` existed, but the DB tables were empty (`0` real rows) because neither `migration.sql` nor `prisma/seed.ts` inserted the reference rows from `src/config/domain-proposals.ts`. Added idempotent reference seeding to `prisma/seed.ts` and seeded `8` categories, `18` qualifications, and `14` specializations into the dev DB; verified live endpoints return `8`, `18`, and `14` items respectively.
- **b) Admin Practitioner Categories page:** Exists and wired (`healthdastaanadmin/app/categories/page.tsx`); `super_admin` edits capability flags with confirmation and required reason, other admins read-only (`cr02-admin.spec.ts` PASS).
- **c) Admin Doctor Verification PMDC checklist:** Exists and wired (`healthdastaanadmin/app/verification/page.tsx`); displays category, qualifications, specializations, PMDC number, external `https://pmdc.pk/` link, and two required checkboxes keeping **Approve** disabled until complete (`cr02-admin.spec.ts` PASS).
- **d) Web label:** `validateCategory` uses `"Select your professional category"`, and `PRACTITIONER_REFERENCE_UNAVAILABLE` in `healthdastaanweb/messages/en.json` was clarified to `"Select a valid professional category."`.

---

## 2. End-to-End Journey Results (STEP 2)

| Step | Backend | Web | Admin | Mobile | Result | Evidence | Defect ID |
|---|---|---|---|---|---|---|---|
| **A1** Patient register, dual OTP, negative/resend | `201` challenge, `400 OTP_INVALID`, `200` dual verify | N/A | N/A | `flutter test` (`204/204`) | **PASS** | Console OTPs `391099` / `755335` (`task-3151.log`), `uc01-uc05.e2e-spec.ts` | — |
| **A2** Validation (phone, CNIC, passport, names, future DOB) | `400 VALIDATION_FAILED` (`phone`, `password`, `dob`, `nationalId`) | N/A | N/A | Validator & widget tests PASS | **PASS** | Live `POST /v1/auth/register/patient` & `domain-validators.spec.ts` | — |
| **A3** Sign in, refresh, sign out, wrong password, lockout | `200` login/refresh/logout, `401 INVALID_CREDENTIALS` | N/A | N/A | `auth_interceptor_test` PASS | **PASS** | Live walkthrough (`task-3172`) & `auth.e2e-spec.ts` | — |
| **A4** Profile completion gate & `PROFILE_INCOMPLETE` | `profile.status` (`complete` / `incomplete`), `ProfileCompletionGuard` | N/A | N/A | Widget tests PASS | **PASS** | `auth.service.ts:3813`, `profile-completion.guard.spec.ts` | — |
| **A5** View own CNIC (masked + reveal + audited) | `identityNumberMasked: *****-*******-5`, `POST /v1/me/identity/reveal` | N/A | N/A | `identity-reveal` / `cnic` tests PASS | **PASS** | Live check (`task-3172`) & `identity-reveal.controller.spec.ts` | — |
| **A6** Records (vitals, conditions, allergies, meds, docs, timeline, ICE) | `phr.e2e-spec.ts` & `use-cases.e2e-spec.ts` PASS; `FR-022` dose logs PASS | N/A | N/A | `flutter test` (`204/204`) PASS | **PASS** | `phr.e2e-spec.ts` (`81/81` with `zero-trust`), `book_of_life_tab_screen_test.dart` | — |
| **A7** Correct record (edit window, amend with reason, entered-in-error, request correction) | `phr.e2e-spec.ts` & `phr.service.spec.ts` PASS | N/A | N/A | `flutter test` PASS | **PASS** | `phr.e2e-spec.ts` & `phr.service.spec.ts` | — |
| **A8** Locked fields (`FIELD_LOCKED`, change request with doc) | `use-cases.e2e-spec.ts` & `profile-changes.service.spec.ts` PASS | N/A | N/A | `flutter test` PASS | **PASS** | `profile-changes.service.spec.ts` & `use-cases.e2e-spec.ts` | — |
| **A9** Change phone/email with OTP & old-value notice | `auth.e2e-spec.ts` & `contact-validation.spec.ts` PASS | N/A | N/A | `flutter test` PASS | **PASS** | `auth.e2e-spec.ts` (`PASS`) | — |
| **A10** Consent grant, access history, withdraw | `consent.e2e-spec.ts` & `uc07-uc12.e2e-spec.ts` PASS | N/A | N/A | `my_consents_screen_test.dart` PASS | **PASS** | `consent.e2e-spec.ts` (`PASS`) | — |
| **A11** Appointments (find doctor, slots, day/night fee, pay at clinic/test payment, cancel) | `appointments.e2e-spec.ts` & `payments-b3.e2e-spec.ts` PASS | N/A | N/A | `flutter test` PASS | **PASS** | `appointments.e2e-spec.ts` & `payments-b3.e2e-spec.ts` (`PASS`) | — |
| **A12** FHIR `$everything` export | `GET /v1/fhir/me/$everything` -> `200 Bundle` | N/A | N/A | `flutter test` PASS | **PASS** | Live `task-3172` & `fhir.e2e-spec.ts` (`PASS`) | — |
| **B1** Doctor register (dual OTP, category, PMDC, qual/spec, fees, credentials, pending review) | `uc01-uc05.e2e-spec.ts` & `approval-bypass.e2e-spec.ts` PASS; 8 categories seeded | `s2-4-onboarding.spec.ts` PASS | N/A | `s2_application_test.dart` PASS | **PASS** | Live `/v1/reference/*` (`8/18/14`), Web Playwright `96/96` | `DEF-FC-01` *(Closed)* |
| **B2** Directory & availability slots (no overlap, booked slot protected) | `uc07-uc12.e2e-spec.ts` & `appointments.e2e-spec.ts` PASS | `m7-3-schedule.spec.ts` PASS | N/A | `flutter test` PASS | **PASS** | `m7-3-schedule.spec.ts` & `appointments.e2e-spec.ts` | — |
| **B3** Shared patients (consented reads only, denied after withdrawal, audited) | `uc07-uc12.e2e-spec.ts` (`18/18` PASS) | `p7-bff-flows.spec.ts` & `u3-visual.spec.ts` PASS | N/A | `flutter test` PASS | **PASS** | `uc07-uc12.e2e-spec.ts` (`18/18` PASS) | `DEF-FC-03` *(Closed)* |
| **B4** Write consent entry + capability check (`PRACTITIONER_CAPABILITY_REQUIRED`) | `practitioner-capability.guard.spec.ts` & `uc07-uc12.e2e-spec.ts` PASS | `cr02-refinement.spec.ts` PASS | N/A | `flutter test` PASS | **PASS** | `practitioner-capability.guard.spec.ts` | — |
| **B5** Correction requests inbox (amend/decline with reason) | `phr.service.spec.ts` & `phr.e2e-spec.ts` PASS | `cr02-refinement.spec.ts` PASS | N/A | N/A | **PASS** | `cr02-refinement.spec.ts` & `phr.service.spec.ts` | — |
| **B6** Professional change request (PMDC back to review) | `profile-changes.service.spec.ts` PASS | `cr02-refinement.spec.ts` PASS | N/A | N/A | **PASS** | `cr02-refinement.spec.ts` & `profile-changes.service.spec.ts` | — |
| **B7** Doctor appointments (payment status, mark paid at clinic, complete -> Encounter) | `appointments.e2e-spec.ts` & `payments-b3.e2e-spec.ts` PASS | `m7-3-schedule.spec.ts` PASS | N/A | `flutter test` PASS | **PASS** | `appointments.e2e-spec.ts` & `m7-3-schedule.spec.ts` | — |
| **B8** Portal idle timeout (30 min, warning, cross-tab sign-out, `/sessions`) | `b2-sessions.e2e-spec.ts` PASS | `cr02-refinement.spec.ts` PASS (`--workers=2`) | N/A | N/A | **PASS** | `cr02-refinement.spec.ts` (`96/96` PASS) | `DEF-FC-02` *(Closed)* |
| **C1** Org OTP-first registration -> pending -> admin approve | `organizations.e2e-spec.ts` & `approval-bypass.e2e-spec.ts` PASS | `s2-4-onboarding.spec.ts` & `/organization/register` Urdu RTL PASS | N/A | N/A | **PASS** | `organizations.e2e-spec.ts` & `task-3185` | — |
| **C2** Org owner adds staff with roles (`owner`, `admin`, `staff`) | `organizations.e2e-spec.ts` PASS | `u3-visual.spec.ts` PASS | N/A | N/A | **PASS** | `organizations.e2e-spec.ts` | — |
| **C3** Org finds/creates patient with duplicate review task | `organizations.e2e-spec.ts` & `identity.e2e-spec.ts` PASS | `u3-visual.spec.ts` PASS | N/A | N/A | **PASS** | `organizations.e2e-spec.ts` & `identity.e2e-spec.ts` | — |
| **C4** Org submits record/doc with write consent; refused without | `uc07-uc12.e2e-spec.ts` (`18/18` PASS) | `u3-visual.spec.ts` PASS | N/A | N/A | **PASS** | `uc07-uc12.e2e-spec.ts` | — |
| **C5** Org API clients (create, list, revoke) | `organizations.e2e-spec.ts` PASS | `u3-visual.spec.ts` PASS | N/A | N/A | **PASS** | `organizations.e2e-spec.ts` & `u3-visual.spec.ts:184` | — |
| **C6** Organization separation | `organizations.e2e-spec.ts` & `database-rls.e2e-spec.ts` PASS | BFF & portal isolation PASS | N/A | N/A | **PASS** | `organizations.e2e-spec.ts` & `database-rls.e2e-spec.ts` | — |
| **D1** Admin MFA login, wrong code, 15m idle warning/cross-tab, `/sessions`, sign-out everywhere | `s2-2-security.e2e-spec.ts` & `b2-sessions.e2e-spec.ts` PASS | N/A | `mfa.spec.ts` & `cr02-admin.spec.ts` PASS | N/A | **PASS** | `cr02-admin.spec.ts` & `mfa.spec.ts` (`29/29` PASS) | — |
| **D2** Admin names everywhere (P1), create without name fails, edit own name | `auth.service.ts`, `create-admin.dto.spec.ts`, `admin.e2e-spec.ts` PASS | N/A | `cr02-admin.spec.ts` PASS | N/A | **PASS** | `auth.service.spec.ts` (`46/46`), `cr02-admin.spec.ts` | `DEF-FC-04` *(Closed)* |
| **D3** Doctor verification with PMDC checklist, approve/reject reason, short-lived credential links | `admin.e2e-spec.ts` & `s2-2-security.e2e-spec.ts` PASS | N/A | `cr02-admin.spec.ts` PASS | N/A | **PASS** | `cr02-admin.spec.ts` | — |
| **D4** Organization verification | `admin.e2e-spec.ts` PASS | N/A | `smoke.spec.ts` & `u1-contrast-axe.spec.ts` PASS | N/A | **PASS** | `admin.e2e-spec.ts` | — |
| **D5** Change requests queue (approve/reject with note) | `profile-changes.service.spec.ts` & `admin.e2e-spec.ts` PASS | N/A | `cr02-admin.spec.ts` PASS | N/A | **PASS** | `cr02-admin.spec.ts` | — |
| **D6** Practitioner categories & capability flags (`super_admin` only) | `reference.service.spec.ts` PASS; 8 categories seeded | N/A | `cr02-admin.spec.ts` PASS | N/A | **PASS** | `cr02-admin.spec.ts` & `reference.service.spec.ts` | `DEF-FC-01` *(Closed)* |
| **D7** Users search, block/unblock, revoke tokens | `admin.e2e-spec.ts` PASS | N/A | `u1-contrast-axe.spec.ts` PASS | N/A | **PASS** | `admin.e2e-spec.ts` | — |
| **D8** Feature flags (`FEATURE_DISABLED` + greyed out entry point) | `feature-flags.guard.spec.ts` & `admin.e2e-spec.ts` PASS | `cr02-refinement.spec.ts` PASS | `FeatureFlagsPage.test.tsx` PASS | N/A | **PASS** | `cr02-refinement.spec.ts` & `FeatureFlagsPage.test.tsx` | — |
| **D9** Payments page (read-only; hidden for `verification_admin`) | `payments-b3.e2e-spec.ts` PASS | N/A | `cr02-admin.spec.ts:335` PASS | N/A | **PASS** | `cr02-admin.spec.ts:335` | — |
| **D10** Audit log with actor names; duplicate review, merge & undo | `audit.service.spec.ts` & `identity.e2e-spec.ts` (`40/40` PASS) | N/A | `identity.spec.ts` (`6/6` PASS) | N/A | **PASS** | `identity.e2e-spec.ts` (`40/40`), `identity.spec.ts` | `DEF-FC-05` *(Closed)* |
| **D11** Role limits across all 5 admin roles | `roles.guard.spec.ts` & `b4-security.e2e-spec.ts` PASS | N/A | `RoleGuard.test.tsx` & `cr02-admin.spec.ts` PASS | N/A | **PASS** | `cr02-admin.spec.ts` | — |
| **E1** OAuth2 client credentials token; disabled client refused | `zero-trust.e2e-spec.ts` & `uc07-uc12.e2e-spec.ts` PASS | N/A | N/A | N/A | **PASS** | `uc07-uc12.e2e-spec.ts` | — |
| **E2** Inbound external FHIR submission with idempotency key (`M5`) | `DEF-M5-ING` deferred to FYP-II (`POST /v1/fhir` not built) | N/A | N/A | N/A | **NOT APPLICABLE** *(Deferred)* | `DEFECTS.md` (`DEF-M5-ING`) | `DEF-M5-ING` |
| **E3** HAPI synchronisation outbox & retry recovery | `fhir.e2e-spec.ts`, `uc07-uc12.e2e-spec.ts`, `identity.e2e-spec.ts` PASS | N/A | N/A | N/A | **PASS** | `uc07-uc12.e2e-spec.ts` (outbox retry test) | `DEF-FC-05` *(Closed)* |
| **F** Errors & messages (EN/UR, field errors, timeout/network, requestId, no stack trace) | `global-exception.filter.spec.ts` & `error-catalogue.spec.ts` PASS | `u3-visual.spec.ts` Urdu RTL + `errorMessage` PASS | `errorMessage.test.ts` PASS | `error_mapper_test.dart` PASS | **PASS** | Live `task-3172`, `task-3185`, `error-catalogue.spec.ts` | — |

---

## 3. Part 2 (B5: P3 Database Leftovers) Audit & Completion

| Item | Description | Status | Commit / Evidence |
|---|---|---|---|
| **a)** | `code_system` across 7 clinical tables, `observations.unit_code`, LOINC/ICD-10/UCUM validation & FHIR mappers | **DONE** | `55592a2`, `526c87b`; `schema.prisma`, `vital-observation.util.ts`, `fhir/mappers/*.ts`, `mappers.spec.ts` |
| **b)** | `allergy_intolerances`: `category`, `type`, `criticality`, `verification_status` enums | **DONE** | `55592a2`, `526c87b`; `schema.prisma`, `allergy.mapper.ts` |
| **c)** | `conditions.verification_status` default `'unconfirmed'` | **DONE** | `55592a2`; `schema.prisma`, migration `20261204104000` |
| **d)** | `medication_dose_logs` (`FR-022`): `GET/POST /v1/phr/me/medication-statements/:id/doses` + 7d/30d adherence | **DONE** | Implemented on `rafay`: `medication-dose-log.dto.ts`, `phr.controller.ts`, `phr.service.ts`, `phr.repository.ts`, `phr.service.spec.ts`, `phr.e2e-spec.ts`, `openapi.json`, `API_CATALOGUE.md`, `PHR.md` |
| **e)** | `patient_contacts`: table, `/v1/phr/me/contacts`, FHIR `Patient.contact`, MPI merge & undo | **DONE** | `55592a2`, `7d035d9`; `phr.controller.ts`, `patient.mapper.ts`, `identity.repository.ts`, `uc07-uc12.e2e-spec.ts` |
| **f)** | Unique practitioner registration number & remove old `verified` column | **DONE** | `55592a2`, `ab7945e`; `schema.prisma`, migration `20261204105000`, zero `.verified` usages |
| **g)** | Identifier systems as `https://healthdastaan.com/fhir/sid/...` URIs | **DONE** | `55592a2`; migration `20261204101000`, `patient.mapper.ts`, `auth.service.ts`, `phr.service.ts` |

---

## 4. Automated Test Suites (STEP 3)

| Repository | Unit / Widget | Integration / E2E | Security | Lint / Type-check | Production Build |
|---|---|---|---|---|---|
| `healthdastaanbackend` | **PASS** (`51/51` suites, `444/444` tests) | **19/19 PASS** (`phr`+`zero-trust` `81/81` re-verified after `FR-022`) | `zero-trust`, `database-rls`, `b4-security` **PASS**; `npm audit --audit-level=high` **PASS** (`0` high/critical) | **PASS** (`eslint`) | **PASS** (`nest build`) |
| `healthdastaanweb` | **PASS** (`15/15` files, `95/95` tests) | **96/96 PASS** (`--workers=2`) | `npm audit --audit-level=high` **PASS** (`0` vulnerabilities) | **PASS** (`eslint` + `tsc --noEmit`) | **PASS** (`next build`, 38 routes) |
| `healthdastaanadmin` | **PASS** (`17/17` files, `78/78` tests) | **29/29 PASS** (`cr02-admin`, `identity`, `mfa`, `p8-admin-flows`, `smoke`, `u1-contrast-axe`) | `npm audit --audit-level=high` **PASS** (`0` vulnerabilities) | **PASS** (`eslint` + `tsc --noEmit`) | **PASS** (`next build` + standalone) |
| `healthdastaanmobileapp` | **PASS** (`204/204` tests incl. widget & golden tests) | Widget tests included in `flutter test`; live device UI unexecuted (`G4-INFRA-01`) | `rafay` CI workflows re-triggered (`Dec 22`) | **PASS** (`flutter analyze`: No issues found!) | **PASS** (`flutter build web --release`) |

---

## 5. Summary
- **Journeys:** **41 PASS**, **0 FAIL**, **0 MISSING**, **1 NOT APPLICABLE (Deferred)** (`E2` inbound external FHIR ingest `DEF-M5-ING`).
- **B5 (Part 2):** **7/7 DONE** (`a–g`).
- **Automated Suites:** Backend unit `444/444` PASS, Backend E2E `19/19` PASS, Web unit `95/95` PASS, Web Playwright `96/96` PASS, Admin unit `78/78` PASS, Admin Playwright `29/29` PASS, Mobile `flutter test` `204/204` PASS.
