# Auth API Guide

> **Status:** Current · **Last updated:** 2026-12-05 · **Owner:** Abdul Rafay · **Source of truth for:** `/v1/auth/*` endpoints from `AuthController` and `openapi.json`

Controller: `src/modules/auth/auth.controller.ts` · Guard: `FeatureFlagsGuard` (class-level) + `JwtAuthGuard` / `RolesGuard` where noted · OpenAPI contract: [../openapi.json](../openapi.json)

---

## Endpoints (`13` Operations)

| Method | Path | Auth / Roles | Feature Flag / Throttle | Purpose |
|---|---|---|---|---|
| `POST` | `/v1/auth/register/patient` | Public | `auth.register.patient` | Stages encrypted patient signup in `pending_registrations` and sends 6-digit OTP |
| `POST` | `/v1/auth/register/practitioner` | Public | `auth.register.practitioner` | Stages encrypted practitioner signup in `pending_registrations` and sends 6-digit OTP |
| `POST` | `/v1/auth/roles/practitioner` | `JWT` (`@Roles('patient')`) | — | Submits a practitioner profile application for an already-verified patient |
| `POST` | `/v1/auth/login` | Public | `auth.login`, `5` / `60s` (`1000` in `test`) | Authenticates via email, phone, or CNIC + password with anti-enumeration timing equalization |
| `POST` | `/v1/auth/verify-otp` | Public | — | Verifies 6-digit OTP (`challengeId`, `identifier`, or legacy `userId`); atomically creates permanent account |
| `POST` | `/v1/auth/resend-otp` | Public | `3` / `60s` | Issues fresh OTP (`purpose`: `verify_account` \| `reset_password`), invalidates prior OTP |
| `POST` | `/v1/auth/forgot-password` | Public | `auth.forgot_password` | Dispatches password reset OTP (enumeration-safe generic response) |
| `POST` | `/v1/auth/reset-password` | Public | — | Resets password with verified OTP and revokes active refresh sessions |
| `POST` | `/v1/auth/refresh` | Public (refresh token body) | — | Rotates single-use refresh token; replay revokes entire `familyId` lineage |
| `POST` | `/v1/auth/switch-role` | `JWT` | — | Switches `activeRole` for dual-role users after checking live DB approval |
| `POST` | `/v1/auth/logout` | `JWT` | — | Revokes current session token family |
| `POST` | `/v1/auth/client-credentials` | Public (`clientId` + `clientSecret`) | — | Issues M2M `client_credentials` access JWT for verified organizations |
| `GET` | `/v1/auth/me` | `JWT` | — | Returns current authenticated user profile, roles, and verified memberships |

---

## Key Behaviour & Security Rules

- **OTP-First Registration**: Patient and practitioner signups do **not** create `users`, `patients`, or `practitioners` rows until `/v1/auth/verify-otp` succeeds (serialized via `pg_advisory_xact_lock`).
- **Pending Practitioner Gate**: Solo unapproved or rejected practitioners receive `403 PRACTITIONER_NOT_APPROVED` on login (no tokens issued). Dual-role accounts remain scoped to `patient` until approved (`switch-role` returns `403` before approval).
- **Web/Admin BFF Integration**: Browsers never store returned tokens in JS/storage; Next.js BFF routes hold tokens in `HttpOnly`, `Secure`, `SameSite` cookies.
- **Open Defects**:
  - `S2-01`: Admin login currently lacks TOTP MFA (`Planned (not implemented)`, scheduled `S2-2`).
  - `S2-05`: Practitioner credential file upload endpoint and limited application session are **Planned (not implemented)**.

## Login, verification and recovery integration

- Send `identifier` and `password` to login. The identifier can be email, phone or CNIC. The DTO accepts optional `deviceToken` and `platform` (`android`, `ios`, `web`). Check the active role and current account state through `GET /v1/auth/me` when restoring a session.
- Keep the registration challenge until verification succeeds. Send `code` as a six-digit string, preserving leading zeroes, and `purpose: verify_account`. Use the `challengeId` returned by signup or the registered identifier. The legacy `userId` is for an existing user verification flow. The backend enforces expiry and an attempt cap. When resending, use the latest code.
- For recovery, submit the identifier to `forgot-password` and show the same confirmation regardless of account existence. Submit the identifier, six-digit `code` and strong `newPassword` to `reset-password`. Treat reset success as a fresh sign-in because prior refresh sessions are revoked.
- When a refresh succeeds, replace both credentials from the same response. Coalesce refreshes so concurrent unauthorized requests do not reuse a rotated token. Web and Admin use their BFF session paths. Mobile stores the pair in secure storage and clears the local session when refresh fails.

See the [validation specification](../../05-quality/VALIDATION_SPEC.md) for field constraints and the [priority use cases](../../01-requirements/USE_CASES.md) for required rejections.
