# HealthDastaan Baseline Test Report (Isolated Pre-Fix Verification)

- **Audit Date:** 2026-12-03
- **Commits Verified:** `healthdastaanbackend@d7a4871` | `healthdastaanweb@29acb9b` | `healthdastaanadmin@5e0fafc` | `healthdastaanmobileapp@5cb205f`
- **Isolation Guardrails:** Docker daemon is stopped (`dockerDesktopLinuxEngine` pipe unavailable). `healthdastaanbackend/.env` targets LIVE Neon, Cloudflare R2, HAPI FHIR, and Resend; Web, Admin, and Mobile `.env`/`env/*.json` default to `https://api.healthdastaan.com`. All executed checks below ran purely offline/isolated (mocked unit/widget tests, builds with `127.0.0.1:3000`, and `app.e2e-spec.ts` with mocked `PrismaService` & dummy env vars). Live DB/HAPI/R2 E2E suites were **not executed** (`BLOCKED`).

---

## 1. Per-Repository Verification Summary (Lint, Typecheck, Unit, E2E, Build)

| Repository | Commit | Check / Command | Isolated Environment / Notes | Result | Counts / Metrics |
|---|---|---|---|---|---|
| `healthdastaanbackend` | `d7a4871` | **Lint:** `npx eslint "{src,apps,libs,test}/**/*.ts"` | Used `eslint` without `--fix` (`package.json` `"lint"` mutates files) | **PASS** | `0` errors (`ESLINT_EXIT=0`) |
| `healthdastaanbackend` | `d7a4871` | **Typecheck:** `npx tsc --noEmit` | Clean TypeScript check | **PASS** | `0` errors (`TSC_EXIT=0`) |
| `healthdastaanbackend` | `d7a4871` | **Schema Validate:** `npx prisma validate` | Static schema check only (deprecation warning on `package.json#prisma`) | **PASS** | Schema valid (`PRISMA_EXIT=0`) |
| `healthdastaanbackend` | `d7a4871` | **Build:** `npm run build` (`nest build`) | Offline Nest build | **PASS** | `BUILD_EXIT=0` |
| `healthdastaanbackend` | `d7a4871` | **Unit Tests:** `$env:NODE_ENV='test'; npm test -- --runInBand` | All 26 suites mock `PrismaService`/repos/R2/HAPI/Resend | **PASS** | **26 / 26 suites passed; 250 / 250 tests passed** (`76.227s`) |
| `healthdastaanbackend` | `d7a4871` | **Isolated App E2E:** `npx jest --config ./test/jest-e2e.json test/app.e2e-spec.ts` | `NODE_ENV=test`, dummy `DATABASE_URL=postgresql://test:test@127.0.0.1:5432/test`, mocked `PrismaService` | **PASS** | **1 / 1 suite passed; 2 / 2 tests passed** (`18.816s`) |
| `healthdastaanbackend` | `d7a4871` | **Live DB / HAPI / R2 E2E Suites** (`9` remaining `test/*.e2e-spec.ts` files) | `auth`, `consent`, `admin`, `identity`, `phr`, `organizations`, `approval-bypass`, `fhir`, `database/database-rls` | **BLOCKED** | **0 / 9 run** — boot real `AppModule` against `.env` live Neon/R2/HAPI; no local Postgres/Docker running |
| `healthdastaanweb` | `29acb9b` | **Lint:** `npm run lint` (`eslint .`) | Offline | **PASS** | `0` errors (`LINT_EXIT=0`) |
| `healthdastaanweb` | `29acb9b` | **Typecheck:** `npm run typecheck` (`tsc --noEmit`) | Offline | **PASS** | `0` errors (`TSC_EXIT=0`) |
| `healthdastaanweb` | `29acb9b` | **Unit / Component Tests:** `npm test` (`vitest run`) | jsdom + mocked fetch/services | **PASS** | **8 / 8 files passed; 69 / 69 tests passed** (`20.03s`) |
| `healthdastaanweb` | `29acb9b` | **Build:** `npm run build` (`next build`) | `NEXT_PUBLIC_API_BASE_URL` & `INTERNAL_API_BASE_URL` overridden to `http://127.0.0.1:3000` | **PASS** | `28` Next routes compiled (`BUILD_EXIT=0`) |
| `healthdastaanweb` | `29acb9b` | **Browser E2E:** `npm run test:e2e` (`playwright test` — `e2e/smoke.spec.ts`) | Requires live/isolated running backend + frontend | **NOT RUN** | Requires isolated running backend (`0` tests run) |
| `healthdastaanadmin` | `5e0fafc` | **Lint:** `npm run lint` (`eslint`) | Offline | **PASS** | `0` errors (`LINT_EXIT=0`) |
| `healthdastaanadmin` | `5e0fafc` | **Typecheck:** `npm run typecheck` (`tsc --noEmit`) | Offline | **PASS** | `0` errors (`TSC_EXIT=0`) |
| `healthdastaanadmin` | `5e0fafc` | **Unit / Component Tests:** `npm test` (`vitest run`) | jsdom + mocked fetch/storage | **PASS** | **13 / 13 files passed; 65 / 65 tests passed** (`24.13s`) |
| `healthdastaanadmin` | `5e0fafc` | **Build:** `npm run build` (`next build && copy-standalone-assets`) | Overridden env vars to `http://127.0.0.1:3000/v1` | **PASS** | `15` Next routes + standalone copied (`BUILD_EXIT=0`) |
| `healthdastaanadmin` | `5e0fafc` | **Browser E2E:** `npm run test:e2e` (`smoke.spec.ts`, `identity.spec.ts`) | Requires isolated backend + `TEST_ADMIN_EMAIL`/`PASSWORD` (note `/api/proxy` falls back to live URL!) | **NOT RUN** | Blocked without isolated backend & safe proxy config (`0` suites run) |
| `healthdastaanmobileapp` | `5cb205f` | **Static Analysis:** `flutter analyze --no-pub` | Offline | **PASS** | `No issues found!` (`124.4s`, `ANALYZE_EXIT=0`) |
| `healthdastaanmobileapp` | `5cb205f` | **Unit / Widget Tests:** `flutter test --no-pub` | All suites use `MockDio` / `MockTokenStorage` / fake providers | **PASS** | **21 / 21 files; 74 / 74 tests passed** (`23s`, `TEST_EXIT=0`) |
| `healthdastaanmobileapp` | `5cb205f` | **Device / Release Build & Integration E2E** | Real emulator/device + isolated API | **NOT RUN** | `env/*.json` hardcode `https://api.healthdastaan.com/v1` |

