# Security Architecture

> **Status:** Current · **Last updated:** 2026-12-15 · **Owner:** Abdul Rafay · **Source of truth for:** Zero-trust controls, JWT/refresh rotation, RBAC, RLS, CNIC encryption, BFF boundary, input/upload/SSRF guards, and security posture

---

## December 2026 API hardening

- Browser requests receive credentialed CORS headers only for exact origins in CORS_ALLOWED_ORIGINS. An empty list grants no cross-origin browser access. Helmet sets HSTS, CSP and nosniff, and the server disables X-Powered-By. Production disables Swagger UI and its JSON route even if ENABLE_SWAGGER is true.
- JSON and URL-encoded bodies are limited to 100 KiB. The shared validation pipe rejects undeclared DTO properties. Multipart uploads use separate size and byte-signature checks.
- HS256 is the only accepted JWT signing algorithm. Existing access-token, refresh-token and session deadlines still apply. Rate limits apply before authentication where appropriate. The SMS provider path also claims a durable maximum of ten OTP dispatch attempts per number per Pakistan calendar day.
- The backend authorizes document and credential access before signing an internal object GET for 60 seconds. The existing authenticated routes stream the binary. Storage URLs, keys and filenames stay out of request and provider logs. Bucket public access and listing require separate environment verification.
- SMS and email requests use environment-controlled destinations, bounded timeouts and refused redirects. HAPI requests reject invalid FHIR resource references before dispatch and discard upstream error bodies.
- See the [B4 security review](../05-quality/SECURITY_REVIEW_2026-12.md) for execution evidence and remaining gates.

## 1. Zero-Trust Security Posture

HealthDastaan treats all client applications (`healthdastaanmobileapp`, `healthdastaanweb`, `healthdastaanadmin`, external EHR clients) as untrusted:
1. Identity (`userId`, `patientId`, `practitionerId`, `organizationIds`, `roles`) is derived server-side by `JwtStrategy.validate()` from live PostgreSQL state on every request.
2. Protected endpoints deny by default (`JwtAuthGuard` + `RolesGuard`), followed by service-level ownership or `ConsentService` checks.
3. Database access is gated by fail-closed PostgreSQL Row-Level Security (`PrismaService.withContext()`).
4. Sensitive fields (CNIC, passwords, OTPs, JWTs, refresh tokens, `clientSecret`, health payloads) are redacted from logs and omitted from error responses.

---

## 2. Authentication & Session Security

### 2.1 Dual-Channel OTP Registration (`pending_registrations`)

- **Patients, Practitioners & Organizations (CR-02-01)**: signup stages encrypted registration payloads (AES-256-GCM national ID where applicable, bcrypt password hash, and independent SHA-256 OTP hashes for phone and email) without inserting permanent user, patient, practitioner, organization or identifier rows.
- `/v1/auth/verify-otp` and `/v1/auth/resend-otp` require a channel; each challenge has independent expiry, failed-attempt and resend state. Codes are never returned or stored in plaintext. Permanent records are committed atomically only after both channels verify.
- Expired or abandoned challenges do not reserve contact or identity values. Existing users can sign in and verify missing channels through the authenticated `/v1/auth/me/verify/*` routes. Contact changes remain pending until the new value is verified; the old value is notified after confirmation.
- **Registration duplicate feedback (CR-02-02)**: check phone, email and national identity before OTP delivery; return only a field-specific code and safe recovery instruction, never details about another account. Rate-limit checks by IP and HMACed identifier, and audit repeated hits without raw values. Login, forgot-password and resend responses remain enumeration-safe.
- **Dual-Role Linking**: Silent merging of roles on public registration returns `409 Conflict`; verified patients add a practitioner profile only via authenticated `POST /v1/auth/roles/practitioner` (`@Roles('patient')`).

### 2.2 Profile Completion Authorization

`GET /v1/auth/me` reports role-specific profile status and `missingFields`. `RequireCompleteProfile` guards profile-dependent appointment, consent, scheduling, and shared-patient actions in the backend; an incomplete profile receives `403 PROFILE_INCOMPLETE`. Profile read/update and verification routes remain available to remediate the profile. Client-side checks are only a UX mirror and never authorize the operation.

