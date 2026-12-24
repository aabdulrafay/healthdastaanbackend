# HealthDastaan Documentation Hub

> **Status:** Current · **Last updated:** 2026-12-24 · **Owner:** Abdul Rafay · **Source of truth for:** Master index and lookup guide for all HealthDastaan documentation across backend and clients

## Phase 2 UX refinement

[Phase 2 client verification](05-quality/reports/TEST_REPORT_2026-12-24.md) covers registration, theme and accessibility checks.

`healthdastaanbackend/docs/` is the **single documentation hub** for the HealthDastaan platform. Client repositories (`healthdastaanweb`, `healthdastaanadmin`, `healthdastaanmobileapp`) maintain concise repository-specific architecture, design-implementation, decision, and deployment docs and link back here for requirements, standards, API contracts, data dictionary, and quality tracking.

---

## Where to Find What

| If you need... | Go to |
|---|---|
| Service quick start, Docker, scripts, project layout | [Root README](../README.md) |
| Engineering & Zero-Trust rules | [AGENTS.md](../AGENTS.md) · [CLAUDE.md](../CLAUDE.md) · [CONTRIBUTING.md](../CONTRIBUTING.md) |
| Recent changes (Dec 3–5 stabilization onward) | [CHANGELOG.md](../CHANGELOG.md) |
| What is built vs planned (M0–M10, FYP-I vs FYP-II) | [Project Overview](00-project/OVERVIEW.md) · [Roadmap](00-project/ROADMAP.md) |
| Canonical domain terms (English & Urdu) | [Glossary](00-project/GLOSSARY.md) |
| Full functional & non-functional requirements | [UNIFIED_SRS_v6.md](01-requirements/UNIFIED_SRS_v6.md) · [M1-M10_TEAM_REVIEW.md](01-requirements/M1-M10_TEAM_REVIEW.md) |
| Approved CR-02 refinement requirements | [CR-02_REFINEMENT_RULES.md](01-requirements/CR-02_REFINEMENT_RULES.md) — approved by supervisor 2026-12-09 |
| Priority stabilization workflows (`UC-01..UC-12`) | [USE_CASES.md](01-requirements/USE_CASES.md) |
| Auth flows / UX rules | [Auth flows](01-requirements/AUTH_FLOWS.md) · [01-requirements/UX_STANDARDS.md](01-requirements/UX_STANDARDS.md) |
| System topology, modules, request lifecycle, emails | [System Architecture](02-architecture/SYSTEM.md) · [Mermaid Diagrams](02-architecture/DIAGRAMS.md) |
| Database schema summary, RLS policies, migrations | [Database Architecture](02-architecture/DATABASE.md) · [Data Dictionary](04-data/DATA_DICTIONARY.md) |
| Security posture, JWT/RLS/CNIC crypto, BFF, blockers | [Security Architecture](02-architecture/SECURITY.md) |
| HL7 FHIR R4 mapping, outbox sync, HAPI boundary | [Interoperability Architecture](02-architecture/INTEROPERABILITY.md) |
| API conventions, envelopes, Swagger, OpenAPI | [API Overview](03-api/README.md) · [API Catalogue](03-api/API_CATALOGUE.md) · [openapi.json](03-api/openapi.json) |
| Endpoint guides per domain module | [03-api/guides/](03-api/guides/AUTH.md) (`AUTH`, `CONSENT`, `PHR`, `SHARED`, `FHIR`, `IDENTITY`, `ORGANIZATIONS`, `ADMIN`) |
| Validation rules (DTOs, CNIC, phone, files) | [Validation Specification](05-quality/VALIDATION_SPEC.md) |
| Shared backend validation contract | [Validation Rules](03-api/VALIDATION_RULES.md) · [validation-rules.json](03-api/validation-rules.json) |
| Test pyramid, isolated test DB/RLS setup, commands | [Test Strategy](05-quality/TEST_STRATEGY.md) |
| Open/closed defects and team decisions | [Defects](05-quality/DEFECTS.md) · [RTM](05-quality/REQUIREMENTS_TRACEABILITY_MATRIX.md) |
| Environment variables, deployment pipelines, container security scans, runbook | [Deployment](06-operations/DEPLOYMENT.md) · [Environments](06-operations/ENVIRONMENTS.md) · [Runbook](06-operations/RUNBOOK.md) |
| Refinement priorities through 18 December | [REFINEMENT_PLAN_2026-12-18.md](05-quality/REFINEMENT_PLAN_2026-12-18.md) |
| Architecture Decision Records (ADRs) | [Decisions Log](07-decisions/DECISIONS.md) |
| Historical / superseded docs (do not develop against) | [Archive Folder](archive/) |