> **Totals Across Executed Isolated Automated Tests:** `250 (backend unit) + 2 (backend app.e2e) + 69 (web vitest) + 65 (admin vitest) + 74 (mobile flutter_test)` = **460 passed, 0 failed** (all 460 rely on unit/widget mocks/fakes except static analysis/builds). Zero live integration, RLS, R2, or HAPI FHIR tests ran safely.

---

## 2. Executed Functional & Automated Test Suites Detail

| Test ID | Repo & Suite / Scope | Expected Result | Actual Result | Test Status | Evidence | Defect Ref | Priority |
|---|---|---|---|---|---|---|---|
| `FT-BE-U01` | `healthdastaanbackend` `identity.service.spec.ts` | Review task resolution, merge scoring, undo, move-record logic match service specs | Passed cleanly with mocked repositories (`29.475s`) | **PASS** *(Mocked unit)* | `task-218.log:24-33` | Real DB/5-table/lookupHash gaps (`DEF-HIGH-26/27`) invisible to mocks | High |
| `FT-BE-U02` | `healthdastaanbackend` `auth.service.spec.ts` & `auth.controller.spec.ts` | Password login, refresh rotation, replay attack family revocation, OTP check behave per service unit specs | Passed cleanly (`10.101s` + controller spec) | **PASS** *(Mocked unit)* | `task-218.log:34-35` | Pre-OTP creation, missing MFA, pending practitioner login (`DEF-CRIT-01/02/04`) untested negatively | Critical |
| `FT-BE-U03` | `healthdastaanbackend` `consent.service.spec.ts` & `consent.controller.spec.ts` | Grant, list, withdraw, verifyAccess, access-log controller logic pass mocked expectations | Passed cleanly | **PASS** *(Mocked unit)* | `task-218.log:36,46` | Missing `accessType` (`DEF-CRIT-07`), fake `@Roles`, RLS `ELSE true` (`DEF-CRIT-08`) untested | Critical |
| `FT-BE-U04` | `healthdastaanbackend` `phr.service.spec.ts` & `phr.controller.spec.ts` | PHR CRUD service & controller specs pass mocked expectations | Passed cleanly | **PASS** *(Mocked unit)* | `task-218.log:37,127` | Zero `@Roles` on `PhrController` (`DEF-CRIT-05`) & `organizationId` spoofing (`DEF-CRIT-06`) untested | Critical |
| `FT-BE-U05` | `healthdastaanbackend` `admin.service.spec.ts` & `feature-flags.guard.spec.ts` | User status, admin creation, practitioner/org verification, flag guard unit specs pass | Passed cleanly | **PASS** *(Mocked unit)* | `task-218.log:38-41` | Mandatory safeguard flag disabling (`DEF-HIGH-34`), missing OTP check (`DEF-HIGH-12`), missing MFA untested | Critical |
| `FT-BE-U06` | `healthdastaanbackend` `organizations.service.spec.ts` & `mail.service.spec.ts` | Org registration, API client bcrypt secret issuance, mail dispatch unit specs pass | Passed cleanly | **PASS** *(Mocked unit)* | `task-218.log:42-43` | Pre-OTP org user & `client_credentials` failing `JwtStrategy` (`DEF-CRIT-10`) untested | Critical |
| `FT-BE-U07` | `healthdastaanbackend` `fhir.service.spec.ts`, `fhir.controller.spec.ts`, `fhir.repository.spec.ts`, `mappers.spec.ts` | 5 FHIR R4 mappers & `$everything`/sync controller/repo unit specs pass | Passed cleanly | **PASS** *(Mocked unit)* | `task-218.log:44-45,129-130` | Missing Med/Allergy/`Patient.contact`, `valueHmac` bug, zero `@Roles`, consent bypass in `$everything` (`DEF-CRIT-09`) untested | High |
| `FT-BE-U08` | `healthdastaanbackend` Common specs (`cnic-crypto.util.spec.ts`, `global-exception.filter.spec.ts`, `custom-validators.spec.ts`, `file-upload.validator.spec.ts`, `security-interceptors.spec.ts`, `ssrf-filter.service.spec.ts`, `envelope.util.spec.ts`, `prisma.service.spec.ts`, 3 empty controller specs) | Common utilities, interceptors, validators, envelopes, empty stubs pass unit assertions | Passed cleanly (`26/26` total, `250/250` tests) | **PASS** *(Mocked unit)* | `task-218.log:47-133` | CNIC AES-256-GCM vs NFR-28 conflict (`CONF-01`) | Medium |
| `FT-BE-E01` | `healthdastaanbackend` `test/app.e2e-spec.ts` (`GET /v1/health`) | HTTP GET `/v1/health` returns 200 & `X-Request-Id` header with mocked `PrismaService` | Passed **2 / 2** tests (`18.816s`) | **PASS** *(Isolated mock E2E)* | `task-281.log:1-16` | — | Low |
| `FT-BE-E02..10` | `healthdastaanbackend` 9 real-DB/service E2E suites (`auth`, `consent`, `admin`, `identity`, `phr`, `organizations`, `approval-bypass`, `fhir`, `database-rls`) | Execute functional API & RLS policies against isolated test DB/HAPI/R2 | **Cannot execute safely** (live `.env` Neon/R2/HAPI; Docker down) | **BLOCKED** | `.env` inspection + stopped Docker check | Non-isolated E2E harness (`DEF-HIGH-35`) | Critical |
| `FT-WEB-01..08` | `healthdastaanweb` 8 Vitest suites (`jwt-auth`, `auth-service`, `api-client`, `alert-system`, `registration-forms`, `login-form`, `forgot-password-flow`, `zero-trust-role-guard`) | UI forms, auth payload shaping, JWT parsing & role guards pass mocked Vitest suite | Passed **69 / 69** tests (`8/8` files, `20.03s`) | **PASS** *(Mocked UI/unit)* | `task-219.log:21-46` | Misses BFF `HttpOnly` violation (`DEF-CRIT-03`), wrong `/fhir/Patient/` path, optional `practitioner`/`org_*` bypasses (`DEF-HIGH-06`) | Critical |
| `FT-ADM-01..13` | `healthdastaanadmin` 13 Vitest suites (`identityService`, `IdentityModule`, `ThemeAndLoaders`, `SidebarAndLayout`, `Sidebar`, `RoleGuard`, `LoginPage`, `authService`, `sanitizer`, `fileValidation`, `apiClient`, `adminService`, `organizationService`) | Admin components, identity queues, sanitizers & mocked API clients pass | Passed **65 / 65** tests (`13/13` files, `24.13s`) | **PASS** *(Mocked UI/unit)* | `task-220.log:21-55` | Misses missing MFA (`DEF-CRIT-01`), `localStorage` tokens (`DEF-CRIT-03`), 400 query mismatches on `/audit-logs` & `/organizations`, UI defaults | Critical |
| `FT-MOB-01..21` | `healthdastaanmobileapp` 21 test files (`app_smoke`, `auth_interceptor`, `error_mapper`, `auth_validator`, `app_drawer`, `auth_api_integration`, `auth_controller`, `auth_repository`, `login`, `register_practitioner`, `register`, `verify_otp`, `consent_controller`, `consent_repository`, `my_consents`, `onboarding`, `splash`, `book_of_life`, `phr_controller`, `phr_repository`, `status_screen`) | Navigation tabs, validators, auth/consent/PHR mocked repos & smoke screens pass | Passed **74 / 74** tests (`21/21` files, `23s`) | **PASS** *(Mocked unit/widget)* | `task-221.log:6-82` | Misses `/v1/v1/` path bug (`consent_remote_data_source.dart`), `getCurrentUser` 401 cache bypass (`DEF-HIGH-05`), dummy PDF upload, missing Urdu/ICE/FHIR | Critical |
| `FT-FUNC-LIVE` | Priority Functional End-to-End Flows (`UC-01`..`UC-12`) against live integrated stack | Execute real `UC-01`..`UC-12` workflows end-to-end across mobile/web/admin/backend | **Blocked:** Isolated test DB/HAPI/R2 environment unavailable; critical auth/consent/route blockers prevent end-to-end pass | **BLOCKED** | Code & environment trace (`MISMATCH_REPORT.md` §(f)) | `DEF-CRIT-01`..`10` | Critical |