### 2.3 JWT Validation & Token Family Rotation (`JwtStrategy` & `AuthService`)

- **Access Token**: Short-lived signed JWT (`JWT_ACCESS_EXPIRATION`, default `15m`) carrying `sub`, `roles`, `activeRole`, and session family ID `fid`.
- **Refresh Token**: Cryptographically random token stored as SHA-256 hash in `refresh_tokens` (`JWT_REFRESH_EXPIRATION`, default `7d`) with `familyId` lineage and `replacedById` chaining.
- **Replay Detection**: Presenting an already-revoked refresh token triggers `revokeTokenFamily(familyId)` across all sessions in that family.
- **Immediate Session Cutoff**: On every authenticated request, `JwtStrategy.validate()` (`src/modules/auth/strategies/jwt.strategy.ts`) queries live DB state:
  - Rejects `lockedUntil > now` or `user.status !== 'active'`.
  - Checks `hasActiveSessionInFamily(sub, fid)` so revoked sessions terminate immediately before access token expiry.
  - Recomputes `roles` from live DB (`patient`, approved `practitioner`, `verified` `organization_members` -> `org_staff`/`org_<staffRole>`, `adminProfile` -> `admin`/`super_admin`/sub-roles).
  - Handles `payload.type === 'client_credentials'` (`isApiClient: true`, `roles: ['api_client']`) after checking live `apiClient.status === 'active'` and `organization.status === 'verified'`.
- **Anti-Enumeration**: Login (`POST /v1/auth/login`) uses constant-time dummy bcrypt hashing (`DUMMY_BCRYPT_HASH`) for missing users and locks accounts after failed attempts.

### 2.4 Platform Admin TOTP MFA (`S2-01` — Enforced) & Practitioner Application Sessions (`S2-05`)

TOTP sign-in and recovery-code regeneration claim a strictly newer step on the active admin's current MFA enrollment. Regeneration commits the claim and replacement hashes together so a failed rotation leaves both the step and prior codes available.

- **Mandatory Admin MFA (`UC-M1-19` / `FR-097`)**: Platform admin password sign-in issues only a 5-minute single-use `mfaToken` (`{ mfaRequired: true, mfaToken, enrolled }`) and **no** session tokens. Admins enroll via `POST /v1/auth/mfa/setup` + `POST /v1/auth/mfa/setup/verify` (AES-256-GCM encrypted secret in `users.mfa_secret_encrypted`, 10 single-use SHA-256 recovery codes in `mfa_recovery_codes`, step-replay protection via `mfa_last_used_step`, account/IP rate limiting) or verify via `POST /v1/auth/mfa/challenge`. `MfaVerifiedGuard` rejects any `/v1/admin/*` or `/v1/identity/*` request unless `mfaVerified = true` on a live enrolled admin session (`403 MFA_REQUIRED`).
- **Practitioner Application Session (`S2-05`)**: Pending or rejected practitioner portal logins receive `403 PRACTITIONER_NOT_APPROVED` / `403 PRACTITIONER_REJECTED` alongside a 10-minute server-revocable `applicationToken` (`aud: 'healthdastaan-api'`, `scope: 'practitioner_application'`, `application_sessions` table). `JwtAuthGuard` and `RolesGuard` reject application tokens on all clinical, shared, org, profile, and admin routes; only `@AllowApplicationSession()` routes (`GET /v1/practitioners/me/application`, `POST /v1/practitioners/me/credentials`, `DELETE /v1/practitioners/me/credentials/:id`, `POST /v1/practitioners/me/application/resubmit`, `POST /v1/auth/logout`) permit them.
- **Production DB Fail-Closed RLS Check (`S2-08`)**: Under `NODE_ENV=production`, `PrismaService.onModuleInit()` refuses to boot if `DATABASE_URL_APP` is unset or if `pg_roles` reports `rolsuper = true` or `rolbypassrls = true` for `current_user`; `GET /v1/health/ready` reports live `rls` enforcement state.