---

## Documentation Index

### Root & Governance

| Document | Purpose | Status | Last Updated |
|---|---|---|---|
| [README.md](../README.md) | Repository entrypoint: stack, quick start, project layout, doc links | Current | 2026-12-05 |
| [AGENTS.md](../AGENTS.md) | Mandatory Zero-Trust, architecture, requirements, and doc rules | Current | 2026-12-09 |
| [CLAUDE.md](../CLAUDE.md) | Directs Claude agents to read and follow `AGENTS.md` | Current | 2026-12-09 |
| [CONTRIBUTING.md](../CONTRIBUTING.md) | Layering boundaries, DB/CNIC crypto rules, Git & testing workflow | Current | 2026-12-05 |
| [GEMINI.md](../GEMINI.md) | Gemini agent pointer enforcing `AGENTS.md` | Current | 2026-12-03 |
| [CHANGELOG.md](../CHANGELOG.md) | Chronological Keep-a-Changelog record of backend changes | Current | 2026-12-15 |
| [DOCS_RESTRUCTURE_PLAN.md](DOCS_RESTRUCTURE_PLAN.md) | D1 inventory, duplicate audit, target map, and wrong-facts ledger | Current | 2026-12-05 |

### `00-project/` — Project Overview, Roadmap & Glossary

| Document | Purpose | Status | Last Updated |
|---|---|---|---|
| [00-project/OVERVIEW.md](00-project/OVERVIEW.md) | Problem statement, stakeholders, synthetic scope, M0–M10 module status, stack | Current | 2026-12-05 |
| [00-project/ROADMAP.md](00-project/ROADMAP.md) | FYP-I delivered scope, S2/M7 completion plan, FYP-II 10-week & AMTRA plan | Current | 2026-12-05 |
| [00-project/GLOSSARY.md](00-project/GLOSSARY.md) | Canonical single-term domain & UI glossary (English + Urdu) | Current | 2026-12-05 |

### `01-requirements/` — Requirements, Use Cases & Cross-App Standards

| Document | Purpose | Status | Last Updated |
|---|---|---|---|
| [01-requirements/UNIFIED_SRS_v6.md](01-requirements/UNIFIED_SRS_v6.md) | Master SRS (`FR-001..178`, `NFR-01..30`, scenarios) with CR-02-01 proposal note; baseline amendment awaits approval | Current (Canonical) | 2026-12-08 |
| [01-requirements/CR-02_REFINEMENT_RULES.md](01-requirements/CR-02_REFINEMENT_RULES.md) | Approved CR-02-01..13 requirements, reasons, affected modules and acceptance criteria | Approved | 2026-12-09 |
| [01-requirements/M1-M10_TEAM_REVIEW.md](01-requirements/M1-M10_TEAM_REVIEW.md) | Module specifications & acceptance criteria (`146` UCs, `918` scenarios) | Current (Canonical) | 2026-12-05 |
| [01-requirements/USE_CASES.md](01-requirements/USE_CASES.md) | Priority stabilization & M7 workflows `UC-01..UC-18`, including CR-02 validation, capability, identity, correction and locked-field scenarios | Current | 2026-12-12 |
| [01-requirements/AUTH_FLOWS.md](01-requirements/AUTH_FLOWS.md) | Cross-app authentication, dual-channel signup, profile completion, practitioner application sessions, admin MFA and server session expiry | Current standard | 2026-12-12 |
| [01-requirements/UX_STANDARDS.md](01-requirements/UX_STANDARDS.md) | Cross-app voice/tone, formats, forms, states, accessibility, RTL, UI privacy | Current | 2026-12-05 |
| [01-requirements/CR-02_REFINEMENT_RULES.md](01-requirements/CR-02_REFINEMENT_RULES.md) | Proposed refinement requirements CR-02-01 through CR-02-13, awaiting supervisor approval | Proposed | 2026-12-08 |