---

## 3. Coverage Accounting: 918 Grouped Scenarios & 14 Shared Test Families (`U01`–`U14`)

- **918 Grouped Scenarios (`M1-R001`..`M9-R130`):**
  - **M1 (`129`), M2 (`82`), M3 (`66`), M4 (`121`), M5 (`89`), M6 (`71`), M8 (`127`), M9 (`130`) = `815` active P1 scenarios:** Partially covered by mocked unit/widget specs (`~250 BE + 208 Client tests`), **zero end-to-end DB/network execution in isolated environment (`BLOCKED` / `NOT RUN`)**.
  - **M7 (`103` scenarios `M7-R001..103`):** **`NOT APPLICABLE`** (`DEFERRED` — `AppointmentsModule` is an empty stub).
- **14 Shared Test Families (`U01`–`U14`):**
  - `U01` (Negative/Type), `U02` (Boundary), `U04` (Permission), `U05` (Security), `U06` (State), `U12` (Usability): Partial unit-test coverage only; multiple code failures discovered on audit (e.g., `PhrController` missing `@Roles`, client `organizationId` trust, missing MFA, invented UI defaults).
  - `U03` (Unicode/Urdu/RTL), `U13` (Compatibility): Mobile Urdu/RTL completely unimplemented (`FAIL` / `MISSING`).
  - `U07` (Concurrency), `U08` (Failure), `U09` (Recovery), `U10` (Privacy/Audit DB), `U11` (Cross-module integration), `U14` (Performance): Live DB/concurrency/recovery/load tests **`BLOCKED` / `NOT RUN`** without an isolated staging stack & approved NFR targets (`D10`, `M10-G04`).

