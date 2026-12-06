# Auth API Guide

> **Status:** Current · **Last updated:** 2026-12-06 · **Owner:** Abdul Rafay · **Source of truth for:** `/v1/auth/*` endpoints from `AuthController` and `openapi.json`

Controller: `src/modules/auth/auth.controller.ts` · Guard: `FeatureFlagsGuard` (class-level) + `JwtAuthGuard` / `RolesGuard` / `MfaVerifiedGuard` where noted · OpenAPI contract: [../openapi.json](../openapi.json)

---

## Endpoints (`17` Operations)

| Method | Path | Auth / Roles | Feature Flag / Throttle | Purpose |
|---|---|---|---|---|
| `POST` | `/v1/auth/register/patient` | Public | `auth.register.patient` | Stages encrypted patient signup in `pending_registrations` and sends 6-digit OTP |
| `POST` | `/v1/auth/register/practitioner` | Public | `auth.register.practitioner` | Stages encrypted practitioner signup in `pending_registrations` and sends 6-digit OTP |
| `POST` | `/v1/auth/roles/practitioner` | `JWT` (`@Roles('patient')`) | — | Submits a practitioner profile application for an already-verified patient |
| `POST` | `/v1/auth/login` | Public | `auth.login`, `5` / `60s` (`1000` in `test`) | Authenticates via email, phone, or CNIC + password + optional `portal`; returns admin `mfaRequired` challenge or limited `applicationToken` on pending/rejected practitioner |
| `POST` | `/v1/auth/mfa/setup` | Public (`mfaToken` of purpose `enroll`) | `10` / `5m` (`1000` in `test`) | Generates encrypted pending TOTP secret and returns `otpauthUri` for admin MFA enrollment |
| `POST` | `/v1/auth/mfa/setup/verify` | Public (`mfaToken` of purpose `enroll`) | `10` / `5m` (`1000` in `test`) | Verifies first TOTP code, activates MFA, returns 10 recovery codes once and `mfaVerified=true` session tokens |
| `POST` | `/v1/auth/mfa/challenge` | Public (`mfaToken` of purpose `challenge`) | `10` / `5m` (`1000` in `test`) | Verifies TOTP code (rejecting step reuse) or single-use recovery code; returns `mfaVerified=true` tokens |
| `POST` | `/v1/auth/mfa/recovery-codes/regenerate` | `JWT` (`@Roles('admin')`, `MfaVerifiedGuard`) | — | Regenerates 10 single-use recovery codes after fresh TOTP verification |
| `POST` | `/v1/auth/verify-otp` | Public | — | Verifies 6-digit OTP (`challengeId`, `identifier`, or legacy `userId`); atomically creates permanent account and issues `applicationToken` for new practitioners |
| `POST` | `/v1/auth/resend-otp` | Public | `3` / `60s` + 60s challenge cooldown (`RATE_LIMITED`) | Issues fresh OTP (`purpose`: `verify_account` \| `reset_password`), invalidates prior OTP |
| `POST` | `/v1/auth/forgot-password` | Public | `auth.forgot_password` | Dispatches password reset OTP to verified channel only (enumeration-safe generic response) |
| `POST` | `/v1/auth/reset-password` | Public | — | Resets password with verified OTP and atomically consumes challenge & revokes active refresh sessions |
| `POST` | `/v1/auth/refresh` | Public (refresh token body) | — | Rotates single-use refresh token preserving `fid` and `mfaVerified`; replay revokes entire `familyId` lineage |
| `POST` | `/v1/auth/switch-role` | `JWT` | — | Switches `activeRole` for dual-role users after checking live DB approval |
| `POST` | `/v1/auth/logout` | Public / Bearer (`AllowApplicationSession`) | — | Revokes refresh token family, access token session family (`fid`), or `applicationToken` session |
| `POST` | `/v1/auth/client-credentials` | Public (`clientId` + `clientSecret`) | — | Issues M2M `client_credentials` access JWT for verified organizations |
| `GET` | `/v1/auth/me` | `JWT` | — | Returns current authenticated user profile, roles, and verified memberships (denies `applicationToken`) |

---

## Key Behaviour & Security Rules