### `02-architecture/` — System, Database, Security, Interoperability & Design System

| Document | Purpose | Status | Last Updated |
|---|---|---|---|
| [02-architecture/SYSTEM.md](02-architecture/SYSTEM.md) | Modular monolith topology, request pipeline, module inventory, email matrix | Current | 2026-12-05 |
| [02-architecture/DATABASE.md](02-architecture/DATABASE.md) | Existing RLS baseline plus current CR-02 schema draft (`64` models, `60` enums, `26` migrations) | Partial | 2026-12-12 |
| [02-architecture/SECURITY.md](02-architecture/SECURITY.md) | Zero-trust controls, JWT/`fid` rotation, Admin MFA, application sessions, RBAC, RLS, CNIC crypto, BFF, HTTP hardening, commit authorship controls | Current | 2026-12-15 |
| [02-architecture/INTEROPERABILITY.md](02-architecture/INTEROPERABILITY.md) | HL7 FHIR R4 mappers (8 resources), `fhir_sync_outbox`, HAPI FHIR boundary, planned ingestion | Current | 2026-12-05 |
| [02-architecture/DIAGRAMS.md](02-architecture/DIAGRAMS.md) | Mermaid system architecture, sequence, ERD, and use-case diagrams | Current | 2026-12-11 |
| [02-architecture/DESIGN_SYSTEM.md](02-architecture/DESIGN_SYSTEM.md) | Shared Clinical Vitality light/dark palette, WCAG 2.2 AA ratios, typography, U-20 brand placement, components | Current | 2026-12-14 |
| [02-architecture/design-tokens.json](02-architecture/design-tokens.json) | Machine-readable colour, WCAG contrast ratios, typography, spacing, radius, shadow, breakpoint and motion tokens | Current | 2026-12-14 |

### `03-api/` — API Contracts, Standards & Module Guides

| Document | Purpose | Status | Last Updated |
|---|---|---|---|
| [03-api/README.md](03-api/README.md) | How to use `openapi.json` & `/v1/docs`, validation errors, envelopes, pagination, UTC dates, versioning | Partial | 2026-12-12 |
| [03-api/API_CATALOGUE.md](03-api/API_CATALOGUE.md) | Endpoint catalogue and stabilization evidence, CR-02 session, feature and test payment contracts | Current with historical audit notes | 2026-12-13 |
| [03-api/openapi.json](03-api/openapi.json) | Exported OpenAPI `3.0.0` contract via `npm run openapi:export` | Current | 2026-12-11 |
| [03-api/ERROR_CATALOGUE.md](03-api/ERROR_CATALOGUE.md) | Registry of backend `errorCode`s, HTTP statuses, English/Urdu copy, client actions | Current | 2026-12-11 |
| [03-api/error-codes.json](03-api/error-codes.json) | Machine-readable copy of `ERROR_CATALOGUE.md` | Current | 2026-12-11 |
| [03-api/VALIDATION_RULES.md](03-api/VALIDATION_RULES.md) | Shared backend validation contract including qualification year and day/night fee pairs | Current | 2026-12-12 |
| [03-api/validation-rules.json](03-api/validation-rules.json) | Machine-readable phone, identity, fee, qualification, vital, and measurement-time rules | Current | 2026-12-12 |
| [03-api/guides/AUTH.md](03-api/guides/AUTH.md) | Authentication, own-profile privacy, dual-channel registration, MFA, refresh, logout, role switching | Current | 2026-12-10 |
| [03-api/guides/CONSENT.md](03-api/guides/CONSENT.md) | `/v1/consents/*` and `/v1/access-log/me` read/write consent lifecycle | Current | 2026-12-05 |
| [03-api/guides/PHR.md](03-api/guides/PHR.md) | `/v1/phr/*` patient-owned PHR resources, version-history route, emergency contacts, R2 document uploads | Partial | 2026-12-10 |
| [03-api/guides/SHARED.md](03-api/guides/SHARED.md) | `/v1/shared/patients/*` practitioner/org consent-gated clinical read & write APIs | Current | 2026-12-05 |
| [03-api/guides/FHIR.md](03-api/guides/FHIR.md) | `/v1/fhir/*` probes/exports, outbox sync and correction/amendment status mapping | Current | 2026-12-10 |
| [03-api/guides/IDENTITY.md](03-api/guides/IDENTITY.md) | `/v1/identity/*` MPI duplicate scoring, review tasks, merge, undo, record move | Current | 2026-12-05 |
| [03-api/guides/ORGANIZATIONS.md](03-api/guides/ORGANIZATIONS.md) | `/v1/organizations/*` and `/v1/directory/practitioners*` & `/v1/practitioners/me` | Current | 2026-12-06 |
| [03-api/guides/ADMIN.md](03-api/guides/ADMIN.md) | `/v1/admin/*` user management, MFA reset, practitioner/org verification & revocation, feature flags, audit logs | Current | 2026-12-07 |
| [03-api/guides/APPOINTMENTS.md](03-api/guides/APPOINTMENTS.md) | `/v1/appointments/*`, `/v1/practitioners/me/slots*`, `/v1/directory/practitioners/:id/slots` scheduling, fees, encounter completion and test payments | Current | 2026-12-11 |

