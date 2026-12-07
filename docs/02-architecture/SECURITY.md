# Security Architecture

> **Status:** Current · **Last updated:** 2026-12-07 · **Owner:** Abdul Rafay · **Source of truth for:** Zero-trust controls, JWT/refresh rotation, RBAC, RLS, CNIC encryption, BFF boundary, input/upload/SSRF guards, and closed security posture

---

## 1. Zero-Trust Security Posture

HealthDastaan treats all client applications (`healthdastaanmobileapp`, `healthdastaanweb`, `healthdastaanadmin`, external EHR clients) as untrusted:
1. Identity (`userId`, `patientId`, `practitionerId`, `organizationIds`, `roles`) is derived server-side by `JwtStrategy.validate()` from live PostgreSQL state on every request.
2. Protected endpoints deny by default (`JwtAuthGuard` + `RolesGuard`), followed by service-level ownership or `ConsentService` checks.
3. Database access is gated by fail-closed PostgreSQL Row-Level Security (`PrismaService.withContext()`).
4. Sensitive fields (CNIC, passwords, OTPs, JWTs, refresh tokens, `clientSecret`, health payloads) are redacted from logs and omitted from error responses.

---

## 2. Authentication & Session Security

### 2.1 OTP-First Registration (`pending_registrations`)

- **Patients, Practitioners & Organizations (`S2-06`)**: `POST /v1/auth/register/patient`, `POST /v1/auth/register/practitioner`, and `POST /v1/organizations/register` all stage encrypted signup payloads (AES-256-GCM CNIC where applicable, bcrypt password hash, SHA-256 OTP hash) in `pending_registrations` without inserting rows into `users`, `patients`, `practitioners`, or `organizations`.
- Permanent account rows are created atomically inside `verifyOtp` (`POST /v1/auth/verify-otp`) serialized by `pg_advisory_xact_lock`, rejecting parallel duplicate CNIC claims deterministically with `409 CONFLICT` (`S2-03`).
- **Dual-Role Linking**: Silent merging of roles on public registration returns `409 Conflict`; verified patients add a practitioner profile only via authenticated `POST /v1/auth/roles/practitioner` (`@Roles('patient')`).

### 2.2 JWT Validation & Token Family Rotation (`JwtStrategy` & `AuthService`)

- **Access Token**: Short-lived signed JWT (`JWT_ACCESS_EXPIRATION`, default `15m`) carrying `sub`, `roles`, `activeRole`, and session family ID `fid`.
- **Refresh Token**: Cryptographically random token stored as SHA-256 hash in `refresh_tokens` (`JWT_REFRESH_EXPIRATION`, default `7d`) with `familyId` lineage and `replacedById` chaining.
- **Replay Detection**: Presenting an already-revoked refresh token triggers `revokeTokenFamily(familyId)` across all sessions in that family.
- **Immediate Session Cutoff**: On every authenticated request, `JwtStrategy.validate()` (`src/modules/auth/strategies/jwt.strategy.ts`) queries live DB state:
  - Rejects `lockedUntil > now` or `user.status !== 'active'`.
  - Checks `hasActiveSessionInFamily(sub, fid)` so revoked sessions terminate immediately before access token expiry.
  - Recomputes `roles` from live DB (`patient`, approved `practitioner`, `verified` `organization_members` -> `org_staff`/`org_<staffRole>`, `adminProfile` -> `admin`/`super_admin`/sub-roles).
  - Handles `payload.type === 'client_credentials'` (`isApiClient: true`, `roles: ['api_client']`) after checking live `apiClient.status === 'active'` and `organization.status === 'verified'`.
- **Anti-Enumeration**: Login (`POST /v1/auth/login`) uses constant-time dummy bcrypt hashing (`DUMMY_BCRYPT_HASH`) for missing users and locks accounts after failed attempts.

### 2.3 Platform Admin TOTP MFA (`S2-01` — Enforced) & Practitioner Application Sessions (`S2-05`)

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
- **Masking**: `maskCnic()` formats authorized displays as `XXXXX-*******-X`; FHIR exports expose only HMAC fingerprints (`BR-M5-06`).

### 4.2 Log & Error Sanitization

- `LoggerModule` (`src/app.module.ts`) redacts `req.headers.authorization`, `cookie`, `set-cookie`, and `x-api-key`, and serializes only method, URL, query, params, and status code (no request/response bodies).
- `SanitizeLogInterceptor` and `GlobalExceptionFilter` strip sensitive details and map Prisma errors (`P2002` → `409 CONFLICT`, `P2025` → `404 NOT_FOUND`, `P2003` → `400 BAD_REQUEST`) without exposing SQL internals in production.

---

## 5. Browser Isolation (BFF Pattern) & Mobile Storage

- **`healthdastaanweb` & `healthdastaanadmin`**: Browsers never hold JWTs in `localStorage`, `sessionStorage`, or JS-readable cookies. Next.js server routes (`/api/auth/*`, `/api/proxy/[...path]`) store tokens in `HttpOnly; Secure; SameSite` cookies (`SameSite=Strict` on admin) and enforce strict path allowlists and CSRF `Origin`/`Sec-Fetch-Site` checks.
- **`healthdastaanmobileapp`**: Stores tokens in OS keystore via `flutter_secure_storage` (Android `encryptedSharedPreferences` alignment tracked in `S2-3` / `S2-10`).

---

## 6. Input, Upload, SSRF & Network Controls

| Control | Implementation | Protection |
|---|---|---|
| **DTO Whitelisting** | Global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `enableImplicitConversion: false`) | Rejects mass assignment & unexpected payload keys |
| **HTTP Headers & CORS** | `helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } })` + explicit origin allowlist | Clickjacking, MIME sniffing, origin isolation |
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