---

## 3. Role-Based Access Control (`RolesGuard`)

`RolesGuard` (`src/common/guards/roles.guard.ts`) validates `@Roles(...)` metadata against `VALID_SYSTEM_ROLES` at module startup (`onModuleInit`):
- `UserRole`: `patient`, `practitioner`, `org_staff`, `admin`
- `AdminRole`: `super_admin`, `verification_admin`, `support_admin`, `compliance_admin`, `api_control_admin`
- `OrgStaffRole` prefixed: `org_owner`, `org_admin`, `org_staff`
- M2M: `api_client`

Unrecognized role strings throw `InternalServerErrorException` at boot, preventing silent misconfiguration.

---

## 4. Cryptography & PII Protection

### 4.1 Pakistani CNIC Protection (`cnic-crypto.util.ts`)

Per `ADR-030` / `ADR-BE-013`, CNIC values are never stored in plaintext:
- **Authenticated Encryption**: `encryptCnic()` uses **AES-256-GCM** with `CNIC_ENCRYPTION_KEY` (32 bytes / 64 hex chars) and a fresh 12-byte random nonce per encryption (`v1:<nonce_hex>:<authTag_hex>:<ciphertext_hex>`).
- **Deterministic Lookup Fingerprint**: `hashCnicHmac()` uses **HMAC-SHA256** (`CNIC_HMAC_SECRET`) stored in `patient_identifiers.lookup_hash` for indexed uniqueness checks, login lookup, and MPI duplicate detection.
- **Key Separation**: `env.validation.ts` rejects startup if `CNIC_ENCRYPTION_KEY === CNIC_HMAC_SECRET`.
- **Masking**: Own-profile responses show CNIC as `*****-*******-X`; passports show only their last four characters. Full identity is available only through password re-confirmation at `POST /v1/me/identity/reveal`, which is throttled, audited, and non-cacheable. FHIR exports expose only HMAC fingerprints (`BR-M5-06`).

### 4.2 Log & Error Sanitization

- `LoggerModule` (`src/app.module.ts`) redacts `req.headers.authorization`, `cookie`, `set-cookie`, and `x-api-key`, and serializes only method, URL, query, params, and status code (no request/response bodies).
- `SanitizeLogInterceptor` and `GlobalExceptionFilter` strip sensitive details and map Prisma errors (`P2002` → `409 CONFLICT`, `P2025` → `404 NOT_FOUND`, `P2003` → `400 BAD_REQUEST`) without exposing SQL internals in production.

---

## 5. Browser Isolation (BFF Pattern) & Mobile Storage

- **`healthdastaanweb` & `healthdastaanadmin`**: Browsers never hold JWTs in `localStorage`, `sessionStorage`, or JS-readable cookies. Next.js server routes (`/api/auth/*`, `/api/proxy/[...path]`) store tokens in `HttpOnly; Secure; SameSite` cookies (`SameSite=Strict` on admin) and enforce strict path allowlists and CSRF `Origin`/`Sec-Fetch-Site` checks. Both portals disable `X-Powered-By` (`poweredByHeader: false`) and enforce `X-Frame-Options: DENY` + `frame-ancestors 'none'` at both `next.config.ts` and `vercel.json`.
- **`healthdastaanmobileapp`**: Stores tokens in OS keystore via `flutter_secure_storage` (`KeyCipherAlgorithm.RSA_ECB_OAEPwithSHA_256andMGF1Padding` + `StorageCipherAlgorithm.AES_GCM_NoPadding` on Android; `first_unlock` on iOS) and enforces `FLAG_SECURE`, `allowBackup="false"`, and `usesCleartextTraffic="false"` on staging/release builds.
- See [SECURITY_SCAN_2026-12-16.md](../05-quality/reports/SECURITY_SCAN_2026-12-16.md) for the December 15/16 dependency, header, secret, and zero-trust verification scan.

---

## 6. Input, Upload, SSRF & Network Controls