### `04-data/` — Data Dictionary

| Document | Purpose | Status | Last Updated |
|---|---|---|---|
| [04-data/DATA_DICTIONARY.md](04-data/DATA_DICTIONARY.md) | Baseline table-by-table details and pending CR-02 schema additions (`64` Prisma models, `60` enums) | Partial | 2026-12-12 |

### `05-quality/` — Testing, Validation, Defects & Traceability

| Document | Purpose | Status | Last Updated |
|---|---|---|---|
| [05-quality/TEST_STRATEGY.md](05-quality/TEST_STRATEGY.md) | Test pyramid, zero-trust contract parity, RLS E2E (`RUN_DB_TESTS`), isolated Neon branch rules | Current | 2026-12-06 |
| [05-quality/REQUIREMENTS_TRACEABILITY_MATRIX.md](05-quality/REQUIREMENTS_TRACEABILITY_MATRIX.md) | Full traceability matrix (`146` UC rows, CR-02 evidence, deferred modules) | Current | 2026-12-12 |
| [05-quality/SECURITY_REVIEW_2026-12.md](05-quality/SECURITY_REVIEW_2026-12.md) | B4 API security checks, test evidence and remaining risks | Current | 2026-12-12 |
| [05-quality/reports/SECURITY_SCAN_2026-12-16.md](05-quality/reports/SECURITY_SCAN_2026-12-16.md) | Cross-repo dependency audits, secret checks, passive host headers, bundle/storage checks, mobile manifest inspection, and CI security workflow summary | Partial execution | 2026-12-15 |
| [05-quality/reports/B6_CLOSURE_2026-12-12.md](05-quality/reports/B6_CLOSURE_2026-12-12.md) | Targeted B6 regression and migration package verification | Partial verification | 2026-12-12 |
| [05-quality/reports/B6_LEGACY_PREFLIGHT.sql](05-quality/reports/B6_LEGACY_PREFLIGHT.sql) | Read-only legacy data and role checks for the B6 migration | Approval required | 2026-12-12 |
| [05-quality/reports/TEST_REPORT_2026-12-12.md](05-quality/reports/TEST_REPORT_2026-12-12.md) | B4 local verification results | Current | 2026-12-12 |
| [05-quality/DEFECTS.md](05-quality/DEFECTS.md) | Team decisions and open/closed defects, including CR-02, U1, and Tasks 1–7 walkthrough FYP-II dispositions | Current | 2026-12-15 |
| [05-quality/REFINEMENT_PLAN_2026-12-18.md](05-quality/REFINEMENT_PLAN_2026-12-18.md) | Refinement fix priorities, effort, and checked U1 dispositions | Current | 2026-12-14 |
| [05-quality/reports/UX_HEURISTIC_REVIEW_2026-12-15.md](05-quality/reports/UX_HEURISTIC_REVIEW_2026-12-15.md) | U1 cross-client WCAG 2.2 AA contrast audit, Nielsen 10-heuristic review, consistency ledger, and BEFORE/AFTER screenshots | Current | 2026-12-14 |
| [05-quality/usability/USABILITY_TEST_PLAN.md](05-quality/usability/USABILITY_TEST_PLAN.md) | Moderated usability study protocol (3–5 non-developer participants, 7 tasks, consent script, SUS scoring) | Current | 2026-12-15 |
| [05-quality/usability/RESULTS_2026-12-16.md](05-quality/usability/RESULTS_2026-12-16.md) | Moderated usability test recording template (`P1`–`P5`, task metrics, SUS scores, issue log) | Template | 2026-12-15 |
| [05-quality/usability/WALKTHROUGH_2026-12-15.md](05-quality/usability/WALKTHROUGH_2026-12-15.md) | Technical UI/code walkthrough of Tasks 1–7, implemented Web/Mobile UX fixes, and FYP-II deferrals | Current | 2026-12-15 |
| [05-quality/VALIDATION_SPEC.md](05-quality/VALIDATION_SPEC.md) | Backend DTO & validator rules (CNIC, phone, password, dates, clinical enums, files) from source code | Current | 2026-12-06 |
| [05-quality/reports/BASELINE_TEST_REPORT.md](05-quality/reports/BASELINE_TEST_REPORT.md) | Historical baseline verification snapshot (`2026-12-03`) | Historical Report | 2026-12-04 |
| [05-quality/reports/TEST_REPORT_2026-12-05.md](05-quality/reports/TEST_REPORT_2026-12-05.md) | P8 verification report across all 4 repos (`2026-12-05`) | Historical Report | 2026-12-05 |
| [05-quality/reports/UI_CONSISTENCY_REVIEW_2026-12-07.md](05-quality/reports/UI_CONSISTENCY_REVIEW_2026-12-07.md) | U4 consistency review and Chromium screenshots | Partial verification | 2026-12-08 |
| [05-quality/reports/TEST_REPORT_2026-12-08.md](05-quality/reports/TEST_REPORT_2026-12-08.md) | U4 client verification and main-equivalent release checks | Current | 2026-12-08 |
| [05-quality/reports/TEST_REPORT_2026-12-07.md](05-quality/reports/TEST_REPORT_2026-12-07.md) | FYP-I stabilization verification, UC-13..UC-18 evidence, manual walkthrough, and Gate G4 assessment | Current | 2026-12-08 |
| [05-quality/reports/TEST_REPORT_2026-12-09.md](05-quality/reports/TEST_REPORT_2026-12-09.md) | CR-02 account-rules verification, migration gate, and promotion E2E regression follow-up | Current | 2026-12-09 |
| [05-quality/reports/TEST_REPORT_2026-12-10.md](05-quality/reports/TEST_REPORT_2026-12-10.md) | CR-02-09..13 local Ready-for-build results and remaining workflow blockers | Partial verification | 2026-12-10 |
| [05-quality/reports/TEST_REPORT_2026-12-11.md](05-quality/reports/TEST_REPORT_2026-12-11.md) | CR-02-07 payment verification and database readiness | Current | 2026-12-11 |
| [05-quality/reports/CR-02_MIGRATION_REVIEW.md](05-quality/reports/CR-02_MIGRATION_REVIEW.md) | Runnable B6 additive migrations, legacy preflight and recovery | Prepared; approval required | 2026-12-12 |
| [05-quality/reports/TEST_REPORT_2026-12-06.md](05-quality/reports/TEST_REPORT_2026-12-06.md) | S2-6 cross-repo verification, Gate G3 assessment, and S2-2 contract verification | Verification Report | 2026-12-07 |
| [05-quality/reports/M3_ENGINEERING_AUDIT.md](05-quality/reports/M3_ENGINEERING_AUDIT.md) | M3 Identity audit findings (`M3-AUD-001..015`) | Historical Report | 2026-11-17 |
| [05-quality/reports/M3_IMPLEMENTATION_PROGRESS.md](05-quality/reports/M3_IMPLEMENTATION_PROGRESS.md) | M3 hardening chronological progress log | Historical Report | 2026-11-17 |
| [05-quality/reports/M3_TEST_REPORT.md](05-quality/reports/M3_TEST_REPORT.md) | M3 post-hardening verification report | Historical Report | 2026-11-17 |

