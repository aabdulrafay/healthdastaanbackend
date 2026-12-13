# U4 client verification — 2026-12-08

> Status: Current | Last updated: 2026-12-08

The U4 consistency review records the browser evidence, exact gate results, and remaining verification gaps for the client `ui/u4-review` branches. All browser fixtures were synthetic and isolated.

[Review and verification results](UI_CONSISTENCY_REVIEW_2026-12-07.md)

## Local release checks against main-equivalent commits

The checkouts were on `rafay`; each `HEAD` matched its local `main` commit. No remote was contacted. Unit/widget suites ran. Browser E2E attempts and their environment failures are recorded below; backend DB E2E, Mobile E2E, and live-service tests were not run.

| Repository | Commit | Lint / analyzer | Type-check | Unit / widget tests | Production build | Browser E2E |
|---|---|---|---|---|---|---|
| Backend | `b193232` | `npm run lint -- --no-fix` — PASS | `npm exec -- tsc --noEmit` — PASS | `npm test -- --runInBand` — 35 suites, 322 tests PASS | `npm run build` — PASS | Not run; database target isolation not established |
| Web | `c7fcd2e` | `npm run lint` — PASS | `npm run typecheck` — PASS | `npm test -- --run` — 14 files, 85 tests PASS | `npm run build` — PASS | Blocked before tests: local web server could not bind `127.0.0.1:3101` (`EACCES`) |
| Admin | `cff398b` | `npm run lint` — PASS | `npm run typecheck` — PASS | `npm test -- --run` — 15 files, 69 tests PASS | `npm run build` — PASS | `npm run test:e2e` — 3/21 passed; 18 failed before execution because Playwright Chromium was not installed |
| Mobile | `cafc700` | `flutter analyze --no-pub` — PASS, no issues | Included in analyzer — PASS | `flutter test --no-pub` — 134 tests PASS | `flutter build web --release -t lib/main.dart --dart-define-from-file=env/staging.example.json` — PASS | Not run |

These results do not close pending live checks for S2-05, S2-06, S2-11, G4 infrastructure, or U4 accessibility and device verification. The browser E2E failures are environment blocks, not passes; no browser suite is represented as fully passing by this report.
