# Cross-Repository Security Scan Report — 2026-12-16

> **Status:** Partial execution (local Docker daemon stopped) · **Last updated:** 2026-12-15 · **Owner:** Abdul Rafay · **Source of truth for:** Dependency audit, secrets review, passive header verification, mobile static security audit, JS bundle/storage hygiene, zero-trust E2E parity, and GitHub CI security workflow findings across all four repositories

Related documents: [Security Architecture](../../02-architecture/SECURITY.md) · [B4 Security Review](../SECURITY_REVIEW_2026-12.md) · [Defects Ledger](../DEFECTS.md) · [Mobile Security Decisions](https://github.com/aabdulrafay/healthdastaanmobileapp/blob/development/docs/SECURITY_DECISIONS.md)

---

## 1. Scope & Allowed Targets

All scans targeted strictly HealthDastaan-owned systems (`localhost`, `api.healthdastaan.com`, `healthdastaan.com`, `www.healthdastaan.com`, `admin.healthdastaan.com`, `fhir.healthdastaan.com`, and local git working trees). No third-party systems were scanned, and only synthetic accounts / passive read checks were used.

---

## 2. Scan Matrix by Tool & Target

| Check / Tool | Version / Source | Target | Findings by Severity | Status / Fix / Accepted Risk |
| --- | --- | --- | --- | --- |
| **NPM Audit** (`npm audit`) | npm CLI (`npm audit --omit=dev` & full) | `healthdastaanbackend` | **0 Critical, 0 High**, 13 Moderate, 1 Low (`total: 14`; `@nestjs/core`, `@nestjs/cli`, `ajv`, `file-type`, `qs`, `webpack`) | **Pass (`>= High`)**. Safe minor updates leave major breaking framework upgrades (`@nestjs/core@12`, `@nestjs/cli@12`) deferred cleanly to post-FYP-I. |
| **NPM Audit** (`npm audit`) | npm CLI | `healthdastaanweb` | **0 Critical, 0 High, 0 Moderate, 0 Low** | **Pass (`0` vulnerabilities)**. |
| **NPM Audit** (`npm audit`) | npm CLI | `healthdastaanadmin` | **0 Critical, 0 High, 0 Moderate, 0 Low** | **Pass (`0` vulnerabilities)**. |
| **Python Audit** (`pip-audit`) | `pip-audit 2.10.1` (`Security - Dependency Audit` run `49488027598`) | `healthdastaanbackend/ai-service/requirements.txt` | **0 vulnerabilities** (`No known vulnerabilities found`) | **Pass**. |
| **Flutter Dependencies** (`flutter pub outdated`) | `Flutter 3.50.0` (local) / `3.44.8` (CI) | `healthdastaanmobileapp` | **0 known security advisories** reported by pub client; outdated major/minor updates (`go_router 18.2.1`, `cached_network_image 4.1.1`, `pdfrx 3.7.0`, `google_fonts 9.0.0`, `freezed 4.0.3`, `very_good_analysis 11.1.0`, `flutter_riverpod 3.5.0`) | **Pass (advisories)**. Major package upgrades (`go_router`, `pdfrx`, `freezed`, `google_fonts`, `cached_network_image`) deferred cleanly post-FYP-I. |
| **Secrets Scan** (`Gitleaks`) | `gitleaks 8.24.3` via GitHub Actions (`secret-scan.yml`) across all 4 repos; `gitleaks 8.30.1` baseline (`SECURITY_REVIEW_2026-12.md`) | All 4 repos' current commits & local git history | **0 leaks** in HEAD/PR diffs across all 4 repos; **3 legacy `generic-api-key` matches** previously flagged in older backend git history | Standalone `gitleaks` CLI absent on this Windows workstation; CI verified `0` new leaks on every PR/branch. Historical history preserved per rule (`git` history never rewritten); zero live credentials rotated. |
| **GitHub Security Workflows** | `CodeQL SAST`, `Trivy Container Scan` (`CRITICAL,HIGH`), `Dependency Audit`, `Secret Leak Scan` via `gh run view` | `backend` (`49488027599`–`599`), `web` (`49486235466`–`574`), `admin` (`49465306126`–`176`) | **0 CRITICAL / 0 HIGH** Trivy image findings (`node:22-alpine`, `ai-service` `CI-02` now green); CodeQL SARIF analysis runs passed (`code-scanning/alerts` API returned HTTP 404 alert API not enabled on repo) | **Pass**. Dependabot API returned `403` (disabled on repos); container, SAST, audit, and secret checks passed in GitHub Actions. |
| **Passive Live Host Header Check** | PowerShell `Invoke-WebRequest -Method Head` (`HTTP/TLS` passive read) | `api.healthdastaan.com/v1/health`, `healthdastaan.com`, `www.healthdastaan.com`, `admin.healthdastaan.com`, `fhir.healthdastaan.com` | **Medium (Fixed in code):** `www.healthdastaan.com` exposed `X-Powered-By: Next.js` and `X-Frame-Options: SAMEORIGIN` (`healthdastaanweb/vercel.json`); `admin` omitted `poweredByHeader: false`; CSP uses `'unsafe-inline'` for Next.js inline hydration (`Low`, accepted risk without nonce middleware); `fhir` returned `HTTP 401` (protected) | **Fixed:** Updated `healthdastaanweb/vercel.json` `X-Frame-Options` `SAMEORIGIN` → `DENY`, added `poweredByHeader: false` in `web` & `admin` `next.config.ts`, and added Playwright assertions rejecting `x-powered-by`. Live production domains will reflect fixes upon next authorized release to `main`. |
| **OWASP ZAP Baseline (Passive Docker Scan)** | Docker Desktop daemon (`npipe:////./pipe/dockerDesktopLinuxEngine`) | `healthdastaan.com`, `admin.healthdastaan.com`, `api.healthdastaan.com` | **BLOCKED locally** (Docker daemon not running on workstation) | Passive live HTTP security header inspection executed directly above; full ZAP Docker baseline remains blocked on host Docker daemon availability. |
| **Mobile Release APK + MobSF Static Scan** | Local Gradle `9.1.0` / `Flutter 3.50.0` + source static inspection (MobSF Docker **BLOCKED**) | `healthdastaanmobileapp` | **0 High/Critical manifest/code issues**; **Medium (Deferred): `signingConfigs.debug`** on `buildTypes.release` (`android/app/build.gradle.kts:35`) | Verified `AndroidManifest.xml`: `usesCleartextTraffic="false"` (`true` only in `dev`/`debug`), `allowBackup="false"`, `fullBackupContent="false"`, `MainActivity` only `exported="true"` launcher, `MainActivity.kt` sets `FLAG_SECURE`, `FlutterSecureStorageService` pins RSA-OAEP + AES-GCM ciphers, zero `print`/`debugPrint` or HTTP calls in `lib/`. GitHub CI builds APKs on Flutter `3.44.8`; local release APK + MobSF Docker scan blocked by stopped Docker daemon and host Flutter/Gradle `9.1.0` mismatch. Release keystore signing tracked as `DEF-SEC-MOBILE-RELEASE` in [DEFECTS.md](../DEFECTS.md). |
| **Zero-Trust E2E, JS Bundles & Browser Storage** | Static bundle & source check + Backend CI `run 49488027582` (`RUN_DB_TESTS=true`) | `healthdastaanbackend`, `healthdastaanweb/.next`, `healthdastaanadmin/.next` | **0 leaks** (`0` JWT/CNIC literals in `.next/static/*.js`, `0` tokens/CNICs in `localStorage`/`sessionStorage`/`document.cookie`); `test/zero-trust.e2e-spec.ts` (`12` specs) **PASS** within CI E2E suite (`19/19` suites, `354/354` tests) | Local `zero-trust.e2e-spec.ts` failed to connect to `127.0.0.1:55484` (no local PostgreSQL running); full suite verified green against PostgreSQL 16 + `NOBYPASSRLS` role in CI run `49488027582`. `sessionStorage` stores only opaque challenge/reset UI state (`id`, `identifier`, masked channels) cleared on completion. |

---

## 3. Fixes Applied & Accepted Risks

### Fixes Applied
1. **`healthdastaanweb/vercel.json`**: Changed `X-Frame-Options` from `SAMEORIGIN` to `DENY` so Vercel edge headers match `next.config.ts` and `frame-ancestors 'none'`.
2. **`healthdastaanweb/next.config.ts` & `healthdastaanadmin/next.config.ts`**: Set `poweredByHeader: false` to suppress `X-Powered-By: Next.js` framework fingerprinting.
3. **E2E Regression Guards**: Added `expect(headers["x-powered-by"]).toBeUndefined()` to `healthdastaanweb/e2e/cr02-refinement.spec.ts` and `healthdastaanadmin/e2e/cr02-admin.spec.ts`.

### Accepted Risks (With Reason)
- **CSP `'unsafe-inline'` in Next.js Web & Admin:** Retained for Next.js inline hydration/theme bootstrap scripts (`layout.tsx`), mitigated by `default-src 'self'`, `object-src 'none'`, strict `connect-src`, `HttpOnly` BFF cookies (zero JS token access), and strict `frame-ancestors 'none'`.
- **NPM Moderate/Low Advisories in `healthdastaanbackend` (`13` Moderate, `1` Low):** Dev/tooling and framework major-version bumps (`@nestjs/core@12`, `@nestjs/cli@12`, `webpack`, `ajv`); zero High/Critical findings, deferred safely post-FYP-I.
- **Git History Matches (`3` legacy `generic-api-key` matches in `SECURITY_REVIEW_2026-12.md`):** Preserved without rewriting Git history (`0` working-tree/recent PR leaks).