### `06-operations/` — Deployment, Environments & Runbook

| Document | Purpose | Status | Last Updated |
|---|---|---|---|
| [06-operations/DEPLOYMENT.md](06-operations/DEPLOYMENT.md) | CI/CD workflows, Docker builds and Trivy container scans, Neon deploy, pre-release gates | Current | 2026-12-13 |
| [06-operations/ENVIRONMENTS.md](06-operations/ENVIRONMENTS.md) | Environment variable reference from `.env.example` & `env.validation.ts` | Current | 2026-12-12 |
| [06-operations/GIT_GOVERNANCE.md](06-operations/GIT_GOVERNANCE.md) | Commit authorship policy, Git hook setup, Commit Policy workflow and repository ruleset steps | Current | 2026-12-13 |
| [06-operations/RUNBOOK.md](06-operations/RUNBOOK.md) | `create_app_role.sql` `NOBYPASSRLS` setup, Prisma migrate/seed, Super Admin MFA enrollment, production RLS startup gate | Current | 2026-12-06 |

### `07-decisions/` — Architecture Decision Records

| Document | Purpose | Status | Last Updated |
|---|---|---|---|
| [07-decisions/DECISIONS.md](07-decisions/DECISIONS.md) | ADRs (`ADR-001..040` & `ADR-BE-001..015`), newest-first; includes server session expiry, test-mode payment, API hardening and commit authorship decisions | Current | 2026-12-13 |