| Control | Implementation | Protection |
|---|---|---|
| **DTO Whitelisting** | Global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `enableImplicitConversion: false`) | Rejects mass assignment & unexpected payload keys |
| **HTTP Headers & CORS** | Strict Helmet defaults, public-asset-only cross-origin resource policy and exact CORS origin allowlist | Clickjacking, MIME sniffing, origin isolation |
| **Rate Limiting** | `ThrottlerGuard` (`100` req / `60s` default) + tighter `@Throttle` on login, resend-otp, org registration | Brute-force & OTP abuse prevention |
| **File Uploads** | `FileUploadValidator` (`src/common/validators/file-upload.validator.ts`) | Max `5 MB`, MIME allowlist (`application/pdf`, `image/jpeg`, `image/png`), SVG rejected unconditionally, magic-byte header verification |
| **Outbound SSRF Filter** | `SsrfFilterService` (`src/common/services/ssrf-filter.service.ts`) | Blocks `localhost`, `127.0.0.1`, `::1`, RFC 1918 private ranges, and `169.254.169.254` cloud metadata on DNS resolution |
| **Audit Trail** | `AuditService` + PostgreSQL append-only triggers on `audit_log` & `patient_merge_history` | Immutable logging of granted/denied clinical access, auth events, admin actions, and merges |

---

## 7. Security Stabilization Status

All `S2-01` through `S2-08` controls are implemented and verified in [DEFECTS.md](../05-quality/DEFECTS.md):
- **`S2-01`**: Mandatory Admin TOTP MFA, recovery codes, rate-limiting, `MfaVerifiedGuard`, and admin MFA reset.
- **`S2-02`**: Patient PHR writes hardcoded to `SYSTEM_ORGANIZATION_ID` (except `hospital_mrn` targeting an active verified org, stored unverified).
- **`S2-03`**: Deterministic `409 CONFLICT` under parallel same-CNIC registration completion.
- **`S2-04`**: Ambiguous `PATCH /v1/admin/practitioners/:id/verification` removed in favor of audited `POST .../revoke`.
- **`S2-05`**: Limited `practitioner_application` sessions, multipart credential uploads/deletes, and rejected application resubmission.
- **`S2-06`**: OTP-first organization registration staged in `pending_registrations`.
- **`S2-07`**: Allergy R4 enums and LOINC/UCUM allowlists enforced in DTOs, service, and mappers.
- **`S2-08`**: Fail-closed production `DATABASE_URL_APP` + `pg_roles` (`rolsuper = false`, `rolbypassrls = false`) startup gate and `/v1/health/ready` check.


Feature flag changes require an MFA-verified administrator with the API control or super-admin role. Login and consent withdrawal remain available, and rejected disablement attempts are audited. Unknown operational flags fail closed.

### Session inactivity and absolute expiry

The Passport JWT strategy checks the server-side session family on every authenticated user request. It inspects the family even when the signed access token has expired so the server can distinguish inactivity from ordinary access-token expiry. An expired access token never authorizes an operation or advances activity. Administrator guards require both live MFA enrollment and MFA verification on the token and session record.

Session mutations serialize per user in a PostgreSQL transaction. A device-level revocation is scoped to the authenticated owner and stable family ID. Another administrator’s sessions require verified super-admin access and a reason. The public feature catalogue exposes availability and generic messages only. Operational reasons remain in the admin audit and feature management views.

### Test payment data

The mock provider validates an HMAC over the original webhook bytes before any payment update. Checkout and simulation bind ownership to the verified patient identity. Clinician reads return a status projection after appointment assignment checks. Administration requires live admin roles and session-bound MFA. Card fields are rejected by request validation. Webhook signatures are excluded from request logging.

## 8. Commit Authorship Controls

All four repositories reject new commits whose author or committer email is not in `.githooks/allowed-identities.txt`, and commits with tool co-author trailers or attribution lines. Local hooks check commits before they leave a developer's clone, and the `Commit Policy` workflow checks the commits each push or pull request adds, using the policy from the base branch. Existing history is not checked or changed. See [Git authorship governance](../06-operations/GIT_GOVERNANCE.md).
