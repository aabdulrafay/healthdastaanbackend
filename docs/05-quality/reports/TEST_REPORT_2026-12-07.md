# FYP-I stabilization verification

- **Date** 2026-12-07 PKT
- **Last updated:** 2026-12-08
- **Gate G3** **NO** *(See [December 6/7 verification report](TEST_REPORT_2026-12-06.md) for remaining device/real-service blockers and open cross-client UI audit items)*

This checkpoint summarizes defect fixes integrated into `development` (`healthdastaanbackend@bc2557a`, `healthdastaanmobileapp@0cc71b9`, `healthdastaanweb@3c74ae1`, `healthdastaanadmin@d2c8d54`). Testing used synthetic accounts, isolated PostgreSQL on loopback with an application role without BYPASSRLS, disabled outbound email and SMS, an in-memory S3 fixture, and a local FHIR fixture.

| Defect | Implementation and evidence |
| --- | --- |
| DEF-HIGH-25 | Backend merge `6ebbcbe` integrates identity merge, undo, and FHIR outbox consistency. The previous verification recorded 40 passing identity E2E tests. Real HAPI verification remains pending. |
| DEF-HIGH-05 | Mobile merge `455fa83` clears cached authorization on server rejection and limits offline fallback to intact credentials. Mobile unit and widget tests passed. |
| DEF-HIGH-31 | Backend `c9ffdc0`, Web `e9acf14`, and Mobile `06d3b36` contain secure streaming and in-memory viewing. PHR E2E and Mobile viewer tests passed against fixtures. Real storage and physical-device verification remain pending. |
| DEF-MED-15 | Backend `c9b83cd` and Admin `124721f` enforce approved keys and mandatory safeguards and display recorded metadata. Backend admin API E2E passed 19/19 and Admin browser E2E passed 21/21. The verified fixes were merged at Backend `38d67b3` and Admin `d2c8d54`. |
| DEF-HIGH-14 | Backend `f738362` serves the patient timeline and Mobile `764fa89` renders it with filters and attribution. The PHR E2E suite passed 36/36, including date filters, tied timestamps, record visibility, and patient isolation. The Mobile unit/widget suite passed 119/119. Document chronology uses the recorded upload timestamp because the model has no report date. |
| CI-02/CI-03 | The AI image patch `6dd1628` updates Debian OpenSSL and zstd runtime packages for the seven high-severity findings. The security scan passed on the patch and on Backend development `b74a68f`. Dependency audit, CodeQL, secret scan, and Trivy passed on the verified Backend, Admin and Web revisions below. |

## Automated test counts

