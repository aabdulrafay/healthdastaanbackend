# FYP-I Test Evidence Summary

- **Date:** 2026-12-26
- **Branch:** `hassanzahid`

---

## Automated Verification Results

| Repository | Check / Suite | Command | Result |
|---|---|---|---|
| `healthdastaanbackend` | Unit tests | `npm test` | **PASS** — 54/54 suites, 464/464 tests |
| `healthdastaanbackend` | R1–R7 & S1 Security E2E | `npx jest --config test/jest-e2e.json test/fyp1-r1-r7-security.e2e-spec.ts --no-coverage` | **PASS** — 6/6 tests |
| `healthdastaanbackend` | Lint & Build | `npm run lint && npm run build` | **PASS** |
| `healthdastaanweb` | Lint, Type-check, Format | `npm run lint && npx tsc --noEmit && npm run format:check` | **PASS** (0 errors; 1 pre-existing unused-var warning in unrelated file) |
| `healthdastaanweb` | Unit tests | `npm test` | **PASS** — 16/16 files, 99/99 tests |
| `healthdastaanweb` | Production Build & Playwright E2E | `$env:PLAYWRIGHT_USE_BUILD="1"; npm run build && npm run test:e2e` | **PASS** — 103/103 tests |
| `healthdastaanadmin` | Lint, Type-check, Format | `npm run lint && npm run typecheck && npm run format:check` | **PASS** |
| `healthdastaanadmin` | Unit tests | `npm test` | **PASS** — 19/19 files, 83/83 tests |
| `healthdastaanadmin` | Production Build & Playwright E2E | `npm run build && npm run test:e2e` | **PASS** — 29/29 tests |
| `healthdastaanmobileapp` | Static Analysis, Widget Tests & Debug APK | `flutter analyze && flutter test && flutter build apk --debug --flavor dev` | **PASS** — 0 analyzer issues, 232/232 tests, `app-dev-debug.apk` built |