### `08-fyp/` — FYP Deliverables *(Planned)*

| Document | Purpose | Status | Last Updated |
|---|---|---|---|
| `08-fyp/REPORT_MAP.md` | Mapping between FYP-I report chapters and code/docs evidence | **Planned** *(F3)* | — |
| `08-fyp/DEMO_SCRIPT.md` | 12–15 minute end-to-end live demonstration script | **Planned** *(F4)* | — |
| `08-fyp/USER_GUIDES.md` | Role-based end-user guides (Patient, Doctor, Hospital Admin, Platform Admin) | **Planned** *(F3/F4)* | — |
| `08-fyp/SLIDES_OUTLINE.md` | Final presentation slide deck outline | **Planned** *(F4)* | — |

### `archive/` — Superseded Documents (Kept for History Only)

All `17` superseded/obsolete backend documents were moved via `git mv` into `docs/archive/` with an `ARCHIVED on 2026-12-05` header:

- [archive/API_README.md](archive/API_README.md) · [archive/API_AUTH_APIS.md](archive/API_AUTH_APIS.md) · [archive/API_ADMIN_AND_CONTROL_APIS.md](archive/API_ADMIN_AND_CONTROL_APIS.md) · [archive/API_CONSENT_APIS.md](archive/API_CONSENT_APIS.md) · [archive/API_FHIR_APIS.md](archive/API_FHIR_APIS.md) · [archive/API_HOSPITAL_AND_CLINIC_APIS.md](archive/API_HOSPITAL_AND_CLINIC_APIS.md) · [archive/API_IDENTITY_APIS.md](archive/API_IDENTITY_APIS.md) · [archive/API_PHR_APIS.md](archive/API_PHR_APIS.md)
- [archive/DEV_AUTHENTICATION.md](archive/DEV_AUTHENTICATION.md) · [archive/DEV_AUTH_WEB_AND_APP_INTEGRATION_GUIDE.md](archive/DEV_AUTH_WEB_AND_APP_INTEGRATION_GUIDE.md) · [archive/DEV_DATABASE.md](archive/DEV_DATABASE.md)
- [archive/Backend_Full_Details&CurrentState.md](archive/Backend_Full_Details&CurrentState.md) · [archive/DOCS_INVENTORY.md](archive/DOCS_INVENTORY.md) · [archive/EMAIL_SERVICE_IMPLEMENTATION_PLAN.md](archive/EMAIL_SERVICE_IMPLEMENTATION_PLAN.md) · [archive/FYP_Diagrams_Specification.md](archive/FYP_Diagrams_Specification.md) · [archive/SRC_FHIR_README.md](archive/SRC_FHIR_README.md) · [archive/WEB_AND_APP_VALIDATION_SPECIFICATION.md](archive/WEB_AND_APP_VALIDATION_SPECIFICATION.md)