- Backend `development` (`bc2557a`) passed ESLint (`0` errors), `tsc --noEmit`, `nest build`, `npm audit --audit-level=high` (`0`), OpenAPI export check (zero diff), `296/296` unit tests (`32/32` suites), and `263/263` E2E tests (`15/15` suites, including `database-rls`). All `8/8` GitHub Actions workflows passed on `bc2557a` (`CD Pipeline - Build & Deploy` passed on `origin/main` `181d269`). [Backend CI](https://github.com/aabdulrafay/healthdastaanbackend/actions/runs/47816166110)
- Mobile `development` (`0cc71b9`) passed `flutter analyze --no-pub` (`0` issues), `119/119` unit/widget/golden tests, and `flutter build web --release`. All `5/5` GitHub Actions workflows passed on `0cc71b9`, including Dev & Staging Android APK builds. [Mobile Android Build](https://github.com/aabdulrafay/healthdastaanmobileapp/actions/runs/47815979060)
- Web `development` (`3c74ae1`) passed Prettier, ESLint, TypeScript, `82/82` Vitest unit tests (`14/14` files), Next.js production build, `32/32` Playwright tests (`PLAYWRIGHT_USE_BUILD=1`), `npm audit --audit-level=high` (`0`), and all `12/12` GitHub Actions runs. [Web Playwright](https://github.com/aabdulrafay/healthdastaanweb/actions/runs/47789384281)
- Admin `development` (`d2c8d54`) passed Prettier, ESLint, TypeScript, `69/69` Vitest unit tests (`15/15` files), Next.js production build, `21/21` synthetic Playwright tests, `1/1` isolated live MFA sign-in (`live-admin.spec.ts`), `npm audit --audit-level=high` (`0`), and all `6/6` GitHub Actions workflows. [Admin CI](https://github.com/aabdulrafay/healthdastaanadmin/actions/runs/47815822140)

## GitHub Actions evidence

- Backend `development` (`bc2557a`): `Backend CI`, `AI Service CI`, `Docker Build Check`, `Documentation`, `Security - Secret Leak Scan`, `Security - Dependency Audit`, `Security - Container Scan`, and `Security - CodeQL SAST` all `completed | success`. [Backend CI](https://github.com/aabdulrafay/healthdastaanbackend/actions/runs/47816166110) · [Trivy](https://github.com/aabdulrafay/healthdastaanbackend/actions/runs/47816166037)
- Mobile `development` (`0cc71b9`): `Build Android App`, `Unit & Widget Tests`, `Lint & Static Analysis`, `Documentation`, and `Build Web Bundle` all `completed | success`. [Mobile Android](https://github.com/aabdulrafay/healthdastaanmobileapp/actions/runs/47815979060)
- Admin `development` (`d2c8d54`): `HealthDastaan Admin CI`, `Documentation`, `Security - Container Scan`, `Security - CodeQL SAST`, `Security - Dependency Audit`, and `Security - Secret Leak Scan` all `completed | success`. [Admin CI](https://github.com/aabdulrafay/healthdastaanadmin/actions/runs/47815822140) · [Trivy](https://github.com/aabdulrafay/healthdastaanadmin/actions/runs/47815822155)
- Web `development` (`3c74ae1`): Prettier, Documentation, ESLint, TypeScript, Vitest, Playwright, Next.js Build, Docker Container Build, and all 4 security workflows all `completed | success`. [Web Actions](https://github.com/aabdulrafay/healthdastaanweb/actions?query=branch%3Adevelopment)
- Backend `CD Pipeline - Build & Deploy` passed on `origin/main` (`181d269`). [CD verification](https://github.com/aabdulrafay/healthdastaanbackend/actions/runs/47816198772)

## Open verification

The G3 gate remains **NO** for Android device/emulator workflows (`NO ANDROID_HOME / adb` on host) and U4 accessibility, real storage streaming, real HAPI R4 validation and synchronization, live email/SMS communications, interactive human UI walkthroughs, and open cross-client UI audit rows (`U-01..U-25` in [DEFECTS.md](../DEFECTS.md)). Builds and fixture tests provide automated evidence for their respective workflows.

## Gate G4 assessment — 2026-12-08

- **Automated backend:** 35 unit suites / 322 tests passed; `tsc --noEmit`, Nest build, ESLint, Prisma generation, and OpenAPI export passed after restoring dependencies and regenerating the client. The appointment E2E suite passed in the DB-backed run.
- **Automated web:** format, lint, typecheck, 14 Vitest files / 85 tests, and production build passed. Playwright is blocked on this host because `127.0.0.1:3101` is denied.
- **Automated admin:** format, lint, typecheck, 15 Vitest files / 69 tests, and production build passed. Its Playwright suite is environment-bound and not counted as complete for the current run.
- **Automated mobile:** Flutter analysis, 134 tests, and release web build passed. No Android SDK/`adb`/emulator or physical device was available.
- **UC-13..UC-18:** Backend unit and DB E2E coverage passed for slot creation, fees, concurrent second booking, cancellation, completion, Encounter creation, and FHIR outbox. The interactive mobile/web walkthrough and actual patient-visible timeline/FHIR export were not executed.
- **UC-01..UC-12:** Focused backend `test/use-cases.e2e-spec.ts` quick regression passed on 2026-12-08: 1 suite / 14 tests passed. A complete live 12-use-case client walkthrough was not executed.

**Gate G4 result: NO.** Blocking items: live mobile/web UC-13..UC-18 walkthrough, real HAPI R4 export/synchronization evidence, real storage verification, Android device/emulator verification, live UC-01..UC-12 regression, and resolution of host/service-bound E2E failures.

## Manual UC-13..UC-18 walkthrough (guided)

Use only synthetic accounts and an isolated backend/database. Capture screenshots plus backend request IDs for each step.

1. **UC-13 doctor slot setup:** sign in as an approved practitioner on web `/doctor/schedule` or mobile doctor navigation. Set the day and night fee, create at least one 30–60 minute day slot and one night slot in the future. Verify a third overlapping slot returns `409 SLOT_OVERLAP`, and deleting an unbooked slot succeeds. Do not claim PASS for unavailable UI until the live screen is used.
2. **UC-14 fee display:** sign out or switch to a patient account. Open the approved doctor's profile and slot list. Verify the day slot uses the day band and fee and the night slot uses the night band and fee. The slot list must not expose `meetingLink`.
3. **UC-15 double booking:** book a free slot once. Repeat the booking from the same patient/session and verify the catalogue message for `SLOT_ALREADY_BOOKED` (`409`). Also attempt concurrent booking from a second patient where feasible and keep exactly one successful booking.
4. **UC-16 appointment visibility:** verify the patient sees only their own appointment in patient appointment history and the assigned doctor sees it in the doctor schedule. A second patient or doctor must not see it.
5. **UC-17 cancellation:** cancel an active booking before its `startTime` with a reason. Verify the status is cancelled, audit evidence is visible to the patient, and the slot becomes free. Retry cancellation after start and verify `400 APPOINTMENT_NOT_CANCELLABLE`.
6. **UC-18 completion:** before `startTime`, verify completion returns `400 APPOINTMENT_NOT_COMPLETABLE`. After `startTime`, complete by the assigned doctor only. Verify an `Encounter` is created and marked finished, a second doctor receives `403`, the appointment status becomes fulfilled, and FHIR outbox/audit records are created.
7. **Patient timeline and FHIR:** open the patient's Book of Life and verify the completed Encounter appears. Export `GET /v1/fhir/me/$everything` or use the patient FHIR screen and verify the Encounter exists in the returned R4 Bundle. For real HAPI verification, confirm HAPI contains the same Encounter and capture the HAPI resource ID.
8. **Access history:** open the patient's access history and verify viewed/created/denied events. The actor, action, timestamp, and result must match the observed flow.