- **OTP-First Registration**: Patient, practitioner, and organization signups do **not** create `users`, `patients`, `practitioners`, or `organizations` rows until `/v1/auth/verify-otp` succeeds (serialized via `pg_advisory_xact_lock`). Parallel CNIC claims deterministically resolve one winner (`200`) and reject the loser with `409 CONFLICT`.
- **Practitioner Application Session Gate**: Pending/rejected practitioners receive `403 PRACTITIONER_NOT_APPROVED` or `403 PRACTITIONER_REJECTED` with a 10-minute `applicationToken` (`scope: practitioner_application`) and zero full tokens. That limited token is accepted only on `GET /v1/practitioners/me/application`, `POST /v1/practitioners/me/credentials`, `DELETE /v1/practitioners/me/credentials/:id`, `POST /v1/practitioners/me/application/resubmit`, and `POST /v1/auth/logout`.
- **Mandatory Admin TOTP MFA**: Admin password login yields `{ mfaRequired: true, mfaToken, enrolled }` with zero session tokens; only `setup/verify` or `mfa/challenge` mints tokens with `mfaVerified: true`.
- **Web/Admin BFF Integration**: Browsers never store returned tokens in JS/storage; Next.js BFF routes hold tokens in `HttpOnly`, `Secure`, `SameSite` cookies.

## Login, verification and recovery integration

- Send `identifier` and `password` to login. The identifier can be email, phone or CNIC. The DTO accepts optional `deviceToken` and `platform` (`android`, `ios`, `web`). Check the active role and current account state through `GET /v1/auth/me` when restoring a session.
- Keep the registration challenge until verification succeeds. Send `code` as a six-digit string, preserving leading zeroes, and `purpose: verify_account`. Use the `challengeId` returned by signup or the registered identifier. The legacy `userId` is for an existing user verification flow. The backend enforces expiry and an attempt cap. When resending, use the latest code.
- For recovery, submit the identifier to `forgot-password` and show the same confirmation regardless of account existence. Submit the identifier, six-digit `code` and strong `newPassword` to `reset-password`. Treat reset success as a fresh sign-in because prior refresh sessions are revoked.
- When a refresh succeeds, replace both credentials from the same response. Coalesce refreshes so concurrent unauthorized requests do not reuse a rotated token. Web and Admin use their BFF session paths. Mobile stores the pair in secure storage and clears the local session when refresh fails.

### Admin MFA replay and throttling

TOTP sign-in verification and recovery-code regeneration share a single-use step per account. Regeneration commits the step and the new code hashes together. A request that loses the step claim receives `401 MFA_INVALID`. Wait for the authenticator to advance before submitting another TOTP after a successful use.

MFA enrollment setup, enrollment verification, challenge, and recovery-code regeneration can return `429 RATE_LIMITED`. MFA attempt limits include top-level `retryAfterSeconds` and the matching `Retry-After` header. A route throttle can return the header without the body field. Honor the server's delay before retrying.

### Wrong-portal responses

Handle `403 WRONG_PORTAL` using the optional top-level `destination` field. Use `mobile` to show the patient mobile-app page and `admin` to link to the dedicated admin sign-in, where MFA still applies. Render the localized wrong-portal state when the field is absent. Resolve destinations through client-owned routes. The backend supplies the hint only after verifying the password and confirming the account is active. It issues no session or MFA challenge on this response.

### Practitioner application responses

| Request and outcome | Top-level JSON fields |
|---|---|
| Login, pending application (`403`) | `statusCode: 403`, `errorCode: PRACTITIONER_NOT_APPROVED`, `message`, `requestId`, `applicationToken`, `practitionerStatus: pending` |
| Login, rejected application (`403`) | `statusCode: 403`, `errorCode: PRACTITIONER_REJECTED`, `message`, `requestId`, `applicationToken`, `practitionerStatus: rejected`, and `rejectionReason` when available |
| OTP verification with application access (`200`) | `message`, `userId`, `roles` when available, `applicationToken`, and `practitionerStatus` (`pending` for a new application, current status for legacy verification) |

Branch on login's HTTP status and `errorCode`. Ordinary `403` denials use the standard error envelope. Ordinary OTP success returns `message`, `userId`, and, where applicable, `roles` and `organizationId`. Both application outcomes issue only the scoped application credential. Keep it separate from access and refresh tokens and out of logs and telemetry. The browser BFF exposes only application state to JavaScript, and mobile keeps the credential in secure storage.

See the [validation specification](../../05-quality/VALIDATION_SPEC.md) for field constraints and the [priority use cases](../../01-requirements/USE_CASES.md) for required rejections.
