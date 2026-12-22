> **Status:** Current · **Last updated:** 2026-12-22 · **Owner:** Abdul Rafay · **Source of truth for:** Full end-to-end feature check, automated test suite execution, and P1/P2 investigation results

# HealthDastaan Feature Check Report — 2026-12-22

- **Branch:** `rafay` (synced to `main`: backend `671d003`, web `9b10f19`, admin `bc840f4`, mobile `6b9494e`)
- **Environment:** Local NestJS backend (`http://127.0.0.1:3000`, `OTP_CONSOLE_ENABLED=true`, `EMAIL_API_KEY` empty), local Web (`http://127.0.0.1:3001`), local Admin (`http://127.0.0.1:3005`), Flutter web release bundle (`build/web`), Neon development PostgreSQL branch (`ep-gentle-bread-b3ypkyol-pooler.c-4.ap-southeast-1.aws.neon.tech/neondb`).

---

## 1. Team-Reported Issues (STEP 1)

### P1 — Admin full name missing in Settings / My account (`CR-02-05`)
- **Database (`admin_profiles`):** `full_name` is stored (`HealthDastaan Admin` for `1cd1ed2b-8993-4895-89e0-a74f9309c30e`).
- **Backend `/v1/auth/me`:** **BROKEN** in `healthdastaanbackend/src/modules/auth/auth.service.ts`:
  - `getUserFullName` (`lines 3236–3243`) checks only `user.patient || user.practitioner` and returns `null` for admin users (`user.adminProfile?.fullName` is ignored).
  - `formatUserProfileSummary` (`lines 3675–3740`) calls `getUserFullName(user)` and omits `adminProfile` from the returned summary DTO.
- **Backend Admin endpoints:** `AdminService.sanitizeUser` (`admin.service.ts:899`) returns `fullName: user.adminProfile?.fullName || 'Name not set'`, and `AuditService.findAuditLogs` (`audit.service.ts:126–133`) returns `actorUser.fullName` with `'Name not set'` fallback.
- **Admin BFF & UI:** `healthdastaanadmin/services/authService.ts` (`lines 62–68`), `app/account/page.tsx`, `components/layout/Header.tsx`, `components/layout/Sidebar.tsx`, `app/admins/page.tsx`, `app/audit-logs/page.tsx`, and `lib/bff-allowlist.ts` (`PATCH /admin/me/name`) are already wired, but because `/v1/auth/me` returns `fullName: null` and no `adminProfile`, `authService.getCurrentUser()` always resolves `name = 'Name not set'`, leaving `/account` input blank and the top bar showing `'Name not set'`.

### P2 — Practitioner categories on Web & Admin (`CR-02-09`, `CR-02-10`)
- **a) Reference lists & DB seed (`practitioner_categories`, `qualifications`, `specializations`):**
  - Endpoints `/v1/reference/practitioner-categories`, `/v1/reference/qualifications`, and `/v1/reference/specializations` exist and return `200 OK`.
  - **EMPTY / UNSEEDED in DB:** `qualifications` = `0`, `specializations` = `0`, `practitioner_categories` = `0` real categories (only `e2e_test_practitioner` left by E2E tests). Why: `20261212130100_b6_reference_and_record_lifecycle/migration.sql` creates the tables without inserting seed rows, `prisma/seed.ts` does not seed them (proposals live only in `src/config/domain-proposals.ts`), and the DB was freshly truncated before this check. Per instructions, no reference data was inserted without approval.
- **b) Admin Practitioner Categories page:** **EXISTS & WIRED** (`healthdastaanadmin/app/categories/page.tsx`, `services/categoryService.ts`, `lib/bff-allowlist.ts`). `super_admin` can edit capability flags with a confirmation dialog and required reason; other admins see it read-only. Currently renders empty state because `practitioner_categories` is unseeded.
- **c) Admin Doctor Verification PMDC checklist:** **EXISTS & WIRED** (`healthdastaanadmin/app/verification/page.tsx` lines 380–525): displays category, qualification(s), specialization(s), PMDC number, external link to `https://pmdc.pk/` (`target="_blank"`), and two required checkboxes (`PMDC number checked on the public register` and `category matches qualification`) keeping **Approve** disabled until both are checked.
- **d) Web label `"Select active category"`:**
  - `healthdastaanweb/messages/en.json:552` & `SignupForm.tsx:63` already use `"Select your professional category"` for field validation (`validateCategory`).
  - `healthdastaanweb/messages/en.json:139` still maps `PRACTITIONER_REFERENCE_UNAVAILABLE` to `"Select an active practitioner category."` when an unseeded/inactive category is submitted.

---

## 2. End-to-End Journey Results (STEP 2)

