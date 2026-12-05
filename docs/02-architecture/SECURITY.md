# Security Architecture

> **Status:** Current · **Last updated:** 2026-12-05 · **Owner:** Abdul Rafay · **Source of truth for:** Zero-trust controls, JWT/refresh rotation, RBAC, RLS, CNIC encryption, BFF boundary, input/upload/SSRF guards, and open security blockers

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

- **Patients & Practitioners**: `POST /v1/auth/register/patient` and `POST /v1/auth/register/practitioner` stage encrypted signup payloads (AES-256-GCM CNIC, bcrypt password hash, SHA-256 OTP hash) in `pending_registrations` without inserting rows into `users`, `patients`, or `practitioners`.
- Permanent account rows are created atomically inside `verifyOtp` (`POST /v1/auth/verify-otp`) serialized by `pg_advisory_xact_lock`.
- **Dual-Role Linking**: Silent merging of roles on public registration returns `409 Conflict`; verified patients add a practitioner profile only via authenticated `POST /v1/auth/roles/practitioner` (`@Roles('patient')`).
- **Known Gap (`S2-06`)**: `OrganizationsService.registerOrganization` currently creates `Organization` (`pending`) and `User` (`pending_verification`) before OTP verification; migration to `pending_registrations` is tracked in [DEFECTS.md](../05-quality/DEFECTS.md).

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

### 2.3 Open Critical Security Blocker — Admin MFA (`S2-01`)

> **CRITICAL BLOCKER (`UC-M1-19` / `FR-097`):** `users.mfa_enabled` and `users.mfa_secret_encrypted` exist in `prisma/schema.prisma`, but Admin login currently issues tokens on password verification alone without TOTP MFA (`src/modules/auth/auth.service.ts`). Production deployment is blocked until `S2-01` / `S2-2` implements mandatory Admin TOTP MFA.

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

## 7. Open Security Defects

See [DEFECTS.md](../05-quality/DEFECTS.md) for full details:
- **`S2-01` (Critical)**: Admin MFA TOTP not yet enforced.
- **`S2-02` (Critical)**: `PhrService` patient-role creates still accept `dto.organizationId` instead of forcing `SYSTEM_ORGANIZATION_ID`.
- **`S2-05` (High)**: Practitioner credential upload endpoint missing.
- **`S2-06` (High)**: Organization registration writes `Organization`/`User` before OTP verification.
- **`S2-08` (High)**: Production startup warns instead of failing closed when `DATABASE_URL_APP` is missing or privileged.

