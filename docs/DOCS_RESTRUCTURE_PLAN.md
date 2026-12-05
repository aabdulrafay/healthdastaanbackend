# HealthDastaan Documentation Restructure Plan (D1)

> **Status:** Current · **Last updated:** 2026-12-05 · **Owner:** Abdul Rafay · **Source of truth for:** Consolidation of all `.md` documentation and `openapi.json` across all four HealthDastaan repositories into the hub-and-spoke structure

---

## 1. Ground-Truth Summary & Audit of `docs/DOCS_INVENTORY.md`

This plan inventories all **60 tracked documentation/contract files** (`59` `.md` files from `git ls-files '*.md'` plus `docs/contracts/openapi.json`) across:
- `healthdastaanbackend` (`37` `.md` + `1` `openapi.json` = **38**)
- `healthdastaanweb` (**9** `.md`)
- `healthdastaanadmin` (**6** `.md`)
- `healthdastaanmobileapp` (**7** `.md`)

### Verified Code Reality (2026-12-05 on `development`)
Every document claim was checked against the current code on `development`:
1. **Web & Admin BFF + `HttpOnly` Cookies:**
   - `healthdastaanweb` routes browser auth via `/api/auth/{login,logout,me,refresh}` (`src/lib/bff-cookies.ts`) and proxies allowed API calls via `/api/proxy/[...path]` using `BFF_PROXY_ALLOWLIST` (`18` rules in `src/lib/bff-allowlist.ts`). No `/admin` portal or `mock_role` bypass exists in web.
   - `healthdastaanadmin` proxies via `/api/proxy/[...path]` using `ADMIN_PROXY_ALLOWLIST` (`23` rules in `lib/bff-allowlist.ts`), stores `hd_admin_token` and `hd_admin_refresh` in `HttpOnly; Secure; SameSite=Strict` cookies, checks `Sec-Fetch-Site` / `Origin`, and leaves `lib/storage.ts` as a no-op clearing legacy `localStorage` keys.
2. **Registration & OTP-First Posture:**
   - Patient (`POST /v1/auth/register/patient`) and Practitioner (`POST /v1/auth/register/practitioner`) use `pending_registrations` (`AuthService` lines 83–325) — permanent `users`/`patients`/`practitioners` rows are created only after OTP verification.
   - Organization registration (`OrganizationsService.registerOrganization`, lines 43–101) **still** creates `Organization` (`pending`) and `User` (`pending_verification`) before OTP verification (`pending_registrations` migration for orgs is scheduled for `S2-2`).
   - Admin MFA (`users.mfa_enabled`, `users.mfa_secret_encrypted`) is still unimplemented (`src/modules/auth/auth.service.ts:470`).
   - Deprecated `PATCH /v1/admin/practitioners/:id/verification` (`src/modules/admin/admin.controller.ts:355`) is still mounted alongside `POST .../approve` and `POST .../reject`.
3. **Shared Patient APIs (`UC-08`, `UC-09`):** `SharedController` (`src/modules/shared/shared.controller.ts`) implements `9` endpoints under `/v1/shared/patients` (`GET /patients`, `GET /:patientId/{summary,observations,conditions,allergies,medications,documents}`, `POST /:patientId/{observations,conditions}`).
4. **FHIR R4 & Transactional Outbox (`UC-11`, no manual sync route):** `FhirController` (`src/modules/fhir/fhir.controller.ts`) exposes only `GET /v1/fhir/health` (`@Roles('admin')`), `GET /v1/fhir/me/$everything`, `GET /v1/fhir/patients/:id/$everything`, and `GET /v1/fhir/:resourceType/:id`. **No** `POST /v1/fhir/patients/:id/sync` endpoint exists; PHR/shared mutations enqueue `fhir_sync_outbox` automatically (`src/modules/fhir/outbox.util.ts`).
5. **Read/Write Consents & Canonical Access Log (`UC-06`, `UC-07`, `UC-10`):** `ConsentAccessType` (`read` | `write`) and `consents.access_type` are live in Prisma and `ConsentService`; `GET /v1/access-log/me` (`AccessLogController`) is canonical and `/v1/consents/access-log/me` does not exist.

### Verification of Starting Point (`docs/DOCS_INVENTORY.md`)
`healthdastaanbackend/docs/DOCS_INVENTORY.md` (created `2026-12-03`, commit `689c843`) is **PARTLY OUTDATED**:
- It inventoried `49` files instead of `60` (skipping canonical contracts `UNIFIED_SRS_v6.md`, `M1-M10_TEAM_REVIEW.md`, `USE_CASES.md`, `openapi.json`, later files `DOCS_INVENTORY.md` and `TEST_REPORT_2026-12-05.md`, and audit/contract updates `API_CATALOGUE.md`, `DATA_DICTIONARY.md`, `MISMATCH_REPORT.md`, `REQUIREMENTS_TRACEABILITY_MATRIX.md`, `BASELINE_TEST_REPORT.md`).
- It mapped targets to an older unnumbered folder layout (`docs/status/`, `docs/guides/`, `docs/specs/`, `docs/decisions/`) rather than the numbered hub layout (`docs/00-project/` .. `docs/08-fyp/` + `docs/archive/`) and slim client docs (`docs/ARCHITECTURE.md`, `docs/DESIGN_IMPLEMENTATION.md`, `docs/DECISIONS.md`, `docs/DEPLOYMENT.md`).
- It marked client/backend statuses before P5–P8 stabilization landed (`bc715dc`, `9652f75`, `e4da815`, `e91a01f`), e.g., web and admin now actually implement BFF `HttpOnly` cookies, mobile implements `AuthRouterNotifier` (`lib/app/router/auth_guard.dart`), and backend removed manual FHIR sync and added `SharedController`.

---

## 2. Step 1 — Complete Tracked File Inventory (`60` Files)

### 2.1 `healthdastaanbackend` (`37` `.md` + `openapi.json` = `38`)