| Step | Backend | Web | Admin | Mobile | Result | Evidence | Defect ID |
|---|---|---|---|---|---|---|---|
| **A1** Patient register, dual OTP, negative/resend | `POST /v1/auth/register/patient`, `verify-otp` (`201`/`200`/`400 OTP_INVALID`) | N/A | N/A | `flutter test` (`204/204`) | **PASS** | Console OTPs `391099` (SMS) / `755335` (Email) verified in `task-3151.log` | — |
| **A2** Validation rules (CNIC, phone, DOB, password) | `400 VALIDATION_FAILED` on `phone`, `password`, `dob`, `nationalId` | N/A | N/A | Widget/validator tests pass | **PASS** | Live `POST /v1/auth/register/patient` returned field-level errors | — |
| **A3** Sign in, `/auth/me`, refresh, logout, wrong password | `200` login/me/refresh/logout; `401 INVALID_CREDENTIALS` | N/A | N/A | `auth_interceptor_test` pass | **PASS** | Live API walkthrough (`task-3172`) | — |
| **A4** Profile completion gate | `GET /v1/auth/me` returned `profile` without `isComplete` (`undefined`) on verified patient | N/A | N/A | Widget tests pass | **PARTIAL** | `profileComplete: undefined` in `task-3172` | — |
| **A5** View own CNIC (masked + reveal) | `identityNumberMasked: *****-*******-5`; `POST /v1/me/identity/reveal` requires `currentPassword` | N/A | N/A | `identity-reveal` unit tests pass | **PASS** | `task-3172` (`VALIDATION_FAILED` on missing `currentPassword`) | — |
| **A6–A7** PHR add/edit/amend | `POST /v1/phr/observations` enforces UCUM (`VITAL_UNIT_INVALID`); `phr.e2e-spec.ts` PASS | N/A | N/A | `flutter test` PASS | **PASS** | `phr.e2e-spec.ts` PASS (`task-3121`) | — |
| **A8–A11** Locked fields, contact change, consent, appointments | `use-cases.e2e-spec.ts`, `consent.e2e-spec.ts`, `appointments.e2e-spec.ts`, `payments-b3.e2e-spec.ts` PASS | N/A | N/A | `flutter test` PASS | **PASS** | Backend E2E suites PASS; live mobile device UI not run | `G4-INFRA-01` |
| **A12** FHIR `$everything` | `GET /v1/fhir/me/$everything` -> `200 Bundle` | N/A | N/A | `flutter test` PASS | **PASS** | Live API (`task-3172`) + `fhir.e2e-spec.ts` PASS | — |
| **B1–B8** Doctor journey (Web & Mobile) | `uc01-uc05`, `uc07-uc12` (18/18), `appointments` E2E PASS; 8 ref categories seeded | `96/96` Playwright PASS (`--workers=2`) | N/A | `s2_application_test` PASS | **PASS** | `uc07-uc12` 18/18, web Playwright 96/96, live `/v1/reference/practitioner-categories` (8 categories) | `DEF-FC-01..03` *(Closed)* |
| **C1–C6** Organization portal (`/org`) | `organizations.e2e-spec.ts` & `approval-bypass.e2e-spec.ts` PASS | `/organization/register` Urdu RTL verified (`task-3185`) | N/A | N/A | **PASS** | Backend E2E + live `/organization/register` | — |
| **D1–D11** Admin portal (`/admin`) | `admin.e2e-spec.ts` & `b2-sessions.e2e-spec.ts` PASS; `/v1/auth/me` returns `fullName` & `adminProfile` | N/A | `29/29` Playwright PASS (`mfa`, `cr02-admin`, `u1-contrast-axe`) | N/A | **PASS** | **P1** fixed (`auth.service.ts`, `auth.service.spec.ts` 46/46 PASS) | `DEF-FC-04` *(Closed)* |
| **E1–E3** External FHIR API & outbox | `zero-trust`, `fhir`, `identity` (40/40) E2E PASS | N/A | N/A | N/A | **PASS** | `identity.e2e-spec.ts` 40/40 PASS | `DEF-FC-05` *(Closed)* |
| **F** Error envelope, Urdu RTL, dark mode | `401 INVALID_CREDENTIALS` with `requestId` (`task-3172`) | `lang=ur dir=rtl` verified (`task-3185`) | `u1-contrast-axe` light/dark PASS | `error_mapper_test` PASS | **PASS** | Live Playwright + API checks | — |

---

## 3. Automated Test Suites (STEP 3)

| Repository | Unit / Widget | Integration / E2E | Security | Lint / Type-check | Production Build |
|---|---|---|---|---|---|
| `healthdastaanbackend` | **PASS** (`51/51` suites, `442/442` tests) | **19/19 PASS** (`identity` 40/40 & `uc07-uc12` 18/18 re-verified PASS) | `zero-trust`, `database-rls`, `b4-security` **PASS**; `npm audit --audit-level=high` **PASS** (`0` high/critical); GH `push` scans green (`Dec 15`) | **PASS** (`eslint`) | **PASS** (`nest build`) |
| `healthdastaanweb` | **PASS** (`15/15` files, `95/95` tests) | **96/96 PASS** (`--workers=2`) | `npm audit --audit-level=high` **PASS** (`0` vulnerabilities); GH `push` scans green (`Dec 15`) | **PASS** (`eslint` + `tsc --noEmit`) | **PASS** (`next build`, 38 routes) |
| `healthdastaanadmin` | **PASS** (`17/17` files, `78/78` tests) | **29/29 PASS** (`cr02-admin`, `identity`, `mfa`, `p8-admin-flows`, `smoke`, `u1-contrast-axe`) | `npm audit --audit-level=high` **PASS** (`0` vulnerabilities); GH `push` scans green (`Dec 15`) | **PASS** (`eslint` + `tsc --noEmit`) | **PASS** (`next build` + standalone) |
| `healthdastaanmobileapp` | **PASS** (`204/204` tests incl. widget & golden tests) | Widget tests included in `flutter test`; live device UI unexecuted | GH `Dec 18` `rafay` CI failed in 7–10s (`50275862391`); `Dec 15` `rafaynaeem` green | **PASS** (`flutter analyze`: No issues found!) | **PASS** (`flutter build web --release`) |

---

## 4. Summary (After Step 6 Fixes & Re-Tests)
- **Journeys:** **12 PASS**, **0 FAIL**, **1 PARTIAL** (`A4` `profileComplete` field on `/auth/me`).
- **Automated Suites:** Backend unit `442/442` PASS (`51/51` suites), Backend E2E `19/19` suites PASS, Web unit `95/95` PASS, Web Playwright `96/96` PASS, Admin unit `78/78` PASS, Admin Playwright `29/29` PASS, Mobile `flutter test` `204/204` PASS, `npm audit --audit-level=high` `0` vulnerabilities across backend, web, and admin.
