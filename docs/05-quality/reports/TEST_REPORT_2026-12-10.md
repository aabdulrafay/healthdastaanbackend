# CR-02-09..13 Local Verification Report

- **Date:** 2026-12-10
- **Repository:** `healthdastaanbackend`
- **Branch:** `hassanzahid`
- **Commit:** `b2b8880` (HEAD; worktree intentionally uncommitted)
- **Scope:** Consolidated local Ready-for-build checks for the completed uncommitted CR-02-09..13 worktree.
- **Remote ancestry:** Local `hassanzahid` and `origin/hassanzahid` are at `b2b8880`; `origin/development` is at `c8ee8c7` and is contained in the branch (0 behind, 3 ahead). No merge was needed.

## Requirement-wise checklist (resume point)

| Requirement | Status | Evidence | Next gate |
|---|---|---|---|
| CR-02-09 Shared validation | Backend COMPLETE | `domain-validators.spec.ts`, `validation-rules.json`, CHECK SQL | Apply reviewed constraints in approved Neon migration |
| CR-02-10 Categories/capabilities | Backend COMPLETE; proposals unseeded | `practitioner-capability.guard.spec.ts`, `reference.service.spec.ts`, `admin.service.spec.ts` | Clinical approval + seeding; DB E2E |
| CR-02-11 Identity privacy | Backend COMPLETE | `auth.service.spec.ts`, `identity-reveal.controller.spec.ts`, zero-trust route samples | CI throttling under real request pipeline |
| CR-02-12 Record corrections | Backend COMPLETE | `phr.service.spec.ts`, `mappers.spec.ts` | RLS migration + DB lifecycle E2E |
| CR-02-13 Locked fields | Backend COMPLETE | `profile-changes.service.spec.ts`, `phr.service.spec.ts` | RLS migration + change-request DB E2E |
| Migrations / RLS | Draft COMPLETE, NOT executed | `CR-02_SCHEMA_DIFF_REVIEW.sql`, `CR-02_MIGRATION_REVIEW.md` | Neon development confirmation + explicit approval |
| Docs | Updated | OpenAPI, catalogue, validation, errors, dictionary, database, use cases, FHIR, ADRs, RTM, changelog | Client localization handoff (separate repos) |
| PR / final V Quick Check | NOT STARTED | — | Approval to commit/push, PR into development, then V Quick Check |

## Local checks

| Check | Result | Evidence / limitation |
|---|---|---|
| Prisma Client generation | PASS | `npx.cmd prisma generate` exited 0. Prisma loaded `.env`; the command generated the client and did not connect to a database. |
| ESLint without autofix | PASS | `npx.cmd eslint "{src,apps,libs,test}/**/*.ts"` exited 0. |
| TypeScript | PASS | `npx.cmd tsc --noEmit` exited 0. |
| Unit tests | PASS | `npm.cmd test -- --runInBand --silent`: 46 suites, 407 tests passed, including CR-02-09..13 requirement-specific tests, CNIC/passport/foreign-ID masking, identity reveal/audit/throttle metadata, capability denial/success, correction workflows and FHIR entered-in-error mapping. |
| Zero-trust E2E | FAIL / environment-blocked | `npm.cmd run test:e2e -- --runTestsByPath test/zero-trust.e2e-spec.ts` attempted; all 29 then-existing tests failed after Prisma reported P1001 for `127.0.0.1:55484`. PostgreSQL was not listening; this does not establish an application regression. The identity-reveal unauthenticated route sample was added after this run and remains unexecuted. |
| Build | PASS | `npm.cmd run build` exited 0. |
| Prisma schema validation | PASS | `npx.cmd prisma validate` exited 0. |
| OpenAPI export | PASS | `npm.cmd run openapi:export` exited 0 using overridden loopback port 1 database URLs; the exported contract includes `identityNumberMasked` and `/v1/me/identity/reveal`. |
| JSON and error-catalogue parity | PASS | OpenAPI and validation JSON parsed; 70 error codes had English and Urdu messages with exact Markdown/JSON registry parity. |
| Whitespace check | PASS | `git diff --check` exited 0 after report updates. |
| npm dependency audit | PASS at workflow threshold | Prior local run: `npm.cmd audit --audit-level=high` exited 0 with 14 low/moderate findings and no high/critical finding. Dependency manifests were unchanged. |
| Remaining database-backed E2E, migration, seed and restricted-role checks | BLOCKED / NOT RUN | PostgreSQL, Docker, and `psql` are unavailable; port 5432 is not listening. The `.env` database target was not inspected or used. Migration/seed remain approval-gated. |
| AI-service Ruff and pytest | BLOCKED | Python resolves only to the Windows Store execution aliases; Python 3.12, `py`, `pip`, Ruff, pytest, and pip-audit are unavailable on PATH. |
| Java / Flutter / Dart | NOT AVAILABLE | No executable was found on PATH or in the common LocalAppData/Program Files install roots; these tools are not required by the backend workflows. |
| Offline documentation link workflow | BLOCKED | The workflow requires Lychee v0.24.2; `lychee` is unavailable locally. |
| Secret scan | BLOCKED | `gitleaks` is unavailable locally. |
| Docker build and container scan | BLOCKED | Docker and Trivy are unavailable locally. |
| CodeQL | NOT RUN locally | Requires the GitHub Actions environment. Hosted checks were not retried. |
| Deployment | NOT APPLICABLE | This branch is not `main`; no deployment was authorized or attempted. |