| Path | Size (B) | Last Commit | Main Headings | Status |
|---|---|---|---|---|
| `AGENTS.md` | 6408 | `2026-12-03` (`089a8f3`) | Project, Zero trust, Architecture, Use cases and requirements, Documentation, Quality | PARTLY OUTDATED *(refs `docs/contracts/*` & `DOCS_INVENTORY.md`; needs Documentation update matrix in D4)* |
| `CONTRIBUTING.md` | 3420 | `2026-10-24` (`5670f6c`) | Architecture & Layering Rules, Database Rules, Coding Standards & Git Workflow | PARTLY OUTDATED |
| `GEMINI.md` | 130 | `2026-12-03` (`089a8f3`) | Pointer enforcing `AGENTS.md` | CURRENT |
| `README.md` | 18178 | `2026-11-23` (`8fd4746`) | Architecture Sketch, Core Documentation Index, Layering, Security, CI/CD, Ports, Quickstart, Env Vars, Commands | PARTLY OUTDATED |
| `docs/API/ADMIN_AND_CONTROL_APIS.md` | 7982 | `2026-11-22` (`4114446`) | Administrative Roles, User Status Management, Admin CRUD, Feature Flags, Audit Log, Organization Review | OBSOLETE |
| `docs/API/AUTH_APIS.md` | 20705 | `2026-11-23` (`c4570ff`) | General Info, API Summary, Endpoints Reference, Frontend Integration Examples, Error Format, Form Validation | OBSOLETE |
| `docs/API/CONSENT_APIS.md` | 13988 | `2026-11-22` (`4114446`) | General Info, API Summary, Endpoints in Detail, Integration & Enforcement, Error Code Reference | OBSOLETE |
| `docs/API/FHIR_APIS.md` | 6231 | `2026-11-17` (`f2070e3`) | FHIR Health Probe, Patient `$everything`, Retrieve Single Resource, Sync Patient to HAPI, Security & Error Matrix | OBSOLETE |
| `docs/API/HOSPITAL_AND_CLINIC_APIS.md` | 16890 | `2026-11-22` (`4114446`) | Domain Architecture, API Endpoints Catalog, Detailed Endpoints, Audit Log Events, cURL Guide | OBSOLETE |
| `docs/API/IDENTITY_APIS.md` | 12494 | `2026-11-23` (`8fd4746`) | Overview, Match Scoring & Detection Engine, Endpoints, Audit Log Action Codes | PARTLY OUTDATED |
| `docs/API/PHR_APIS.md` | 14391 | `2026-11-23` (`8fd4746`) | General Info, API Summary, Endpoints Reference, Error Responses | OBSOLETE |
| `docs/API/README.md` | 5487 | `2026-11-22` (`3dbc17d`) | Domain API Guides, Universal API Standards, Transactional Email Matrix, Client Integration | OBSOLETE |
| `docs/Architecture/Database.md` | 21379 | `2026-11-23` (`8fd4746`) | Overview, Table Catalog, ERDs, RLS Architecture, Tables Excluded from RLS, Conventions, Migrations | PARTLY OUTDATED |
| `docs/Architecture/FYP_Diagrams_Specification.md` | 62053 | `2026-11-16` (`6ace97c`) | Part 1 Diagram Specs (Use Case, ERD, Sequence, Activity, CFG, Architecture), Part 2 Mismatch Matrix, Part 3 FYP Recommendations | PARTLY OUTDATED |
| `docs/Architecture/System.md` | 22887 | `2026-11-22` (`ea9f840`) | Executive Overview, Core Principles, System Topology, Request Lifecycle, Modules, Auth Security, Multi-Tenancy, FHIR, AI RAG, Observability, Deployment | PARTLY OUTDATED |
| `docs/Backend_Full_Details&CurrentState.md` | 96287 | `2026-12-04` (`8afc3e8`) | §§1–21 Architecture/Modules/APIs + §§22–24 P2–P4 Stabilization Updates | PARTLY OUTDATED *(§§1–18 pre-P2 mixed with §§22–24 P2–P4)* |
| `docs/DECISIONS.md` | 64373 | `2026-11-23` (`c4570ff`) | Part 1 Core ADRs (ADR-001..030), Part 2 ADR-BE-001..015, Part 3 Security Components, Part 4 Verification Checklist | PARTLY OUTDATED |
| `docs/DEPLOYMENT.md` | 11737 | `2026-11-18` (`2559731`) | Infrastructure Topology, Domain Routing, CI/CD Pipelines, Dockerfile, Deployment Playbook, Production Checklist | PARTLY OUTDATED |
| `docs/DOCS_INVENTORY.md` | 28164 | `2026-12-04` (`689c843`) | Urgent Remediations, Complete Inventory (`49` files) | OBSOLETE *(superseded by this plan)* |
| `docs/Development Help/AUTHENTICATION.md` | 16917 | `2026-10-28` (`46bfd9f`) | Auth Standards, Login, Signup & Dual Role, OTP (`verification_codes`), Token Rotation, DTOs, Checklist | OBSOLETE |
| `docs/Development Help/AUTH_WEB_AND_APP_INTEGRATION_GUIDE.md` | 23122 | `2026-10-28` (`46bfd9f`) | High-Level Auth, Token Strategy, 5 Flows, Flutter & Next.js Snippets, Status/Flags, Validation Specs | OBSOLETE |
| `docs/Development Help/DATABASE.md` | 20274 | `2026-11-17` (`6dccfd3`) | Older 42-table copy of `docs/Architecture/Database.md` (`§§1–9`) | OBSOLETE |
| `docs/EMAIL_SERVICE_IMPLEMENTATION_PLAN.md` | 14170 | `2026-11-22` (`3dbc17d`) | Executive Summary, Email Touchpoints, Design System, Responsive HTML Template, Strategy, Roadmap | OBSOLETE |
| `docs/TEST_REPORT_2026-12-05.md` | 14102 | `2026-12-05` (`e91a01f`) | Environment Check, Baseline vs Final Summary, Verification Matrix (`UC-01..UC-12`), Defects Comparison, Acceptance Gate | CURRENT |
| `docs/Validation/WEB_AND_APP_VALIDATION_SPECIFICATION.md` | 23838 | `2026-10-28` (`46bfd9f`) | Global Principles, Field Validation Matrix, Web Zod, Flutter Dart Validators, Error Mapping | PARTLY OUTDATED |
| `docs/audits/identity/M3_ENGINEERING_AUDIT.md` | 21071 | `2026-11-17` (`9349284`) | Executive Summary, Findings by Severity (`M3-AUD-001..015`), Technical Analysis, Readiness Assessment | CURRENT *(historical audit snapshot)* |
| `docs/audits/identity/M3_IMPLEMENTATION_PROGRESS.md` | 7663 | `2026-11-17` (`9349284`) | Chronological Change Log (Entries 001–007) & Benchmarks | CURRENT *(historical audit log)* |
| `docs/audits/identity/M3_TEST_REPORT.md` | 9925 | `2026-11-17` (`9349284`) | Test Environment, Baseline vs Post-Hardening Results, Verdict | CURRENT *(point-in-time report)* |
| `docs/contracts/API_CATALOGUE.md` | 87698 | `2026-12-04` (`8afc3e8`) | Team Proposals Matrix, Existing Endpoints Catalogue (`106` routes / heading still says `83`), Client Gaps | PARTLY OUTDATED *(enforced by `zero-trust.e2e-spec.ts:519`; route list current, minor notes stale)* |
| `docs/contracts/BASELINE_TEST_REPORT.md` | 21008 | `2026-12-04` (`689c843`) | Baseline Verification (`2026-12-03`), Executed Suites, 918 Scenarios, `E2E-01..40` Matrix | CURRENT *(baseline snapshot)* |
| `docs/contracts/DATA_DICTIONARY.md` | 87184 | `2026-12-04` (`a14753a`) | DB Roles & `BYPASSRLS`, RLS Classification, M3 Matrix, Table-by-Table Dictionary, Enums | PARTLY OUTDATED *(stops at P3: 47 tables / 52 enums; omits P4 `fhir_sync_outbox` + `FhirSyncStatus`)* |
| `docs/contracts/M1-M10_TEAM_REVIEW.md` | 572180 | `2026-12-03` (`089a8f3`) | Review Guide, Shared Test Contract, M1–M10 Module Specifications & Acceptance Criteria | CURRENT *(canonical baseline)* |
| `docs/contracts/MISMATCH_REPORT.md` | 65317 | `2026-12-04` (`7d035d9`) | P2–P4 Summaries, `§(a)–§(h)` Cross-Stack Mismatches & Business Decisions | PARTLY OUTDATED *(P5–P8 fixed several listed client mismatches; Admin MFA still open)* |
| `docs/contracts/REQUIREMENTS_TRACEABILITY_MATRIX.md` | 112437 | `2026-12-05` (`e91a01f`) | Summary Counts (`146` UC rows), `UC-01..UC-12`, Complete `UC-M1-01..UC-M9-21`, Deferred Modules & NFRs | CURRENT |
| `docs/contracts/UNIFIED_SRS_v6.md` | 135070 | `2026-12-03` (`089a8f3`) | Scope & Stakeholders, Context & Logical Architecture, FRs (3.1–3.7), NFRs, Scenarios `S01..` | CURRENT *(canonical baseline)* |
| `docs/contracts/USE_CASES.md` | 12740 | `2026-12-03` (`089a8f3`) | Priority Stabilization Use Cases `UC-01..UC-12` + Joined Demo Flow | CURRENT *(pending M7 UC-13..18 append)* |
| `docs/contracts/openapi.json` | 271338 | `2026-12-04` (`8afc3e8`) | OpenAPI `3.0.0`, `1.0.0`, `82` paths, `106` ops, `65` schemas | CURRENT *(verified by `zero-trust.e2e-spec.ts`)* |
| `src/modules/fhir/README.md` | 8163 | `2026-11-17` (`f2070e3`) | Architecture Overview, Directory Structure, FHIR Resources & Code Systems, Endpoints, Verification | OBSOLETE |

### 2.2 `healthdastaanweb` (`9` `.md`)

| Path | Size (B) | Last Commit | Main Headings | Status |
|---|---|---|---|---|
| `AGENTS.md` | 7106 | `2026-12-05` (`bc715dc`) | Project, Zero trust, Architecture, Use cases, Documentation, Quality, Next.js notice | PARTLY OUTDATED *(needs D4 Documentation update matrix)* |
| `GEMINI.md` | 126 | `2026-12-03` (`fff3ba8`) | Pointer enforcing `AGENTS.md` | CURRENT |
| `HEALTHDASTAAN_PROJECT_EXPLANATION_WEB.md` | 27868 | `2026-11-02` (`223cebc`) | Overview, Tech Stack, Concepts, Directory Breakdown, Next Steps, How to Add Page, Run/Test | OBSOLETE |
| `README.md` | 11225 | `2026-11-21` (`c2f65d8`) | Route Map, Folder Structure, Env Vars, Local/Docker/Vercel Run, Auth, i18n, Add Page | PARTLY OUTDATED |
| `docs/DECISIONS.md` | 31463 | `2026-11-21` (`8043857`) | Web Architectural & Technical Decisions `DEC-001..034` | PARTLY OUTDATED |
| `docs/DEPLOYMENT.md` | 7167 | `2026-11-17` (`1cc9d39`) | Topology, Browser vs Docker Network, Nginx, Staging, Vercel | PARTLY OUTDATED |
| `docs/WEB_DETAILS_AND_CURRENT_STATE.md` | 11840 | `2026-11-03` (`de5d589`) | Purpose, Current Web State, Backend Integration Contract, Rules, Verification Checklist | OBSOLETE |
| `docs/temp.md` | 98778 | `2026-11-02` (`223cebc`) | Concatenated scratch copy of stale Nov 1 backend docs (`Backend_Full_Details`, `AUTH_APIS`, `HOSPITAL_AND_CLINIC_APIS`, `AUTH_WEB_AND_APP_INTEGRATION_GUIDE`) | OBSOLETE |
| `docs/theme.md` | 11198 | `2026-11-02` (`223cebc`) | Brand & Style, Colors, Typography, Layout & Spacing, Elevation, Shapes, Components | PARTLY OUTDATED *(missing `.dark` tokens & newer `globals.css` vars)* |

### 2.3 `healthdastaanadmin` (`6` `.md`)

| Path | Size (B) | Last Commit | Main Headings | Status |
|---|---|---|---|---|
| `AGENTS.md` | 7108 | `2026-12-05` (`9652f75`) | Project, Zero trust, Architecture, Use cases, Documentation, Quality, Next.js notice | PARTLY OUTDATED *(needs D4 Documentation update matrix)* |
| `GEMINI.md` | 128 | `2026-12-03` (`5e0fafc`) | Pointer enforcing `AGENTS.md` | CURRENT |
| `README.md` | 9527 | `2026-10-28` (`c57c14e`) | Architecture & Design, Directory & Route Map, Env Vars, Prerequisites, Commands, Playwright, Docker | PARTLY OUTDATED |
| `docs/ADMIN_FRONTEND_CURRENT_STATE.md` | 49184 | `2026-11-22` (`13660dc`) | §§1–9 Executive Summary, Stack, HCI Design System, RBAC, Functional Modules, API/Security, QA, Credentials, Audit | PARTLY OUTDATED |
| `docs/DECISIONS.md` | 42159 | `2026-11-18` (`495cf71`) | `ADR 001..022` (Docker, RBAC, Testing, Attack Defense, Rate Limit, Crypto, CSP, CSRF, Upload, SSRF, BOLA, MFA, HCI) | PARTLY OUTDATED |
| `docs/DEPLOYMENT.md` | 9379 | `2026-10-28` (`c57c14e`) | Architecture, Prerequisites, Docker Network, Env Vars, Docker Compose, Nginx & SSL, Staging, Runbook | PARTLY OUTDATED |

### 2.4 `healthdastaanmobileapp` (`7` `.md`)

