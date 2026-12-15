# Technical UI & Code Walkthrough Report — Tasks 1–7 (`2026-12-15`)

> **Status:** Current · **Last updated:** 2026-12-15 · **Owner:** Abdul Rafay · **Source of truth for:** Code-level UI walkthrough findings across Tasks 1–7 ([USABILITY_TEST_PLAN.md](USABILITY_TEST_PLAN.md)), implemented client UX fixes, and FYP-II deferrals

Related documents: [Usability Test Plan](USABILITY_TEST_PLAN.md) · [Results Template](RESULTS_2026-12-16.md) · [Defects Ledger](../DEFECTS.md) · [Engineering Rules](../../../AGENTS.md)

---

## 1. Scope & Honesty Disclosure

This report records an **honest technical UI/code walkthrough** of the 7 core journeys defined in [USABILITY_TEST_PLAN.md](USABILITY_TEST_PLAN.md) across `healthdastaanmobileapp`, `healthdastaanweb`, and the shared contracts in `healthdastaanbackend`.

- **No moderated human-participant sessions have been executed yet**, and **no SUS questionnaire responses (`Q1–Q10`) or participant timings were fabricated**.
- [RESULTS_2026-12-16.md](RESULTS_2026-12-16.md) remains an unpopulated template awaiting real non-developer participant sessions.

---

## 2. Walkthrough Findings Summary

| Task | Repo(s) | Top UX Friction / Blocker Found | Disposition |
| --- | --- | --- | --- |
| **Task 6** | `healthdastaanweb` | Blood Pressure (`85354-9` stored as systolic/diastolic `components`) rendered as `— mmHg` in `/doctor/records` and blank in `/org/audits`; missing vital timestamp and raw category label; `/doctor` dashboard count card had no link to `/doctor/patients`; `openRecordHistory` swallowed errors as empty state; write-only patient triggered 403 summary call; unlocalized modal strings. | **Fixed in Web** |
| **Task 7** | `healthdastaanweb` | Cancelled profile change requests rendered `"Unknown status"` in `StatusChip`; no quick trigger or PMDC label link from locked `#doc-pmdc` card to change-request modal; `reason.length < 3` showed `"Reason"` instead of actionable guidance; no client PMDC regex check; unlocalized field keys in change list; approved-practitioner document upload hit `400 INVALID_STATUS_TRANSITION`. | **Small UX fixed in Web; upload endpoint deferred as `DEF-FYP2-USAB-01` & portal lock policy as `DEF-FYP2-USAB-04`** |
| **Task 5** | `healthdastaanmobileapp` | Home `"Find doctors"` card displayed `"Planned – not available yet"`; online test-mode booking popped `false` (hiding confirmation toast) and `TestPaymentSheet` had no Done / View Appointments button; missing button spacing; cancelling an appointment hid it from Upcoming with no guidance to open Past for refund details. | **Fixed in Mobile** |
| **Task 4** | `healthdastaanmobileapp` | `GrantConsentScreen` `try/catch` never read `grantConsentControllerProvider.error`, silently dropping failed consent submissions; search controller not disposed; expiry ISO omitted `.toUtc()`; hardcoded `'Registration #: ...'` on detail screen. | **Fixed in Mobile** |
| **Task 3** | `healthdastaanmobileapp` | Recent vitals on `/book-of-life` could not be tapped to open vitals; `patientTimelineProvider` stayed stale after vital creation/edits; hardcoded `'Log Vital Sign'` title; `.0` decimal artifacts in BP edit fields (`130.0`); unstyled error text. | **Fixed in Mobile** |
| **Task 2** | `healthdastaanmobileapp` | `/phr/profile` (`PatientProfileScreen`) had no CNIC reveal button and showed `"CNIC Verified"` unconditionally; missing RTL-safe LTR direction on CNIC text; `CnicRevealDialog` silently ignored empty password submissions and lacked a show/hide password toggle. (`/phr/profile` also lacks DOB/nationality/CNIC creation fields linked by `CompleteProfileScreen`.) | **Reveal/dialog fixes applied in Mobile; profile-completion field gap deferred as `DEF-FYP2-USAB-02`** |
| **Task 1** | `healthdastaanmobileapp` | `VerifyOtpScreen` rebuilt the full widget tree every second even after countdown hit `0` and returned users silently to login without confirmation feedback. (Post-OTP auto-login token issue and `PENDING_VERIFICATION` single-channel lookup remain backend-tied.) | **Timer & confirmation fixed in Mobile; post-OTP token issuance deferred as `DEF-FYP2-USAB-02`** |

