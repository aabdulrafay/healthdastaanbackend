# CR-02-09..13 Local Verification Report

- **Date:** 2026-12-10
- **Repository:** `healthdastaanbackend`
- **Branch:** `hassanzahid`
- **Commit:** `c8ee8c79cc1c8a953e42605b86dff268911913db`
- **Scope:** Local Ready-for-build checks for the current uncommitted CR-02 worktree, including the latest identity-profile change.
- **Remote ancestry:** Local `hassanzahid`, `origin/hassanzahid`, and `origin/development` are at `c8ee8c79cc1c8a953e42605b86dff268911913db`; `origin/main` is at `2149078bb68911adcfc008961d8947b85decd1b2`. The branch contains both `origin/main` and `origin/development`.

## Local checks

| Check | Result | Evidence / limitation |
|---|---|---|
| Prisma Client generation | PASS | `npx.cmd prisma generate` exited 0. Prisma loaded `.env`; the command generated the client and did not connect to a database. |
| ESLint without autofix | PASS | `npx.cmd eslint "{src,apps,libs,test}/**/*.ts"` exited 0. |
| TypeScript | PASS | `npx.cmd tsc --noEmit` exited 0. |
| Unit tests | PASS | `npm.cmd test -- --runInBand --silent`: 42 suites, 372 tests passed, including CNIC/passport masking and identity reveal tests. |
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
| `backend-ci.yml` | Partial | Generate, lint, 42 suites / 372 unit tests, Prisma validate, build, and OpenAPI export passed. Zero-trust E2E failed with P1001 because PostgreSQL was unavailable; migration, seed, restricted-role, and remaining database E2E steps are blocked/not run. | Not checked; hosted retries stopped under the Actions quota blocker. | Added own-profile identity masking, tests, and an unauthenticated route sample; no workflow changes. |
| `ai-service-ci.yml` | No | Python 3.12, Ruff, and pytest unavailable. | Not checked; no hosted retry. | None. |
| `docs-links.yml` | No | Lychee v0.24.2 unavailable. | Not checked; no hosted retry. | Updated relevant API/security docs; link workflow remains unverified. |
| `dependency-audit.yml` | Partial | npm audit passed its high/critical threshold in the prior local run; pip-audit blocked by missing Python tooling. | Not checked; no hosted retry. | None. |
| `secret-scan.yml` | No | Gitleaks unavailable. | Not checked; no hosted retry. | None. |
| `docker-build.yml` | No | Docker unavailable. | Not checked; no hosted retry. | None. |
| `container-scan.yml` | No | Docker and Trivy unavailable. | Not checked; no hosted retry. | None. |
| `codeql.yml` | No | GitHub-hosted workflow only. | Not checked; no hosted retry. | None. |
| `deploy.yml` | No | Not applicable to `hassanzahid`; no deployment authorization. | Not applicable. | None. |

## Remaining requirements and gates

- CR-02-09 remains **PARTIAL**: shared contact, fee, name, identity, PMDC, and vital validation exists; day/night fees are combined during practitioner updates, and JSON/Markdown error-code parity passed. Universal DTO coverage, qualification-year rules, safe database constraints, and rule-by-rule samples remain incomplete.
- CR-02-10 remains **PARTIAL**: reference schema/endpoints, an audited super-admin capability update, and capability guards for medication requests and shared diagnoses exist. Proposal lists are unseeded; registration/qualification integration, manual PMDC approval checklist, admin authorization tests, and remaining write-capability coverage are incomplete.
- CR-02-11 remains **PARTIAL**: own profile summaries now mask CNIC/passport; reveal requires current-password confirmation, is throttled, non-cacheable, and audited. Focused unit tests passed; controller/e2e throttling, passport, and exhaustive privacy tests remain outstanding.
- CR-02-12 remains **PARTIAL**: record version/history groundwork and patient-authored document lifecycle coverage exist. Provider correction-request workflows, author notification, full-resource lifecycle tests, migration/RLS, and zero-trust E2E tests remain outstanding.
- CR-02-13 remains **PARTIAL**: schema groundwork exists, but field locks and profile-change request create/list/cancel/review/apply workflows are not implemented.
- Reference categories, qualification/specialization mappings, and clinical warning bands remain proposals only. No proposal data was seeded or used to enforce practitioner category decisions.
- Review proposals in [`src/config/domain-proposals.ts`](../../../src/config/domain-proposals.ts): categories are Medical doctor, Specialist doctor, Dental surgeon, Clinical psychologist, Physiotherapist, Nutritionist, Nurse, and Pharmacist; proposed qualifications are MBBS, BDS, FCPS, MCPS, MD, MS, MRCP, FRCS, DPT, Pharm-D, BS Nursing, MS Clinical Psychology, and Other; proposed specializations are General Medicine, Cardiology, Paediatrics, Gynaecology and Obstetrics, Dermatology, Psychiatry, Dentistry, Physiotherapy, Clinical Psychology, Nutrition, Nursing, and Pharmacy. The proposal marks prescribing only for Medical doctor, Specialist doctor, and Dental surgeon, pending qualified clinical review; all other capabilities are proposed false and database defaults remain false. `Other` qualification requires free text and verification-admin acceptance, but registration integration is incomplete. These are review proposals, not active or seeded permissions. The requested hard vital rejection bounds remain active as confirmed; additional warning bands are not defined.
- Proposed vital bounds in the same config: systolic 50–260 mmHg; diastolic 30–160 mmHg; pulse 25–250/min; temperature 30–45 °C; oxygen saturation 50–100%; glucose 20–600 mg/dL; weight 0.5–400 kg; height 30–250 cm.
- Open questions: the SRS does not settle whether minors may register; no guardian flow was added. Qualification-year validation needs an authoritative practitioner date-of-birth source (`Practitioner` currently has no DOB field). PMDC register checking remains a manual admin step; no website call or scrape was made.
- A schema-only Prisma diff was generated from the committed schema to the current draft and saved as [`CR-02_SCHEMA_DIFF_REVIEW.sql`](CR-02_SCHEMA_DIFF_REVIEW.sql). Read-only PMDC/fee preflight SQL and recovery notes are in [`CR-02_MIGRATION_REVIEW.md`](CR-02_MIGRATION_REVIEW.md). The draft lacks required RLS and CHECK SQL and is explicitly not executable or approval-ready. No database connection, preflight query, migration, or seed was run.
- No workflow was modified, and no commit or push was made. The working tree remains intentionally uncommitted; `.env` was not edited. Local `hassanzahid` and `origin/hassanzahid` remain at `c8ee8c79cc1c8a953e42605b86dff268911913db`; the report files and changes are uncommitted.
- GitHub Actions results for the changed worktree require a later approved push. Do not treat prior runs on another commit as evidence for these changes.