| Path | Size (B) | Last Commit | Main Headings | Status |
|---|---|---|---|---|
| `AGENTS.md` | 7421 | `2026-12-03` (`5cb205f`) | Mandatory Security Rule + HealthDastaan Engineering Rules | PARTLY OUTDATED *(needs D4 Documentation update matrix)* |
| `GEMINI.md` | 1139 | `2026-12-03` (`5cb205f`) | Agent Rules + Mandatory Security Rule | CURRENT |
| `README.md` | 9179 | `2026-11-13` (`77a77f4`) | Project Overview, Architecture & Directory Map, Flavors, Setup, Codegen/L10n/Analysis, Add Feature, Security | PARTLY OUTDATED |
| `docs/BACKEND_LOCAL.md` | 3053 | `2026-10-25` (`157a1ec`) | Architecture Context, Starting Backend Stack, Connecting Flutter, Android Cleartext HTTP, Verification | PARTLY OUTDATED |
| `docs/MobileApp_Full_Details&Current_State.md` | 25630 | `2026-11-23` (`52c7947`) | Executive Summary, Directory & Architecture, Frameworks, Flavors, Subsystems, QA State, Decision File, Summary | PARTLY OUTDATED |
| `docs/SECURITY_DECISIONS.md` | 19782 | `2026-11-13` (`377c8a6`) | Purpose, Data Classification, MUST/MUST NOT Rules, ADRs/SDRs, Current Gaps Matrix, Assumptions, PR Checklist, Policy | PARTLY OUTDATED *(SEC-006/GAP-04 & GAP-03 disagree with code today)* |
| `ios/Runner/Assets.xcassets/LaunchImage.imageset/README.md` | 336 | `2026-10-25` (`d4d3763`) | Launch Screen Assets | CURRENT |

---

## 3. Step 2 — Duplicate & Overlap Analysis

1. **Database Schemas (`Database.md` vs `DATABASE.md` vs `DATA_DICTIONARY.md` vs `Backend_Full_Details` §5):**
   - `healthdastaanbackend/docs/Architecture/Database.md` (`21,379 B`) and `docs/Development Help/DATABASE.md` (`20,274 B`) share identical section structure (`§§1–9`) and identical Mermaid ERDs; `Development Help/DATABASE.md` claims `42` tables while `Architecture/Database.md` claims `44`. Both miss `pending_registrations`, `patient_contacts`, `medication_dose_logs`, `consents.access_type`, and `fhir_sync_outbox`.
   - `docs/contracts/DATA_DICTIONARY.md` holds exact per-column & RLS specs (`47` P3 tables), while `Database.md` holds architecture narrative, ERDs, and migration policy. Plan: keep `DATA_DICTIONARY.md` in `04-data/DATA_DICTIONARY.md` and merge `Database.md` architecture/ERDs/RLS policy into `02-architecture/DATABASE.md` (archiving both old DB docs).
2. **Authentication Docs (3 backend files + 1 web scratch duplicate):**
   - `docs/API/AUTH_APIS.md`, `docs/Development Help/AUTHENTICATION.md`, `docs/Development Help/AUTH_WEB_AND_APP_INTEGRATION_GUIDE.md`, and `healthdastaanweb/docs/temp.md` (`98,778 B` copy containing two copies of the integration guide plus old API docs) all specify login, OTP, signup, token rotation, and copy-paste frontend code.
   - All four prescribe browser `localStorage` tokens, pre-OTP user rows, silent role-linking, and stale `VerifyOtpDto.userId`. All four are archived; fresh standards belong in `01-requirements/AUTH_FLOWS.md` (created in S2-1) and `03-api/guides/AUTH.md`.
3. **System Overview & Monolithic Status (`Backend_Full_Details&CurrentState.md` vs `Architecture/System.md` vs `API_CATALOGUE.md`):**
   - `Backend_Full_Details&CurrentState.md` (`96,287 B`, 24 sections) overlaps with `System.md` (topology, modules, request lifecycle, FHIR, AI), `API_CATALOGUE.md` (§16 endpoint list, now conflicting with P4 changes like removed manual FHIR sync), `ADMIN_FRONTEND_CURRENT_STATE.md` (§18 duplicated inside backend doc!), and `DECISIONS.md` (§15).
   - Plan: split its still-valid content by concern into `00-project/OVERVIEW.md`, `02-architecture/SYSTEM.md`, `02-architecture/SECURITY.md`, `02-architecture/INTEROPERABILITY.md`, and `05-quality/TEST_STRATEGY.md`, then archive the monolithic original.
4. **Validation Matrix Overlap (`WEB_AND_APP_VALIDATION_SPECIFICATION.md` vs `AUTH_APIS.md` §6 vs `AUTH_WEB_AND_APP_INTEGRATION_GUIDE.md` §8):**
   - Three places repeat password/CNIC/phone/email validation specs, with conflicting PK-only phone regex vs multi-country rules and outdated DTO names. Consolidate into `05-quality/VALIDATION_SPEC.md` (for field/DTO matrix) and `01-requirements/AUTH_FLOWS.md` (S2-1).
5. **Email Plan vs Implemented Module (`EMAIL_SERVICE_IMPLEMENTATION_PLAN.md` vs `API/README.md` §3 vs `src/modules/mail/`):**
   - `EMAIL_SERVICE_IMPLEMENTATION_PLAN.md` is an executed Nov 22 plan describing `MailModule` (already built in `src/modules/mail/`), overlapping with `docs/API/README.md` §3 email trigger table. Archive the plan and document email triggers in `02-architecture/SYSTEM.md` and `06-operations/RUNBOOK.md`.
6. **FHIR Docs (`docs/API/FHIR_APIS.md` vs `src/modules/fhir/README.md` vs `Backend_Full_Details` §10 vs `System.md` §8):**
   - Four places describe HAPI FHIR R4 mapping; both `FHIR_APIS.md` and `src/modules/fhir/README.md` teach deprecated manual `POST .../sync`, wrong `/patients/:id/$everything` patient usage, and raw CNIC exposure. Archive both API docs and merge valid R4 mapper/outbox facts into `02-architecture/INTEROPERABILITY.md` and `03-api/guides/FHIR.md`.
7. **Client `*_CURRENT_STATE` & Explanation Files vs Code Today (`web`, `admin`, `mobile`):**
   - `healthdastaanweb`: `HEALTHDASTAAN_PROJECT_EXPLANATION_WEB.md` + `docs/WEB_DETAILS_AND_CURRENT_STATE.md` + `README.md` duplicate route maps, role guards, and folder trees—all written before BFF migration (`src/app/api/*`), `/admin` removal, and `SharedController` adoption. `docs/temp.md` duplicates Nov 1 backend markdown files.
   - `healthdastaanadmin`: `docs/ADMIN_FRONTEND_CURRENT_STATE.md` + `README.md` + `docs/DECISIONS.md` contradict `app/api/proxy/[...path]/route.ts` (`HttpOnly; SameSite=Strict` BFF) and omit P8 changes (`/identity` modals, BFF allowlist).
   - `healthdastaanmobileapp`: `docs/MobileApp_Full_Details&Current_State.md` + `README.md` conflict with P6 code (`awaiting_approval_screen.dart`, `shared_patients_screen.dart`, `emergency_contacts_screen.dart`, `app_ur.arb`, `auth_guard.dart`).
8. **Design / Theme Docs (`web/docs/theme.md` vs client CSS/Dart files):**
   - `healthdastaanweb/docs/theme.md` only covers light Clinical Vitality tokens (`2026-11-02`), while `web/src/app/globals.css`, `admin/app/globals.css`, and `mobile/lib/app/theme/app_theme.dart` each independently evolved `.dark` palettes and accent colors (`#D29538` mobile accent vs `#00a896`/`#0ed2b0` web/admin cyan-aqua). Unifying CSS/Dart into `DESIGN_SYSTEM.md` (U1) + per-client `DESIGN_IMPLEMENTATION.md` eliminates drift.

---

## 4. Step 3 & Step 4 — Target Structure Mapping Table (`60` Files)

Actions follow Section 3 strictly: **`MOVE`** (unchanged content, `git mv`), **`MERGE INTO <target>`** (extract valid sections, fix errors, then archive replaced source), **`REWRITE FROM CODE`** (replace outdated file cleanly from current source code, archiving old copy if path changes), or **`ARCHIVE`** (`git mv` to `docs/archive/<name>` with `> ARCHIVED on 2026-12-05 – replaced by <new path>. Kept for history; do not use for development.`).

