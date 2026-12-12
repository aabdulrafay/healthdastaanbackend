# Backend local security verification — 2026-12-12

> **Status:** Partial verification · **Last updated:** 2026-12-12 · **Owner:** Backend team · **Source of truth for:** Local B4 execution results

Branch `hassanzahid`, base `e03b82d`. Tests used synthetic data and no verified PostgreSQL target. See the [security review](../SECURITY_REVIEW_2026-12.md) for individual control status and defects.

| Check | Result |
|---|---|
| Prisma validate and generate | **PASS** on the unchanged schema. |
| Checkpoint unit tests | 38 suites passed and nine failed. Seven failed to compile due to the consent repository transaction signature. Two assertions failed, for phone normalization and masked mail failure. The affected suites are retested separately. |
| First post-signature E2E run | B3 payments suite **PASS**. B4 had one failing case after the parser returned 500 for a body over the limit. The 28 anonymous route cases, public-reference cases, headers, Swagger gate, OTP verification limit and rejected JWT algorithm assertions passed. |
| Affected unit rerun | **PASS**. 13 suites, 151 tests, including consent, PHR, shared records, FHIR, signed storage streaming, masked mail failures, normalized SMS quota and error handling. |
| B2 session E2E | **PASS**. Ten isolated HTTP tests exercised idle expiry, refresh rotation, background behavior, authorization and feature filtering. |
| B4 HTTP follow-up | Oversized JSON returned 413, malformed JSON returned 400, and the sanitized error case passed. 37 B4 cases passed and one failed because the forgot-password feature was disabled in the fixture. The focused rerun with that feature enabled **PASS**. |
| ESLint | **PASS** on source and tests from the standard lint paths, without auto-fix. |
| Nest build | **PASS**. |
| OpenAPI export | **PASS**. Exported contract matches the tracked content. |
| Standalone npm audit | **FAIL** overall (exit 1). Zero High or Critical, 13 Moderate, one Low. Same counts after addition of the matching AWS presigner package. |
| Standalone Gitleaks 8.30.1 | Working tree **PASS**, exit 0, zero findings. Local ref history **FAIL**, exit 1, three redacted generic-api-key matches. |
| Typecheck | **PASS** for `tsc --noEmit --incremental false`. Added E2E cases compile under the scoped Jest runs. |
| Failed-login counter | **PASS**. One repository unit test verified atomic increment and the five-attempt lock boundary with a synthetic transaction. |
| Pagination, JWT lifetime and replay | **PASS** in scoped HTTP and service checks. Pagination, filter and sort validation passed. The corrected JWT lifetime assertion and the two added B2 HTTP cases passed. The expired JWT HTTP proof uses the B2 session fixture with an active synthetic user and family. |
| PostgreSQL, RLS and database races | **BLOCKED**. No approved isolated target. |
| Live object storage and notifications | **BLOCKED**. Synthetic fixtures only. |

The scoped production-configuration HTTP run passed three tests, covering login, identity reveal and payment-creation throttling. It used synthetic environment values and a mocked Prisma provider. Across targeted runs and focused reruns, all 43 B4 cases, 12 B2 session cases and 15 B3 payment cases passed. The case counts exclude PostgreSQL-backed suites and count each case once.

Final checks include `git diff --check` on the B4 changes. Workflow runs and workflow-matching matrices were outside the scope of this task.
