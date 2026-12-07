# FYP-I stabilization verification

- **Date** 2026-12-07 PKT
- **Last updated** 2026-12-07
- **Gate G3** Open

This checkpoint supersedes the open coding findings in the [December 6 verification report](TEST_REPORT_2026-12-06.md) where the evidence below records a resolved defect. Testing used synthetic accounts, isolated PostgreSQL on loopback with an application role without BYPASSRLS, disabled outbound email and SMS, an in-memory S3 fixture, and a local FHIR fixture.

| Defect | Implementation and evidence |
| --- | --- |
| DEF-HIGH-25 | Backend merge `6ebbcbe` integrates identity merge, undo, and FHIR outbox consistency. The previous verification recorded 40 passing identity E2E tests. Real HAPI verification remains pending. |
| DEF-HIGH-05 | Mobile merge `455fa83` clears cached authorization on server rejection and limits offline fallback to intact credentials. Mobile unit and widget tests passed. |
| DEF-HIGH-31 | Backend `c9ffdc0`, Web `e9acf14`, and Mobile `06d3b36` contain secure streaming and in-memory viewing. PHR E2E and Mobile viewer tests passed against fixtures. Real storage and physical-device verification remain pending. |
| DEF-MED-15 | Backend `c9b83cd` and Admin `124721f` enforce approved keys and mandatory safeguards and display recorded metadata. Backend admin API E2E passed 19/19 and Admin browser E2E passed 21/21. The verified fixes were merged at Backend `38d67b3` and Admin `d2c8d54`. |
| DEF-HIGH-14 | Backend `f738362` serves the patient timeline and Mobile `764fa89` renders it with filters and attribution. The PHR E2E suite passed 36/36, including date filters, tied timestamps, record visibility, and patient isolation. The Mobile unit/widget suite passed 119/119. Document chronology uses the recorded upload timestamp because the model has no report date. |
| CI-02/CI-03 | The AI image patch `6dd1628` updates Debian OpenSSL and zstd runtime packages for the seven high-severity findings. The security scan passed on the patch and on Backend development `b74a68f`. Dependency audit, CodeQL, secret scan, and Trivy passed on the verified Backend, Admin and Web revisions below. |

## Automated test counts

- Backend Book of Life branch CI passed 296 unit tests and 263 E2E tests. The local Backend unit run also passed all 296 tests. [Backend CI](https://github.com/aabdulrafay/healthdastaanbackend/actions/runs/47811022796)
- Mobile local unit and widget regression passed 119 tests. [Mobile branch test run](https://github.com/aabdulrafay/healthdastaanmobileapp/actions/runs/47811027784)
- Admin development Playwright passed 21 tests and Web development Playwright passed 32 tests. [Admin CI](https://github.com/aabdulrafay/healthdastaanadmin/actions/runs/47809932612) ? [Web Playwright](https://github.com/aabdulrafay/healthdastaanweb/actions/runs/47789384281)

## GitHub Actions evidence

- Backend development `b74a68f` passed lint, unit and E2E, Docker build, AI CI, documentation, dependency audit, CodeQL, secret scan and both Trivy jobs. [Backend CI](https://github.com/aabdulrafay/healthdastaanbackend/actions/runs/47809917893) · [Trivy](https://github.com/aabdulrafay/healthdastaanbackend/actions/runs/47809917849)
- Admin development `d2c8d54` passed Admin CI, documentation and all four security workflows. [Admin CI](https://github.com/aabdulrafay/healthdastaanadmin/actions/runs/47809932612) · [Trivy](https://github.com/aabdulrafay/healthdastaanadmin/actions/runs/47809932558)
- Web development `3c74ae1` passed Prettier, Markdown links, ESLint, TypeScript, unit/security tests, Playwright, production build, Docker build and all four security workflows. [Web Actions](https://github.com/aabdulrafay/healthdastaanweb/actions?query=branch%3Adevelopment)
- Backend CD Verify Tests & Build passed on the most recent inspected main run, `e92129d`. [CD verification](https://github.com/aabdulrafay/healthdastaanbackend/actions/runs/47782622514/job/146505005476)

## Open verification

The prior G3 gate remains open for Android device workflows and accessibility, real storage streaming, real HAPI R4 validation and synchronization, and any live communications checks that require external test services. Builds and fixture tests provide automated evidence for their respective workflows.