| source path | repo | status | action | target path | notes |
|---|---|---|---|---|---|
| `AGENTS.md` | `healthdastaanbackend` | PARTLY OUTDATED | `REWRITE FROM CODE` | `AGENTS.md` | Keep at root; D4 updates `Documentation` section with target paths & Update Matrix while keeping engineering/Zero-Trust rules intact. |
| `GEMINI.md` | `healthdastaanbackend` | CURRENT | `MOVE` | `GEMINI.md` | Keep unchanged at root. |
| `CONTRIBUTING.md` | `healthdastaanbackend` | PARTLY OUTDATED | `REWRITE FROM CODE` | `CONTRIBUTING.md` | Keep at root; fix DB multi-tenancy rule (`patients` exception), CNIC encryption (`ADR-030` HMAC+AES), isolated E2E workflow, and `docs/03-api/` contract-first rule. |
| `README.md` | `healthdastaanbackend` | PARTLY OUTDATED | `REWRITE FROM CODE` | `README.md` | Short hub entrypoint: purpose, tech stack, quick start, project layout, links to `docs/README.md`; remove unrestricted RAG claims and broken `docs/API/*` links. |
| `docs/contracts/UNIFIED_SRS_v6.md` | `healthdastaanbackend` | CURRENT | `MOVE` | `docs/01-requirements/UNIFIED_SRS_v6.md` | Canonical baseline; move unchanged with `git mv`. |
| `docs/contracts/M1-M10_TEAM_REVIEW.md` | `healthdastaanbackend` | CURRENT | `MOVE` | `docs/01-requirements/M1-M10_TEAM_REVIEW.md` | Canonical baseline; move unchanged with `git mv`. |
| `docs/contracts/USE_CASES.md` | `healthdastaanbackend` | CURRENT | `MOVE` | `docs/01-requirements/USE_CASES.md` | Move unchanged (`M7-1` later appends `UC-13..UC-18`). |
| `docs/contracts/API_CATALOGUE.md` | `healthdastaanbackend` | PARTLY OUTDATED | `MOVE` | `docs/03-api/API_CATALOGUE.md` | Move unchanged in D2 (`zero-trust.e2e-spec.ts:520` path updated in D2); fix heading `83 Routes`→`106 Routes` & stale `client_credentials` note later. |
| `docs/contracts/openapi.json` | `healthdastaanbackend` | CURRENT | `MOVE` | `docs/03-api/openapi.json` | Move unchanged (`scripts/export-openapi.ts:39` & `zero-trust.e2e-spec.ts:501` paths updated in D2). |
| `docs/contracts/DATA_DICTIONARY.md` | `healthdastaanbackend` | PARTLY OUTDATED | `MOVE` | `docs/04-data/DATA_DICTIONARY.md` | Move unchanged in D2 (later add `fhir_sync_outbox` P4 table #48 & update counts `48` tables / `54` enums). |
| `docs/contracts/REQUIREMENTS_TRACEABILITY_MATRIX.md` | `healthdastaanbackend` | CURRENT | `MOVE` | `docs/05-quality/REQUIREMENTS_TRACEABILITY_MATRIX.md` | Move unchanged with `git mv`. |
| `docs/contracts/MISMATCH_REPORT.md` | `healthdastaanbackend` | PARTLY OUTDATED | `MERGE INTO docs/05-quality/DEFECTS.md` | `docs/05-quality/DEFECTS.md` | `git mv` in D2; keep team decisions at top, restructure remaining open vs fixed items into Open/Closed defects tables (`S2-01..S2-12`). |
| `docs/contracts/BASELINE_TEST_REPORT.md` | `healthdastaanbackend` | CURRENT | `MOVE` | `docs/05-quality/reports/BASELINE_TEST_REPORT.md` | Move unchanged historical baseline to `reports/`. |
| `docs/TEST_REPORT_2026-12-05.md` | `healthdastaanbackend` | CURRENT | `MOVE` | `docs/05-quality/reports/TEST_REPORT_2026-12-05.md` | Move unchanged to `reports/`. |
| `docs/audits/identity/M3_ENGINEERING_AUDIT.md` | `healthdastaanbackend` | CURRENT | `MOVE` | `docs/05-quality/reports/M3_ENGINEERING_AUDIT.md` | Move unchanged audit snapshot to `reports/`. |
| `docs/audits/identity/M3_IMPLEMENTATION_PROGRESS.md` | `healthdastaanbackend` | CURRENT | `MOVE` | `docs/05-quality/reports/M3_IMPLEMENTATION_PROGRESS.md` | Move unchanged log to `reports/`. |
| `docs/audits/identity/M3_TEST_REPORT.md` | `healthdastaanbackend` | CURRENT | `MOVE` | `docs/05-quality/reports/M3_TEST_REPORT.md` | Move unchanged report to `reports/`. |
| `docs/Architecture/System.md` | `healthdastaanbackend` | PARTLY OUTDATED | `MERGE INTO docs/02-architecture/SYSTEM.md` | `docs/02-architecture/SYSTEM.md` | Merge architecture, topology, request pipeline, module responsibilities from `System.md` + `Backend_Full_Details` §§1–4,11–12; extract auth/RLS → `SECURITY.md`, FHIR → `INTEROPERABILITY.md`; archive `System.md` or `git mv`+rewrite. |
| `docs/Architecture/Database.md` | `healthdastaanbackend` | PARTLY OUTDATED | `MERGE INTO docs/02-architecture/DATABASE.md` | `docs/02-architecture/DATABASE.md` | Merge schema overview, ERDs, RLS policy groups, `create_app_role.sql` & migration rules (`48` models, `54` enums, `18` migrations); mask Neon host string; cross-link `04-data/DATA_DICTIONARY.md`. |
| `docs/Development Help/DATABASE.md` | `healthdastaanbackend` | OBSOLETE | `ARCHIVE` | `docs/archive/DEV_DATABASE.md` | Older `42`-table duplicate of `Architecture/Database.md`; archive after verifying nothing unique is missing. |
| `docs/Architecture/FYP_Diagrams_Specification.md` | `healthdastaanbackend` | PARTLY OUTDATED | `MERGE INTO docs/02-architecture/DIAGRAMS.md` | `docs/02-architecture/DIAGRAMS.md` | Convert Part 1 system/sequence/ERD/use-case specs into Mermaid diagrams reflecting OTP-first, BFF, outbox, and shared APIs; archive original (`docs/archive/FYP_Diagrams_Specification.md`). |
| `docs/Backend_Full_Details&CurrentState.md` | `healthdastaanbackend` | PARTLY OUTDATED | `MERGE INTO docs/02-architecture/SYSTEM.md` | `docs/02-architecture/SYSTEM.md` | Extract valid facts: §§1–3,11–12 → `00-project/OVERVIEW.md` & `02-architecture/SYSTEM.md`; §§4,6,15,19,22–23 → `02-architecture/SECURITY.md`; §10 & §24 → `02-architecture/INTEROPERABILITY.md`; §§13–14,20–21 → `05-quality/TEST_STRATEGY.md`; §17 → `06-operations/ENVIRONMENTS.md`. Then archive original to `docs/archive/Backend_Full_Details&CurrentState.md`. |
| `docs/DECISIONS.md` | `healthdastaanbackend` | PARTLY OUTDATED | `MERGE INTO docs/07-decisions/DECISIONS.md` | `docs/07-decisions/DECISIONS.md` | Reorder newest-first; keep ADR-001..031 & ADR-BE-001..015; mark superseded ADRs (`ADR-015` RAG, `ADR-016` role link, `ADR-BE-015` FHIR path); reconcile `ADR-030` vs `ADR-BE-006` CNIC encryption. |
| `docs/DEPLOYMENT.md` | `healthdastaanbackend` | PARTLY OUTDATED | `MERGE INTO docs/06-operations/DEPLOYMENT.md` | `docs/06-operations/DEPLOYMENT.md` | Update CI workflows (`.github/workflows/*`), GHCR/Docker/Neon deploy steps, synthetic-only status; extract env vars → `06-operations/ENVIRONMENTS.md` & operational steps → `06-operations/RUNBOOK.md`. |
| `docs/Validation/WEB_AND_APP_VALIDATION_SPECIFICATION.md` | `healthdastaanbackend` | PARTLY OUTDATED | `REWRITE FROM CODE` | `docs/05-quality/VALIDATION_SPEC.md` | Refresh field validation rules directly from `src/modules/*/dto/*.ts`, `common/validators/*`, Zod schemas, and Flutter validators; archive legacy copy (`docs/archive/WEB_AND_APP_VALIDATION_SPECIFICATION.md`). |
| `docs/API/README.md` | `healthdastaanbackend` | OBSOLETE | `ARCHIVE` | `docs/archive/API_README.md` | Replaced by `docs/03-api/README.md` & `docs/03-api/API_CATALOGUE.md` (email trigger table extracted to `02-architecture/SYSTEM.md`). |
| `docs/API/AUTH_APIS.md` | `healthdastaanbackend` | OBSOLETE | `ARCHIVE` | `docs/archive/API_AUTH_APIS.md` | Replaced by `docs/03-api/guides/AUTH.md` (code-verified) & `docs/01-requirements/AUTH_FLOWS.md`. |
| `docs/API/ADMIN_AND_CONTROL_APIS.md` | `healthdastaanbackend` | OBSOLETE | `ARCHIVE` | `docs/archive/API_ADMIN_AND_CONTROL_APIS.md` | Replaced by `docs/03-api/guides/ADMIN.md`. |
| `docs/API/CONSENT_APIS.md` | `healthdastaanbackend` | OBSOLETE | `ARCHIVE` | `docs/archive/API_CONSENT_APIS.md` | Replaced by `docs/03-api/guides/CONSENT.md`. |
| `docs/API/FHIR_APIS.md` | `healthdastaanbackend` | OBSOLETE | `ARCHIVE` | `docs/archive/API_FHIR_APIS.md` | Replaced by `docs/03-api/guides/FHIR.md` & `docs/02-architecture/INTEROPERABILITY.md`. |
| `docs/API/HOSPITAL_AND_CLINIC_APIS.md` | `healthdastaanbackend` | OBSOLETE | `ARCHIVE` | `docs/archive/API_HOSPITAL_AND_CLINIC_APIS.md` | Replaced by `docs/03-api/guides/ORGANIZATIONS.md` & `docs/03-api/guides/SHARED.md`. |
| `docs/API/IDENTITY_APIS.md` | `healthdastaanbackend` | PARTLY OUTDATED | `ARCHIVE` | `docs/archive/API_IDENTITY_APIS.md` | Replaced by `docs/03-api/guides/IDENTITY.md` (merge valid scoring algorithm weights & audit codes into `guides/IDENTITY.md` before archiving). |
| `docs/API/PHR_APIS.md` | `healthdastaanbackend` | OBSOLETE | `ARCHIVE` | `docs/archive/API_PHR_APIS.md` | Replaced by `docs/03-api/guides/PHR.md` & `docs/03-api/guides/SHARED.md`. |
| `docs/Development Help/AUTHENTICATION.md` | `healthdastaanbackend` | OBSOLETE | `ARCHIVE` | `docs/archive/DEV_AUTHENTICATION.md` | Replaced by `docs/01-requirements/AUTH_FLOWS.md` & `docs/03-api/guides/AUTH.md`. |
| `docs/Development Help/AUTH_WEB_AND_APP_INTEGRATION_GUIDE.md` | `healthdastaanbackend` | OBSOLETE | `ARCHIVE` | `docs/archive/DEV_AUTH_WEB_AND_APP_INTEGRATION_GUIDE.md` | Replaced by `docs/01-requirements/AUTH_FLOWS.md` & BFF integration notes in client `docs/ARCHITECTURE.md`. |
| `docs/EMAIL_SERVICE_IMPLEMENTATION_PLAN.md` | `healthdastaanbackend` | OBSOLETE | `ARCHIVE` | `docs/archive/EMAIL_SERVICE_IMPLEMENTATION_PLAN.md` | Completed historical plan; `MailModule` touchpoints documented in `02-architecture/SYSTEM.md` & `06-operations/ENVIRONMENTS.md`. |
| `docs/DOCS_INVENTORY.md` | `healthdastaanbackend` | OBSOLETE | `ARCHIVE` | `docs/archive/DOCS_INVENTORY.md` | Superseded by `docs/DOCS_RESTRUCTURE_PLAN.md` and `docs/README.md`. |
| `src/modules/fhir/README.md` | `healthdastaanbackend` | OBSOLETE | `ARCHIVE` | `docs/archive/SRC_FHIR_README.md` | Valid mapper/code-system specs merged into `02-architecture/INTEROPERABILITY.md` & `03-api/guides/FHIR.md`. |
| `AGENTS.md` | `healthdastaanweb` | PARTLY OUTDATED | `REWRITE FROM CODE` | `AGENTS.md` | Keep at root; D4 updates `Documentation` section & Update Matrix (links to backend hub). |
| `GEMINI.md` | `healthdastaanweb` | CURRENT | `MOVE` | `GEMINI.md` | Keep unchanged at root. |
| `README.md` | `healthdastaanweb` | PARTLY OUTDATED | `REWRITE FROM CODE` | `README.md` | Rewrite concisely: run/test/build scripts, env var names (`.env.example`), links to `docs/README.md` & backend hub. |
| `HEALTHDASTAAN_PROJECT_EXPLANATION_WEB.md` | `healthdastaanweb` | OBSOLETE | `ARCHIVE` | `docs/archive/HEALTHDASTAAN_PROJECT_EXPLANATION_WEB.md` | Pre-stabilization scaffold guide (`/admin`, `mock_role`); move unchanged with archive header. |
| `docs/temp.md` | `healthdastaanweb` | OBSOLETE | `ARCHIVE` | `docs/archive/temp.md` | 98 KB scratch concatenation of Nov 1 backend docs; move to archive with header. |
| `docs/WEB_DETAILS_AND_CURRENT_STATE.md` | `healthdastaanweb` | OBSOLETE | `ARCHIVE` | `docs/archive/WEB_DETAILS_AND_CURRENT_STATE.md` | Verified layout/UX/component facts incorporated into new `docs/ARCHITECTURE.md`, then archived. |
| `docs/theme.md` | `healthdastaanweb` | PARTLY OUTDATED | `MERGE INTO docs/DESIGN_IMPLEMENTATION.md` | `docs/DESIGN_IMPLEMENTATION.md` | Move Clinical Vitality light specs into `docs/DESIGN_IMPLEMENTATION.md` combined with `.dark` & token reality from `src/app/globals.css`, then archive `docs/theme.md` (`docs/archive/theme.md`). |
| `docs/DECISIONS.md` | `healthdastaanweb` | PARTLY OUTDATED | `MERGE INTO docs/DECISIONS.md` | `docs/DECISIONS.md` | Keep web-only ADRs; mark `DEC-002`, `DEC-006`, `DEC-024`, `DEC-031`, `DEC-034` as `Superseded by BFF HttpOnly cookies`. |
| `docs/DEPLOYMENT.md` | `healthdastaanweb` | PARTLY OUTDATED | `REWRITE FROM CODE` | `docs/DEPLOYMENT.md` | Rewrite from `.env.example`, `Dockerfile`, `vercel.json`, `next.config.ts`, and `/api/auth/*` + `/api/proxy/*` topology (`INTERNAL_API_BASE_URL` for BFF SSR/API routes). |
| `AGENTS.md` | `healthdastaanadmin` | PARTLY OUTDATED | `REWRITE FROM CODE` | `AGENTS.md` | Keep at root; D4 updates `Documentation` section & Update Matrix. |
| `GEMINI.md` | `healthdastaanadmin` | CURRENT | `MOVE` | `GEMINI.md` | Keep unchanged at root. |
| `README.md` | `healthdastaanadmin` | PARTLY OUTDATED | `REWRITE FROM CODE` | `README.md` | Rewrite concisely: run/test/build scripts, routes (`/identity`, `/organizations`, `/verification`), env vars, links to `docs/README.md` & backend hub. |
| `docs/ADMIN_FRONTEND_CURRENT_STATE.md` | `healthdastaanadmin` | PARTLY OUTDATED | `MERGE INTO docs/ARCHITECTURE.md` | `docs/ARCHITECTURE.md` | Extract confirmed RBAC matrix, `/identity` workflows, `/verification`, `/organizations`, & anti-FOUC theme details into fresh `docs/ARCHITECTURE.md`; remove false `SameSite=Lax` / `"Production-Ready"` claims; archive original (`docs/archive/ADMIN_FRONTEND_CURRENT_STATE.md`). |
| `docs/DECISIONS.md` | `healthdastaanadmin` | PARTLY OUTDATED | `MERGE INTO docs/DECISIONS.md` | `docs/DECISIONS.md` | Trim to admin-specific ADRs; mark `ADR 004/012/016` storage claims `Superseded by BFF HttpOnly SameSite=Strict proxy` and mark `ADR 017` (MFA) as `Accepted – implementation pending (S2-01)`. |
| `docs/DEPLOYMENT.md` | `healthdastaanadmin` | PARTLY OUTDATED | `REWRITE FROM CODE` | `docs/DEPLOYMENT.md` | Fix `/health` probe → `/api/health` (Next.js) / `/v1/health` (backend), remove Redis, document BFF `INTERNAL_API_BASE_URL` vs `NEXT_PUBLIC_*`, `next.config.ts` standalone output. |
| `AGENTS.md` | `healthdastaanmobileapp` | PARTLY OUTDATED | `REWRITE FROM CODE` | `AGENTS.md` | Keep Mandatory Security Rule & `SECURITY_DECISIONS.md` pointer; D4 updates `Documentation` section & Update Matrix. |
| `GEMINI.md` | `healthdastaanmobileapp` | CURRENT | `MOVE` | `GEMINI.md` | Keep unchanged at root. |
| `README.md` | `healthdastaanmobileapp` | PARTLY OUTDATED | `REWRITE FROM CODE` | `README.md` | Update directory map (`phr`, `consent`, `onboarding`, `doctor` role flows), flavors (`env/*.json`), `flutter` commands, links to `docs/README.md` & backend hub. |
| `docs/SECURITY_DECISIONS.md` | `healthdastaanmobileapp` | PARTLY OUTDATED | `REWRITE FROM CODE` | `docs/SECURITY_DECISIONS.md` | Keep at `docs/SECURITY_DECISIONS.md` per mobile `AGENTS.md`; fix `SEC-006`/`GAP-04` (GoRouter guard is ACTIVE), `GAP-03` (`encryptedSharedPreferences: true` NOT yet passed in `secure_storage_service.dart:18-20`), `hospital_admin` → `org_staff`, and Redis reference. |
| `docs/BACKEND_LOCAL.md` | `healthdastaanmobileapp` | PARTLY OUTDATED | `MERGE INTO docs/LOCAL_DEVELOPMENT.md` | `docs/LOCAL_DEVELOPMENT.md` | Rename with `git mv`; remove Redis from compose list, update Android emulator `10.0.2.2:3000` & Status screen navigation path. |
| `docs/MobileApp_Full_Details&Current_State.md` | `healthdastaanmobileapp` | PARTLY OUTDATED | `MERGE INTO docs/ARCHITECTURE.md` | `docs/ARCHITECTURE.md` | Extract confirmed Clean Architecture, Riverpod providers, GoRouter tree, features & tests into `docs/ARCHITECTURE.md` (with `awaiting_approval_screen`, `shared_patients_screen`, `emergency_contacts_screen`, Urdu `app_ur.arb`); archive original (`docs/archive/MobileApp_Full_Details&Current_State.md`). |
| `ios/Runner/Assets.xcassets/LaunchImage.imageset/README.md` | `healthdastaanmobileapp` | CURRENT | `MOVE` | `ios/Runner/Assets.xcassets/LaunchImage.imageset/README.md` | Keep Xcode asset boilerplate unchanged in place. |

---

## 5. New Files to Create & Contents Specification

### 5.1 Backend Documentation Hub (`healthdastaanbackend`)

| Target File | Created When | Content Scope & Sources |
|---|---|---|
| `CHANGELOG.md` | **D2** | Keep-a-Changelog format summarizing 2026-12-03..05 stabilization work from `git log` (P2–P4, CI/RLS/FHIR outbox, open `[Unreleased]`). |
| `.github/pull_request_template.md` | **D4** | Summary, UC IDs (`UC-xx`, `UC-Mx-yy`), tests run + results, documentation update matrix checkboxes, design-system & screenshot checks. |
| `docs/README.md` | **D2** | Complete index table (`doc \| purpose \| status \| last updated`) grouped by `00-project`..`08-fyp`, plus `"Where to find what"` quick lookup (lists Planned entries `AUTH_FLOWS.md`, `UX_STANDARDS.md`, `DESIGN_SYSTEM.md`, `ERROR_CATALOGUE.md`, `APPOINTMENTS.md` clearly marked `Planned`). |
| `docs/00-project/OVERVIEW.md` | **D2 / F3** | Problem statement, objectives, stakeholders, scope (synthetic only), modules `M0–M10` status from `REQUIREMENTS_TRACEABILITY_MATRIX.md`, system stack. |
| `docs/00-project/ROADMAP.md` | **D2 / F3** | FYP-I delivered scope vs M7 FYP-I lean appointments vs FYP-II 10-week plan (FHIR ingestion, instant doctors, AI ranking, mental health persistence, ratings, reminders) & AMTRA. |
| `docs/00-project/GLOSSARY.md` | **D2 / U1** | Single canonical term per domain concept (`Doctor`/`Practitioner`, `Clinic/Hospital`/`Organization`, `PHR`, `Consent`, `Read/Write Access`, `Outbox`, `MPI`, English + Urdu terms). |
| `docs/01-requirements/AUTH_FLOWS.md` | **S2-1** | *(D2 creates folder/index `"Planned"`)* — Cross-app auth, OTP-first signup, practitioner credential session, Admin MFA TOTP, error state codes, session rules. |
| `docs/01-requirements/UX_STANDARDS.md` | **U1** | *(D2 creates folder/index `"Planned"`)* — Voice/tone, terminology, PK date/time/currency/CNIC/phone formats, forms, states, destructive confirmations, a11y, RTL, UI privacy. |
| `docs/02-architecture/SECURITY.md` | **D2** | Zero-trust principles, JWT + `fid` family rotation, `JwtStrategy` (`client_credentials` + `User`), `RolesGuard` sub-role RBAC, RLS (`healthdastaan_app`, fail-closed `consents`/`audit_log`/`patients`), CNIC AES-256-GCM + HMAC lookup, BFF `HttpOnly` architecture, SSRF/file validators, audit trail, open `S2-01` Admin MFA blocker. |
| `docs/02-architecture/INTEROPERABILITY.md` | **D2** | HL7 FHIR R4 architecture, 8 mapped resources (`Patient` incl. `contact`, `Encounter`, `Observation`, `Condition`, `MedicationRequest`, `MedicationStatement`, `AllergyIntolerance`, `DocumentReference`), `fhir_sync_outbox` + `OutboxUtil` + `processOutboxBatch`, CNIC masking (`BR-M5-06`), strict backend-only HAPI boundary, planned ingestion (`M5-01..09`). |
| `docs/02-architecture/DESIGN_SYSTEM.md` & `design-tokens.json` | **U1** | *(D2 indexes as `"Planned"`)* — Shared Clinical Vitality light/dark palette with WCAG contrast ratios, typography (`Plus Jakarta Sans` + `Noto Nastaliq Urdu`), spacing, components, status chips. |
| `docs/03-api/README.md` | **D2** | How to read `openapi.json` & `/v1/docs` Swagger, standard success & `ErrorResponseDto` envelopes (`{ statusCode, errorCode, message, requestId }`), pagination meta, ISO 8601 UTC dates, `snake_case` enums, UUID v4 IDs, throttle limits, versioning. |
| `docs/03-api/ERROR_CATALOGUE.md` & `error-codes.json` | **U1** | *(D2 indexes as `"Planned"`)* — Complete backend `errorCode` registry + HTTP status + English/Urdu messages + client actions. |
| `docs/03-api/guides/{AUTH,CONSENT,PHR,SHARED,FHIR,IDENTITY,ORGANIZATIONS,ADMIN}.md` | **D2** | Fresh concise per-module endpoint guides generated from NestJS controllers/DTOs & `openapi.json` (plus `APPOINTMENTS.md` later in `M7-1`), replacing archived `docs/API/*`. |
| `docs/05-quality/TEST_STRATEGY.md` | **D2** | Test pyramid (`jest` unit, `jest-e2e` + `test/zero-trust.e2e-spec.ts` contract parity, `database-rls.e2e-spec.ts` w/ `RUN_DB_TESTS=true`, `vitest`, `playwright`, `flutter_test`), Neon dev-branch isolation, how to run checks safely. |
| `docs/06-operations/ENVIRONMENTS.md` | **D2** | Full env variable reference from `.env.example` (DB `DATABASE_URL` vs `DATABASE_URL_APP`, JWT/CNIC keys, R2/S3, HAPI, Resend optional key, AI service, CORS/Throttle) across local/dev/staging/prod without real hostnames or secrets. |
| `docs/06-operations/RUNBOOK.md` | **D2** | `create_app_role.sql` `NOBYPASSRLS` setup, Prisma migrate deploy & seed commands, demo branch safety, outbox recovery, future MFA admin enrollment (`S2-2`). |
| `docs/08-fyp/{REPORT_MAP,DEMO_SCRIPT,USER_GUIDES,SLIDES_OUTLINE}.md` | **F3 / F4** | *(D2 creates folder & `"Planned"` index entries)* — FYP-I report chapter map, 12–15 min demo script, end-user visual guides, slide outline. |

### 5.2 Client Repositories (`healthdastaanweb`, `healthdastaanadmin`, `healthdastaanmobileapp`)

| Repo | Target File | Content Scope |
|---|---|---|
| All 3 clients | `docs/README.md` | Local doc index (`doc \| purpose \| status \| last updated`) + relative and GitHub links to backend hub `../healthdastaanbackend/docs/README.md`. |
| All 3 clients | `docs/ARCHITECTURE.md` | Written strictly from current code: purpose, stack versions, folder tree, complete route/screen inventory mapped to backend APIs, auth/session BFF (`HttpOnly`, allowlists) or `TokenStorage` + `AuthRouterNotifier`, state management, error handling, i18n/RTL, testing, and `"Planned (not implemented)"` gaps. |
| All 3 clients | `docs/DESIGN_IMPLEMENTATION.md` | Exact current UI implementation from code (`globals.css` / `app_theme.dart` colors light & dark, fonts, spacing/shadows, icon library, component wrappers, UI inconsistencies to fix in `U1–U3`). |
| All 3 clients | `CHANGELOG.md` | Keep-a-Changelog format documenting 2026-12-03..05 BFF, RTL, contract alignment, and CI hardening work from `git log`. |
| All 3 clients | `.github/pull_request_template.md` | *(D4)* — Summary, UC IDs, test outputs, client doc matrix + screenshots + design-system checklist. |

---

## 6. Information Existing Only in Code (Missing from All Docs)

1. **Schema Growth & M7/Future Tables (`prisma/schema.prisma` = `48` models, `54` enums):**
   - `DATA_DICTIONARY.md` stops at `47` tables / `52` enums (Section 4 heading says `44`), omitting **`fhir_sync_outbox`** (`model FhirSyncOutbox` + `enum FhirSyncStatus`, migrations `20261204120000` and `20261204130000`).
   - `docs/Architecture/Database.md` (`44` tables) and `Development Help/DATABASE.md` (`42` tables) omit `pending_registrations`, `patient_contacts`, `medication_dose_logs`, `fhir_sync_outbox`, `consents.access_type`, and several enums (`AllergyCategory`, `AllergyType`, `AllergyCriticality`, `AllergyVerificationStatus`, `ConsentAccessType`, `FhirSyncStatus`).
   - **Pre-created unimplemented M7/M6/M8/M10 tables & empty stub controllers in code:** `availability_slots`, `appointments`, `ratings`, `encounters.appointment_id` (`AppointmentsController` has 0 routes), `mood_entries`, `assessments`, `ai_conversations`, `care_plans`, `goals`, `recommendations`, `recommendation_feedback`, `knowledge_chunks`, `patient_embeddings`, `immunizations`, `procedures`, `extraction_queue`, `reminders`, `lifestyle_log`, `device_tokens` (`MentalHealthController` and `NotificationsController` have 0 routes).
2. **BFF Auth Endpoints & Strict Proxy Allowlists (completely absent from Web/Admin docs):**
   - **`healthdastaanweb`:** `src/app/api/auth/{login,logout,me,refresh}/route.ts` and `src/app/api/proxy/[...path]/route.ts`; `BFF_PROXY_ALLOWLIST` in `src/lib/bff-allowlist.ts` (`18` exact rules covering `/v1/auth/{me,switch-role,register/practitioner,verify-otp,resend-otp,forgot-password,reset-password}`, `/v1/practitioners/me`, `/v1/organizations/{register,me/api-clients,me/api-clients/:uuid}`, `/v1/consents/received`, `/v1/shared/patients/*`, `/v1/fhir/patients/:uuid/$everything`, `/v1/fhir/:resourceType/:uuid`, `/v1/health(/ready)?`); CSRF origin guard (`403 CSRF_FORBIDDEN`); `Cache-Control: no-store`.
   - **`healthdastaanadmin`:** `app/api/proxy/[...path]/route.ts` + `ADMIN_PROXY_ALLOWLIST` in `lib/bff-allowlist.ts` (`23` exact rules covering `/auth/*`, `/admin/users/*`, `/admin/admins/*`, `/admin/feature-flags/*`, `/admin/audit-logs`, `/admin/practitioners/*`, `/admin/organizations/*`, `/identity/*`), `VALID_ADMIN_ROLES` set (`admin`, `super_admin`, `verification_admin`, `support_admin`, `compliance_admin`, `api_control_admin`), `HttpOnly; Secure; SameSite=Strict` cookie config (`hd_admin_token`, `hd_admin_refresh`).
3. **Backend Feature Flags Registry (`src/modules/feature-flags/` & `prisma/seed.ts`):**
   - Exact `9` seeded keys: `auth.register.patient`, `auth.register.practitioner`, `auth.login`, `auth.forgot_password`, `appointments.create`, `phr.document_upload`, `organizations.register`, `consents.grant`, `consents.withdraw`.
   - Undocumented runtime details: `FeatureFlagsService` in-memory `cache` with `CACHE_TTL_MS`, fail-open default `{ isEnabled: true }` when a flag row is absent, `FeatureFlagsGuard` HTTP `503 ServiceUnavailableException` message format, and **missing non-disableable safeguard validation** in `setFlagStatus` (`feature-flags.service.ts:144-160`).
4. **Error Envelope & In-Code Error Codes (`GlobalExceptionFilter` & Services):**
   - `src/common/filters/global-exception.filter.ts` emits `{ statusCode, errorCode, message, requestId }`, maps HTTP statuses (`BAD_REQUEST`..`SERVICE_UNAVAILABLE`), maps Prisma `P2002`→`CONFLICT`, `P2025`→`NOT_FOUND`, `P2003`→`BAD_REQUEST`, other Prisma→`DATABASE_ERROR`.
   - Domain `errorCode` literals scattered in `src/` with no `ERROR_CATALOGUE.md` or client i18n map: `ACCOUNT_EXISTS`, `DECISION_ALREADY_RECORDED`, `DUPLICATE_REGISTRATION_NUMBER`, `PRACTITIONER_NOT_APPROVED`, `REGISTRATION_CONFLICT`, `REJECTION_REASON_REQUIRED`, `USER_NOT_VERIFIED` (+ `CSRF_FORBIDDEN` in Web/Admin BFF).
5. **Implemented UI Themes, Dark Palettes & Fonts Across the 3 Clients:**
   - **Web (`src/app/globals.css`):** Full Clinical Vitality light variables (`--surface: #f7f9ff`, `--primary: #002654`, `--primary-alt: #0b3c78`, `--secondary: #006b5f`, `--secondary-cyan: #00a896`, `--secondary-aqua: #00b4d8`, `--secondary-glow: #0ed2b0`, `--tertiary: #002e1c`, `--tertiary-emerald: #00875a`, `--tertiary-leaf: #10b981`, `--error: #ba1a1a`), `.dark` theme tokens (`--background: #0b131e`, `--surface-container-lowest: #0e1724`, `--surface-container: #162436`, `--card: #111c2a`, `--card-border: #1e3046`), `--shadow-level-1..3`, `--ease-apple`, `--brand-gradient`.
   - **Admin (`app/globals.css`):** `--clinical-*` CSS custom properties, including undocumented `--clinical-warning: #b45309`, `--clinical-warning-container: #fef3c7`, `--clinical-*-fixed*` tokens, and `.dark` Deep Oceanic Slate tokens (`--clinical-surface: #0b131e`).
   - **Mobile (`lib/app/theme/app_theme.dart`):** `ClinicalVitalityColors` `ThemeExtension`, `AppTheme.brandAccent (#D29538)` gold accent (divergent from Web/Admin), `darkPrimary (#8DA8DE)`, `darkSecondary (#9CEFDF)`, `darkTertiary (#86B299)`, `darkError (#FF6B6B)`, `GoogleFonts.plusJakartaSans` scale (`displayLarge` 28pt to label), plus Urdu localization in `lib/core/l10n/arb/app_ur.arb`.
6. **Client Page Inventory & Planned Scaffolds vs Live Routes:**
   - Web has `25` page routes + `5` API routes (`vercel.json` CSP/security headers, `next.config.ts`), including placeholder scaffolds `/doctor/schedule` ("Phase 2 Rollout"), `/doctor/mental-health`, `/org/reports` ("Coming Soon"), `/org/settings` ("Coming Soon").
   - Mobile `app_router.dart` (`27` `GoRoute`s + `5` shell tabs) includes `AwaitingApprovalScreen`, `SharedPatientsScreen`, `SharedPatientSummaryScreen`, `EmergencyContactsScreen`, and active `AuthRouterNotifier` (`auth_guard.dart`) — none reflected accurately in `MobileApp_Full_Details&Current_State.md` or `README.md`.
7. **Hardcoded Repo Paths in Backend Tooling & Tests:**
   - `scripts/export-openapi.ts:39` hardcodes `docs/contracts/openapi.json` (`D2` must change to `docs/03-api/openapi.json`).
   - `test/zero-trust.e2e-spec.ts:501,520` hardcodes `../docs/contracts/openapi.json` and `../docs/contracts/API_CATALOGUE.md` (`D2` must update to `../docs/03-api/...`).
   - `test/database/database-rls.e2e-spec.ts` gates RLS verification behind `RUN_DB_TESTS=true` + `DATABASE_URL_APP` (`NOBYPASSRLS` via `prisma/sql/create_app_role.sql`).

---

## 7. Wrong Facts in Current Docs (`file:line`, Wrong Claim, Code Truth)

### 7.1 `healthdastaanbackend`

| `file:line` | Wrong Claim in Current Doc | Correct Fact from Code |
|---|---|---|
| `README.md:65-69` | Links `docs/API/*.md` as canonical API docs and omits `docs/contracts/*` and `healthdastaanadmin`. | `docs/API/*` are obsolete; contracts live in `docs/contracts/` (moving to `03-api/`) and `healthdastaanadmin` is the separate Admin portal. |
| `CONTRIBUTING.md:56` | Claims all patient-related tables must include `organization_id` and `patient_id` composite scoping. | `patients`, `patient_contacts`, etc. do not require `organization_id` (`patients.created_by_organization_id` is nullable for self-registered patients). |
| `CONTRIBUTING.md:64-65` | Claims CNIC values must **only** be stored as keyed HMAC hashes (`CNIC_HMAC_SECRET`). | Code uses **both** `lookupHash` (HMAC-SHA256 for indexed lookup) and AES-256-GCM encryption (`CNIC_ENCRYPTION_KEY`) in `cnic-crypto.util.ts`. |
| `docs/API/AUTH_APIS.md:29,176,518-555` | Teaches Next.js `localStorage.getItem('access_token')` / `localStorage.setItem(...)` and `POST /v1/auth/verify-otp` via `userId` on pre-OTP permanent user records. | Web/Admin store zero tokens in `localStorage` (BFF `HttpOnly` cookies); patient & practitioner registration use `pending_registrations` (OTP-first) and support `challengeId`/`identifier`/`resend-otp` and `403 PRACTITIONER_NOT_APPROVED`. |
| `docs/API/CONSENT_APIS.md:40-41,188,236` | Lists `GET /v1/consents/access-log/me`, omits `accessType` (`read`/`write`), and cites invalid roles `facility_admin`, `doctor`, `nurse`. | Only `GET /v1/access-log/me` exists (`AccessLogController`); `Consent` has `accessType: 'read' \| 'write'`; real `UserRole` values are `patient`, `practitioner`, `org_staff`, `admin`. |
| `docs/API/FHIR_APIS.md:37,62,167-182` | Documents `POST /v1/fhir/patients/:id/sync`, `/v1/fhir/patients/:id/$everything` for patient self-export, and raw CNIC `"42101-1234567-1"`. | `FhirController` has NO `/sync` route (uses `fhir_sync_outbox` automatically); patients call `GET /v1/fhir/me/$everything`; CNIC is never exposed unmasked in FHIR payloads. |
| `src/modules/fhir/README.md:42,118,130` | Same claims: manual `POST .../sync` and patient access to `/patients/:id/$everything`. | `FhirController` (`src/modules/fhir/fhir.controller.ts:28-90`) only exposes `health`, `me/$everything`, `patients/:id/$everything`, and `:resourceType/:id`. |
| `docs/API/HOSPITAL_AND_CLINIC_APIS.md:22,223` | Claims independent practitioners automatically get a `verified` clinic on registration and cites role `org_owner`. | Independent practitioners get a `pending` solo `Organization` requiring admin approval (`403 PRACTITIONER_NOT_APPROVED`); `UserRole` uses `org_staff`. |
| `docs/API/PHR_APIS.md:26,40-55` | Documents `/v1/phr/encounters` and `/v1/phr/medication-requests` as accessible for patient/clinician writes. | `PhrController` requires `@Roles('patient')` and blocks patients from creating encounters/medication-requests (`403`); clinicians must use `/v1/shared/patients/*`. |
| `docs/Development Help/AUTHENTICATION.md:76-160` | Instructs pre-OTP permanent `users` inserts and silent email/phone role-linking. | Patient & practitioner signup use `pending_registrations` (`auth.service.ts:83-325`); dual-role addition requires authenticated `POST /v1/auth/roles/practitioner` (`@Roles('patient')`). |
| `docs/Development Help/AUTH_WEB_AND_APP_INTEGRATION_GUIDE.md:137,412-550` | Teaches Next.js Axios `localStorage` auth + direct backend calls and phantom `GET /v1/phr/records`. | Web uses BFF `HttpOnly` cookies (`/api/auth/*`, `/api/proxy/*`); `/v1/phr/records` does not exist. |
| `docs/Architecture/Database.md:12,351` | States `44` tables and embeds a concrete Neon endpoint host string `ep-gentle-bread-...`. | `prisma/schema.prisma` has **`48` models** and **`54` enums**; hostnames must never appear in architecture docs (`Development Help/DATABASE.md:12` also falsely claims `42` tables). |
| `docs/Backend_Full_Details&CurrentState.md:4,121-122,620,642,680` | Claims `"Production-Ready"`, `44-Table`, `Auth = M0`, `PHR = M1`, `/v1/consents/access-log/me`, `POST /v1/fhir/patients/:id/sync`, and embeds stale Admin state. | System is synthetic-only pre-release; `48` Prisma models; Auth=`M1`, PHR=`M4` in SRS; `/v1/consents/access-log/me` and `POST .../sync` were removed in P4. |
| `docs/DEPLOYMENT.md:81,172` | Claims `8` migrations and checked Production Readiness Checklist. | `prisma/migrations/` has **`18` migrations** (`migration_lock.toml` + `17` SQL migrations); release gates G3/G5 are not passed yet. |
| `docs/contracts/API_CATALOGUE.md:30,47` | Section 2 heading says `(83 Routes)` and row 47 says `JwtStrategy.validate` rejects `client_credentials` unconditionally. | Line 4 and `openapi.json` contain **`106` operations / `82` paths**; `JwtStrategy.validate` (`jwt.strategy.ts:48-67`) explicitly handles `payload.type === 'client_credentials'`. |
| `docs/contracts/DATA_DICTIONARY.md:1,4,25,60` | Lists `47` tables / `52` enums (and §4 heading says `44` tables). | `prisma/schema.prisma` currently has **`48` models** and **`54` enums** (missing `fhir_sync_outbox` / `FhirSyncStatus` added in P4). |

### 7.2 `healthdastaanweb`

| `file:line` | Wrong Claim in Current Doc | Correct Fact from Code |
|---|---|---|
| `README.md:8,28,216` | Claims `Next.js 15`, `/login` with `"dev mock quick-switch"`, and instructs calling `apiClient.get('/v1/doctor/consultations')`. | Uses `next` `^16.4.6` (`package.json:24`), has no mock quick-switch, uses BFF `/api/auth/login` + `/api/proxy/*`, and `/v1/doctor/consultations` does not exist. |
| `HEALTHDASTAAN_PROJECT_EXPLANATION_WEB.md:45,73,95,163-169,261-267` | Teaches `/admin` portal inside `healthdastaanweb`, `mock_role` cookies, `UserRole: "doctor" \| "org" \| "admin"`, and phantom `/v1/doctor/patients` & `/v1/org/departments`. | `src/app/admin/` was removed (separate `healthdastaanadmin` repo); real roles are `practitioner` / `org_staff`; no `mock_role` exists; `/v1/shared/patients` and `/v1/organizations/me/api-clients` are used. |
| `docs/WEB_DETAILS_AND_CURRENT_STATE.md:39,91,101` | Claims `session-store.ts` persists tokens in `sessionStorage`, direct browser backend calls, and practitioner auto-provisions verified clinic practice. | BFF stores tokens exclusively in `HttpOnly` cookies (`/api/auth/*`, `/api/proxy/[...path]`); `session-store.ts` holds non-secret UI/user cache and BFF session refresh only; pending practitioners require admin approval. |
| `docs/DECISIONS.md:216,283,323-328` | `DEC-024`, `DEC-031`, `DEC-034` prescribe client-written JS cookies/`localStorage`/`sessionStorage` (`hd_access_token`). | Superseded by server-side BFF `HttpOnly` cookie routes (`src/app/api/auth/*`, `src/lib/bff-cookies.ts`). |
| `docs/DEPLOYMENT.md:55-58,116,156` | Assumes browser fetches `NEXT_PUBLIC_API_BASE_URL` directly. | Browser fetches same-origin `/api/auth/*` and `/api/proxy/*`; Next.js server routes forward to `INTERNAL_API_BASE_URL` / backend. |
| `docs/temp.md:1-1900` | Uncontrolled scratch copy of Nov 1 backend docs calling `GET /v1/phr/records` and storing JWTs in `localStorage`. | Not a web document; endpoints & browser storage pattern are forbidden by `AGENTS.md`. |

### 7.3 `healthdastaanadmin`

| `file:line` | Wrong Claim in Current Doc | Correct Fact from Code |
|---|---|---|
| `README.md:15,260` | Mentions `lib/storage.ts` storage usage, client-side guards, and `"login quick-fill panel"`. | Auth uses BFF `/api/proxy/[...path]` with `HttpOnly; Secure; SameSite=Strict` cookies (`hd_admin_token`, `hd_admin_refresh`), `middleware.ts` calls backend `/auth/me`, `lib/storage.ts` is a no-op cleanup helper, and no quick-fill panel exists. |
| `docs/ADMIN_FRONTEND_CURRENT_STATE.md:4,385-389` | Claims `"Production-Ready"`, and claims `lib/storage.ts` sets `SameSite=Lax` cookies in JS via `window.location.protocol`. | BFF `app/api/proxy/[...path]/route.ts:22-38` sets **`HttpOnly; Secure; SameSite=Strict`** server-side cookies; `lib/storage.ts:1-20` is a no-op; Admin MFA is still unimplemented (`S2-01`). |
| `docs/DEPLOYMENT.md:29,78-84,281` | Diagrams include `Redis Clusters`, assumes browser calls `NEXT_PUBLIC_API_BASE_URL`, and probes `/health`. | Backend has no Redis; browser calls same-origin `/api/proxy/*`; Admin exposes `/api/health` (`app/api/health/route.ts`) and backend uses `/v1/health`. |
| `docs/DECISIONS.md` (`ADR 004, 012, 016, 017`) | Describes JS-managed cookies/localStorage and implies Admin MFA is enforced. | Superseded by `HttpOnly` BFF proxy; Admin MFA is still unimplemented in code (`auth.service.ts:470`). |

### 7.4 `healthdastaanmobileapp`

| `file:line` | Wrong Claim in Current Doc | Correct Fact from Code |
|---|---|---|
| `docs/SECURITY_DECISIONS.md:67,84` | `SEC-006` (`Proposed`) and `GAP-04` (`Open`) state GoRouter lacks a global auth redirect guard. | `lib/app/router/auth_guard.dart` (`AuthRouterNotifier.redirect`) and `app_router.dart:48-49` ALREADY implement and enforce the global redirect guard. |
| `docs/SECURITY_DECISIONS.md:83,153` | `GAP-03` (`Closed`) and Change Log state `AndroidOptions(encryptedSharedPreferences: true)` was added. | `lib/core/storage/secure_storage_service.dart:17-20` ONLY configures `iOptions: IOSOptions(...)`; `aOptions` is **missing** (remains open until `S2-3`). |
| `docs/SECURITY_DECISIONS.md:41,96` | Cites `hospital_admin` role and `Redis/cache layer`. | Backend uses `org_staff` (`UserRole`) and Nest `@nestjs/throttler` without Redis. |
| `docs/BACKEND_LOCAL.md:29` | Claims `docker compose` starts `Redis`. | `healthdastaanbackend/docker-compose.yml` has PostgreSQL, MinIO, AI service, and backend — no Redis. |
| `docs/MobileApp_Full_Details&Current_State.md:14,84,158,205` | Uses `hospital_admin`, cites pre-OTP/flat `/v1/phr/*`, omits `AwaitingApprovalScreen`, `SharedPatientsScreen`, and `EmergencyContactsScreen`. | `app_router.dart` includes `/auth/awaiting-approval`, `/phr/contacts`, and shared patient screens; auth/consent models were aligned in `0d49e78`. |
| `README.md:16,55-63` | Minimizes doctor flows and omits `onboarding`, `phr`, `consent`, and `doctor` presentation layers in folder map. | App supports Patient and Practitioner roles including `shared_patients_screen.dart`, `received_consents_screen.dart`, `awaiting_approval_screen.dart`, and `app_ur.arb`. |

---

## 8. `AGENTS.md` Update Matrix (For Step D4 Across All 4 Repos)

Every `AGENTS.md` (backend, web, admin, mobile) must add a **`## Documentation`** section containing this mandatory update matrix. **Rule:** *No task is finished until every affected document in the matrix is updated in the same branch (`Last updated`, `docs/README.md`, and `CHANGELOG.md`).*

| Type of Change | Documents to Update in the Same Branch |
|---|---|
| Endpoint added, changed, or removed (route, DTO, status, response shape) | `healthdastaanbackend`: `docs/03-api/openapi.json` (`npm run openapi:export`), `docs/03-api/API_CATALOGUE.md`, matching guide in `docs/03-api/guides/<area>.md`; affected client: `docs/ARCHITECTURE.md` (routes & BFF allowlist) |
| Error code added or changed | `docs/03-api/ERROR_CATALOGUE.md`, `docs/03-api/error-codes.json`, and client locale/error maps (`messages/en.json` & `ur.json` on web; admin error map; mobile `lib/core/l10n/arb/app_*.arb`) |
| Database table, column, enum, migration, or RLS policy changed | `docs/04-data/DATA_DICTIONARY.md` and `docs/02-architecture/DATABASE.md` (and `docs/02-architecture/DIAGRAMS.md` if core ERD changes) |
| Business rule, role gate, or auth/approval flow changed | `docs/01-requirements/USE_CASES.md` and/or `docs/01-requirements/AUTH_FLOWS.md` |
| Security control, BFF cookie/allowlist, encryption, MFA, or mobile keystore/guard changed | `healthdastaanbackend/docs/02-architecture/SECURITY.md`; client `docs/ARCHITECTURE.md`; and for mobile: `healthdastaanmobileapp/docs/SECURITY_DECISIONS.md` (same PR mandatory) |
| Client screen, route, navigation tab, or BFF proxy route added/changed | That client's `docs/ARCHITECTURE.md` (and `healthdastaanweb`/`admin` `.env.example` / `docs/DEPLOYMENT.md` if env vars change) |
| Design token, color, font, spacing, or shared UI component changed | Hub `docs/02-architecture/DESIGN_SYSTEM.md` + `design-tokens.json`, `docs/01-requirements/UX_STANDARDS.md` (if UX pattern changes), and that client's `docs/DESIGN_IMPLEMENTATION.md` |
| Architectural or technical decision made or superseded | Relevant repo's `DECISIONS.md` (`docs/07-decisions/DECISIONS.md` in backend; `docs/DECISIONS.md` in web/admin; `docs/SECURITY_DECISIONS.md` in mobile) |
| Defect or cross-stack mismatch found or fixed | `healthdastaanbackend/docs/05-quality/DEFECTS.md` |
| Test suite, E2E run, or verification gate executed | `healthdastaanbackend/docs/05-quality/REQUIREMENTS_TRACEABILITY_MATRIX.md` and `docs/05-quality/reports/TEST_REPORT_<YYYY-MM-DD>.md` |
| Deployment config, Docker, CI workflow, or env var changed | Relevant repo's `DEPLOYMENT.md` (`docs/06-operations/DEPLOYMENT.md` + `ENVIRONMENTS.md` / `RUNBOOK.md` in backend; `docs/DEPLOYMENT.md` or `docs/LOCAL_DEVELOPMENT.md` in clients) |
| **Every merged prompt / PR (mandatory)** | Changed repo's `CHANGELOG.md`, `"Last updated"` header on touched docs, and `docs/README.md` index dates |