---

## 4. Integrated End-to-End Regression Matrix (`E2E-01` to `E2E-40`)

| Test ID | Modules | Journey / Condition | Applicable Now? | Reason & Blocking Gaps |
|---|---|---|---|---|
| `E2E-01` | M1 | Patient registration → OTP → login → profile | **No** | Isolated DB `BLOCKED`; backend inserts permanent user pre-OTP (`BR-M1-01`), SMS mocked, mobile OTP from Login sends `identifier` as UUID `400`, `PhrController` lacks `@Roles('patient')`. |
| `E2E-02` | M1 | Abandoned OTP → same-contact registration retry | **No** | **Fails by design:** pre-OTP permanent `users` row blocks same-email/phone re-registration (`BR-M1-01`, `UC-01`). |
| `E2E-03` | M1/M9 | Practitioner registration → OTP → evidence → approval → login | **No** | Credential upload endpoint/UI missing; solo org auto-set `verified`; pending practitioner login NOT blocked `403`; admin misses MFA & doc viewer & OTP check; isolated DB `BLOCKED`. |
| `E2E-04` | M1/M9 | Professional rejection → login attempt | **No** | Rejected practitioner is NOT blocked from password login; DTO `reason` optional; no `reject_reason` displayed in mobile app. |
| `E2E-05` | M1 | Dual-role account → switch role | **No** | `POST /v1/auth/switch-role` and role-addition workflow are `MISSING` (`UC-03`, `FR-114`). |
| `E2E-06` | M4 | BP/glucose/weight → histories and BMI | **No** | BMI computation (`UC-M4-04`) is `MISSING`; no `@Roles('patient')` or clinical bounds validation; isolated DB `BLOCKED`. |
| `E2E-07` | M4 | Condition/allergy → summary/ICE | **No** | **Blocked:** `UC-12` (`emergency_contacts` table, API, `Patient.contact`, mobile ICE card) is completely `MISSING`; mobile invents `'O+'`. |
| `E2E-08` | M4 | Medication → adherence → history | **No** | Patient allowed on `medication-requests`; dose adherence (`UC-M4-12`) `MISSING`; mobile fetches `medication-requests` instead of `medication-statements`. |
| `E2E-09` | M4/M6 | Report upload → viewer → timeline | **No** | Mobile uploads hardcoded 143-byte dummy PDF; document download/viewer (`UC-M6-07`) & `/v1/phr/me/timeline` are `MISSING`. |
| `E2E-10` | M6 | Prescription capture → upload → retrieval | **No** | No camera/file picker in mobile (`pubspec.yaml`); no document retrieval endpoint (`UC-M6-07`). |
| `E2E-11` | M2/M4/M6 | Grant read consent → practitioner view | **No** | Mobile sends `/v1/v1/consents` (`404`); `accessType` `MISSING`; web calls `/v1/fhir/Patient/:id/$everything` (`404`); `$everything` leaks unconsented data types. |
| `E2E-12` | M2/M4/M6 | Withdraw consent → subsequent retrieval | **No** | Mobile sends `/v1/v1/consents/:id/withdraw` (`404`); `consents` RLS `ELSE true`; isolated DB `BLOCKED`. |
| `E2E-13` | M2/M6 | Withdraw during active retrieval | **No** | Document retrieval & in-flight disclosure barrier (`UC-M2-09`) are `MISSING`. |
| `E2E-14` | M7 | Availability → independent patient booking | **No** | Module M7 (`AppointmentsController`) is unbuilt/`DEFERRED` (`0` routes); mobile uses mock booking SnackBar. |
| `E2E-15` | M7 | Two patients reserve same slot simultaneously | **No** | Module M7 unbuilt/`DEFERRED` (`0` routes). |
| `E2E-16` | M7 | Cancel → another patient reserves released eligible slot | **No** | Module M7 unbuilt/`DEFERRED` (`0` routes). |
| `E2E-17` | M4/M7 | Assigned practitioner completes actual consultation | **No** | Module M7 unbuilt/`DEFERRED` & appointment-linked clinical workflow absent. |
| `E2E-18` | M1/M8/M9 | Organization registration → approval → access | **No** | Org registration skips OTP (`active` immediately); web stores tokens in `sessionStorage` + fails open on `org_*` role; isolated DB `BLOCKED`. |
| `E2E-19` | M1/M8 | Staff onboarding → assign role → individual login | **No** | Staff invitation & role-management APIs (`UC-M8-05..07`) are `MISSING` (`/org/staff` is `/auth/me` stub). |
| `E2E-20` | M1/M8 | Practitioner requests affiliation → organization accepts | **No** | Practitioner affiliation endpoints/UI (`UC-M8-08..11`) are `MISSING`. |
| `E2E-21` | M7/M8 | Revoke affiliation → old access/booking | **No** | Both affiliation revocation (`M8`) and M7 appointments (`DEFERRED`) are absent. |
| `E2E-22` | M2/M3/M4/M8 | Submission grant → hospital adds clinical data | **No** | `accessType=write` consent & `/v1/shared/patients/:id/*` clinic write endpoints (`UC-09`) are `MISSING`. |
| `E2E-23` | M6/M8 | Institution uploads report → patient retrieves | **No** | Clinic write upload (`UC-M6-03`) & document download endpoint (`UC-M6-07`) are `MISSING`. |
| `E2E-24` | M1/M5/M8 | Issue API client → authenticate | **No** | **Fails by design:** `POST /v1/auth/client-credentials` tokens crash `JwtStrategy.validate` with `401` (`DEF-CRIT-10`); `OrganizationsController` uses fake roles. |
| `E2E-25` | M2–M5/M8 | Demo Hospital X FHIR import → patient PHR | **No** | `POST /v1/fhir` Bundle ingestion (`UC-M5-02..08`) and Demo Hospital X integration (`UC-M8-19`) are `MISSING`. |
| `E2E-26` | M5/M8 | Identical import replay | **No** | FHIR ingestion & `idempotency_keys` service usage (`UC-M5-05`) are `MISSING`. |
| `E2E-27` | M5/M8 | Changed payload same key | **No** | FHIR ingestion & `idempotency_keys` conflict check (`UC-M5-05`) are `MISSING`. |
| `E2E-28` | M3–M5 | Patient authorized FHIR export | **No** | `GET /v1/fhir/me/$everything`, mobile FHIR UI, & Med/Allergy/`Patient.contact` mappers are `MISSING`. |
| `E2E-29` | M3/M5/M9 | Ambiguous import → review | **No** | FHIR import path is `MISSING`; MPI duplicate check runs only via manual admin trigger. |
| `E2E-30` | M3–M6/M9 | Review duplicate → merge → combined history | **No** | Isolated DB `BLOCKED`; plus merge misses 5 patient tables (`fhir_resources`, etc.), corrupts `familyName`, & lacks Admin MFA. |
| `E2E-31` | M3–M6/M9 | Undo merge → separate histories | **No** | Isolated DB `BLOCKED`; plus **`undoMerge` drops `lookupHash`** breaking subsequent CNIC matching (`DEF-HIGH-27`). |
| `E2E-32` | M2–M6/M9 | Move incorrect record → verify both owners | **No** | Isolated DB `BLOCKED`; encounter cascade misses `immunizations`/`procedures` & `fhir_resources`. |
| `E2E-33` | M1/M7/M9 | Suspend doctor → old session/booking | **No** | M7 bookings `DEFERRED`; live access JWTs ignore token revocation until expiry (`no tokenVersion`); isolated DB `BLOCKED`. |
| `E2E-34` | M1/M5/M8/M9 | Suspend hospital → staff/API attempts | **No** | `client_credentials` already broken; live staff access JWTs remain usable until expiry; isolated DB `BLOCKED`. |
| `E2E-35` | M8/M9 | Reactivate hospital with revoked credentials | **No** | Schema lacks revocation-cause distinction on `api_clients` to keep independently revoked clients revoked (`BR-M9-07`). |
| `E2E-36` | M9 | Change approved flag → direct API behavior | **No** | Isolated DB `BLOCKED`; also lacks Admin MFA & mandatory safety-flag protection (`BR-M9-09`) and only guards 5 auth/consent routes. |
| `E2E-37` | M2/M9 | Patient access log → audit reviewer search | **No** | Mobile uses `/v1/v1/access-log/me` (`404`); admin `/audit-logs` sends invalid query params (`400`); backend doesn't audit admin searches (`BR-M2-07`); isolated DB `BLOCKED`. |
| `E2E-38` | M4/M5/M8 | Hospital outage → manual PHR entry | **No** | No auto async FHIR outbox queue (`sync` fails or absent); isolated env unavailable. |
| `E2E-39` | M1–M6 | Logout A → login B on same device | **No** | No live mobile/web isolated test harness; `device_tokens` not cleared on logout; web leaks `hd_password_reset_*`; mobile `getCurrentUser` cache race on 401. |
| `E2E-40` | M0–M9 | Restore staging backup → PHR & dependent records | **No** | No isolated staging DB/R2/HAPI environment or backup/restore drill exists (`M10-G06`, `D10`). |