## Workflow matrix

| Workflow | Ran locally | Result | GitHub result for this worktree | Fix made |
|---|---|---|---|---|
| `backend-ci.yml` | Partial | Generate, lint, 46 suites / 407 unit tests, Prisma validate, build, and OpenAPI export passed. Zero-trust E2E blocked because PostgreSQL was unavailable (port 5432 closed, `psql` missing); migration, seed, restricted-role, and remaining database E2E steps are blocked/not run. | Not checked; no hosted retry. | Completed CR-02-09..13 backend behavior, tests and docs; added requirement-specific unit and zero-trust route coverage; no workflow changes. |
| `ai-service-ci.yml` | No | Python 3.12, Ruff, and pytest unavailable. | Not checked; no hosted retry. | None. |
| `docs-links.yml` | No | Lychee v0.24.2 unavailable. | Not checked; no hosted retry. | Updated relevant API/security docs; link workflow remains unverified. |
| `dependency-audit.yml` | Partial | npm audit passed its high/critical threshold in the prior local run; pip-audit blocked by missing Python tooling. | Not checked; no hosted retry. | None. |
| `secret-scan.yml` | No | Gitleaks unavailable. | Not checked; no hosted retry. | None. |
| `docker-build.yml` | No | Docker unavailable. | Not checked; no hosted retry. | None. |
| `container-scan.yml` | No | Docker and Trivy unavailable. | Not checked; no hosted retry. | None. |
| `codeql.yml` | No | GitHub-hosted workflow only. | Not checked; no hosted retry. | None. |
| `deploy.yml` | No | Not applicable to `hassanzahid`; no deployment authorization. | Not applicable. | None. |

## Remaining requirements and gates

- CR-02-09 is **COMPLETE on the backend**: shared rules, practitioner DOB/qualification-year validation, day/night fee pairing, bilingual field errors, DTO integration and drafted CHECK SQL. Rule-by-rule unit samples pass.
- CR-02-10 is **COMPLETE on the backend**: registration/role-add/approval category integration, manual PMDC evidence with approval refusal when missing, public cached reference APIs, super-admin-only audited capability changes, and guards on prescribing, labs, diagnoses and clinical notes.
- CR-02-11 is **COMPLETE on the backend**: masked CNIC/passport/foreign ID, own-only password-confirmed reveal, throttling, no-store headers, role restriction and `IDENTITY_REVEALED` audit without the value.
- CR-02-12 is **COMPLETE on the backend**: 24-hour window, reason/amendment/history, `entered-in-error` soft removal, provider correction requests with author inbox and amend/decline, consent and RLS context, and transactional FHIR upserts.
- CR-02-13 is **COMPLETE on the backend**: `FIELD_LOCKED` direct-update rejection, encrypted change requests with supporting evidence and previous-value snapshot, own create/list/cancel, admin review, MPI recheck, FHIR queue and professional `pending_review` with prescribing suspended.
- Reference categories and qualification/specialization mappings remain proposals only. No proposal data was seeded or used to grant clinical capability; unapproved flags remain inactive.
- Review proposals in [`src/config/domain-proposals.ts`](../../../src/config/domain-proposals.ts): categories are Medical doctor, Specialist doctor, Dental surgeon, Clinical psychologist, Physiotherapist, Nutritionist, Nurse, and Pharmacist; proposed qualifications are MBBS, BDS, FCPS, MCPS, MD, MS, MRCP, FRCS, DPT, Pharm-D, BS Nursing, MS Clinical Psychology, and Other; proposed specializations are General Medicine, Cardiology, Paediatrics, Gynaecology and Obstetrics, Dermatology, Psychiatry, Dentistry, Physiotherapy, Clinical Psychology, Nutrition, Nursing, and Pharmacy. The proposal marks prescribing only for Medical doctor, Specialist doctor, and Dental surgeon, pending qualified clinical review; all other capabilities are proposed false and database defaults remain false. `Other` qualification requires free text and verification-admin acceptance, but registration integration is incomplete. These are review proposals, not active or seeded permissions. The requested hard vital rejection bounds remain active as confirmed; additional warning bands are not defined.
- Proposed vital bounds in the same config: systolic 50–260 mmHg; diastolic 30–160 mmHg; pulse 25–250/min; temperature 30–45 °C; oxygen saturation 50–100%; glucose 20–600 mg/dL; weight 0.5–400 kg; height 30–250 cm.
- Open questions: the SRS does not settle whether minors may register; no guardian flow was added. Qualification-year validation now uses the practitioner's own stored DOB and never infers one. PMDC register checking is a manual admin step; no website call or scrape was made. Other authorities follow their own documented checklist.
- The additive review SQL in [`CR-02_SCHEMA_DIFF_REVIEW.sql`](CR-02_SCHEMA_DIFF_REVIEW.sql) now includes CHECK constraints, qualification-age triggers, indexes and fail-closed RLS policies. Preflight SQL and recovery notes are in [`CR-02_MIGRATION_REVIEW.md`](CR-02_MIGRATION_REVIEW.md). It is explicitly not executable until approved. No database connection, preflight query, migration, or seed was run.
- No workflow was modified, and no commit or push was made. The working tree remains intentionally uncommitted; `.env` was not edited. Local `hassanzahid` and `origin/hassanzahid` remain at `b2b8880`.
- GitHub Actions results for the changed worktree require a later approved push. Do not treat prior runs on another commit as evidence for these changes.