---

## 3. Fixes Applied Across Client Repositories

### `healthdastaanweb`
1. Added `formatVitalValue()` and `formatPakistanDateTime()` in `src/lib/display-formats.ts` and `components` support in `SharedPatientSummary['latestVitals']` (`src/features/doctor/doctor-service.ts`), fixing Blood Pressure (`120/80 mmHg`) display in `/doctor/records` and `/org/audits`.
2. Added localized vital category label, `effectiveTime` display, explicit history load `ErrorState`, clean write-only shared-patient empty state, and localized fallback strings across `src/app/doctor/records/page.tsx` and `src/components/clinical/CorrectionInboxPanel.tsx`.
3. Added `"Open"` navigation link on `DashboardCounts` (`/doctor/patients` / `/org/audits`) and search placeholder on `/doctor/patients`.
4. Added `"doctor-verification-cancelled"` to `src/components/ui/status-chip.tsx` and `messages/{en,ur}.json`; added `"Request PMDC change"` trigger on `/doctor/settings` pre-selecting `registration_number`, validated PMDC format (`pmdcNumber`) & `reason.length < 3`, localized change-request field labels/actions, and suppressed the broken credential file upload input for already-approved doctors with clear guidance.

### `healthdastaanmobileapp`
1. Updated Home `"Find doctors"` subtitle from `plannedUnavailable` to localized `homeFindDoctorsSubtitle`.
2. Fixed `DoctorDetailScreen` button spacing, `_submitting` state reset, booking confirmation return value, and added `"View my appointments"` + `"Done"` actions on `TestPaymentSheet` after simulated payment result.
3. Updated `MyAppointmentsScreen` cancellation feedback with refund guidance and a `"View Past"` `SnackBarAction`.
4. Fixed silent error swallowing on `GrantConsentScreen`, added 7-day quick chip + `.toUtc()` serialization, disposed modal `searchController`, and localized `consentRegistrationPrefix`.
5. Wired clickable recent vitals on `BookOfLifeTabScreen`, invalidated `patientTimelineProvider` after vital changes, localized `addVital` AppBar title/tooltip, cleaned integer prefill (`130` vs `130.0`), and styled error text cleanly.
6. Added `"Reveal your CNIC"` action and conditional Verified badge + LTR text direction on `PatientProfileScreen`, plus inline empty-password validation and password toggle in `CnicRevealDialog`; stopped `VerifyOtpScreen` countdown timer at zero and added `"Account verified. Sign in to continue."` notice.

---

## 4. Larger Architectural & Backend-Dependent Items Deferred (`DEFECTS.md`)

Logged under Open Defects (`FYP-II`) in [DEFECTS.md](../DEFECTS.md):
- `DEF-FYP2-USAB-01` — Supporting evidence upload for approved practitioners during profile change requests (`POST /v1/practitioners/me/credentials` rejects `approved`) + exposing `newValue` in `listOwn`.
- `DEF-FYP2-USAB-02` — Post-OTP auto-session token issuance (`UC-01`) and adding missing DOB, nationality, and CNIC creation fields inside mobile `PatientProfileScreen` (`/phr/profile`).
- `DEF-FYP2-USAB-03` — Partial-scope shared summary (`GET /v1/shared/patients/:id/summary` returns `403` for `documents`/`labs`/`encounters`-only consents) and `getRecordHistory` mapping non-vital `observation` categories to `vitals`.
- `DEF-FYP2-USAB-04` — Re-verification policy wording (`professionalReviewNotice`) vs backend setting `verificationStatus = pending` (pausing all Doctor Portal access instead of prescribing only).