## Archive reconciliation

| Archive source | Current coverage |
| --- | --- |
| `API_README.md` | [API overview](03-api/README.md) and [catalogue](03-api/API_CATALOGUE.md) cover shared transport and endpoint discovery. |
| `API_AUTH_APIS.md` | [Auth guide](03-api/guides/AUTH.md) and [OpenAPI](03-api/openapi.json) cover the live endpoints, OTP and token handling. |
| `API_ADMIN_AND_CONTROL_APIS.md` | [Admin guide](03-api/guides/ADMIN.md) and [OpenAPI](03-api/openapi.json) cover sub-roles, status changes, flags and audit. |
| `API_CONSENT_APIS.md` | [Consent guide](03-api/guides/CONSENT.md) and [security](02-architecture/SECURITY.md) cover lifecycle, filters, access checks and audit. |
| `API_FHIR_APIS.md` | [FHIR guide](03-api/guides/FHIR.md) and [interoperability](02-architecture/INTEROPERABILITY.md) cover probes, authorized exports and outbox events. |
| `API_HOSPITAL_AND_CLINIC_APIS.md` | [Organizations](03-api/guides/ORGANIZATIONS.md), [admin](03-api/guides/ADMIN.md) and [auth](03-api/guides/AUTH.md) cover facility approval, membership and integration clients. |
| `API_IDENTITY_APIS.md` | [Identity guide](03-api/guides/IDENTITY.md) and [OpenAPI](03-api/openapi.json) cover matching, review, merges, reversals and record moves. |
| `API_PHR_APIS.md` | [PHR](03-api/guides/PHR.md), [shared access](03-api/guides/SHARED.md) and [OpenAPI](03-api/openapi.json) cover record types, filters, uploads and role boundaries. |
| `DEV_AUTHENTICATION.md` | [Auth guide](03-api/guides/AUTH.md) and [security](02-architecture/SECURITY.md) cover account creation, approval, tokens and grants. |
| `DEV_AUTH_WEB_AND_APP_INTEGRATION_GUIDE.md` | [Auth guide](03-api/guides/AUTH.md), [API overview](03-api/README.md) and the client architecture docs cover current session integration. |
| `DEV_DATABASE.md` | [Database architecture](02-architecture/DATABASE.md), [dictionary](04-data/DATA_DICTIONARY.md) and [runbook](06-operations/RUNBOOK.md) cover schema, RLS and safe setup. |
| `Backend_Full_Details&CurrentState.md` | [Overview](00-project/OVERVIEW.md), [system](02-architecture/SYSTEM.md), [security](02-architecture/SECURITY.md), [interoperability](02-architecture/INTEROPERABILITY.md), [tests](05-quality/TEST_STRATEGY.md) and [environments](06-operations/ENVIRONMENTS.md) provide current coverage. |
| `DOCS_INVENTORY.md` | The [restructure plan](DOCS_RESTRUCTURE_PLAN.md) maps old documents to current destinations. This index lists current locations and status. |
| `EMAIL_SERVICE_IMPLEMENTATION_PLAN.md` | [System architecture](02-architecture/SYSTEM.md) and [environments](06-operations/ENVIRONMENTS.md) cover mail triggers, templates, configuration and simulation. |
| `FYP_Diagrams_Specification.md` | [Diagrams](02-architecture/DIAGRAMS.md) cover implemented workflows. The [SRS](01-requirements/UNIFIED_SRS_v6.md) covers conceptual scope and planned workflows. |
| `SRC_FHIR_README.md` | [Interoperability](02-architecture/INTEROPERABILITY.md) and the [FHIR guide](03-api/guides/FHIR.md) cover mapper scope, version history, consent and the HAPI boundary. |
| `WEB_AND_APP_VALIDATION_SPECIFICATION.md` | [Validation specification](05-quality/VALIDATION_SPEC.md) and [OpenAPI](03-api/openapi.json) cover current DTO requirements and error-handling guidance. |

The [pull request checklist](../.github/pull_request_template.md) records documentation and test evidence. The [documentation workflow](../.github/workflows/docs-links.yml) checks Markdown links.
