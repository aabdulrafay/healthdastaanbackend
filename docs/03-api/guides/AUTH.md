# Auth API Guide

> **Status:** Current · **Last updated:** 2026-12-10 · **Owner:** Abdul Rafay · **Source of truth for:** Authentication and own-identity endpoints from their controllers and `openapi.json`

Controller: `src/modules/auth/auth.controller.ts` · Guard: `FeatureFlagsGuard` (class-level) + `JwtAuthGuard` / `RolesGuard` / `MfaVerifiedGuard` where noted · OpenAPI contract: [../openapi.json](../openapi.json)

---

## Endpoints (`19` Operations)

| Method | Path | Auth / Roles | Feature Flag / Throttle | Purpose |
|---|---|---|---|---|
| `POST` | `/v1/auth/register/patient` | Public | `auth.register.patient` | Requires phone and email; stages independent hashed OTPs and returns unverified channels |
| `POST` | `/v1/auth/register/practitioner` | Public | `auth.register.practitioner` | Requires phone and email; stages independent hashed OTPs and returns unverified channels |
| `POST` | `/v1/auth/roles/practitioner` | `JWT` (`@Roles('patient')`) | — | Submits a practitioner profile application for an already-verified patient |
| `POST` | `/v1/auth/login` | Public | `auth.login`, `5` / `60s` (`1000` in `test`) | Authenticates via email, phone, or CNIC + password + optional `portal`; returns admin `mfaRequired` challenge or limited `applicationToken` on pending/rejected practitioner |
| `POST` | `/v1/auth/mfa/setup` | Public (`mfaToken` of purpose `enroll`) | `10` / `5m` (`1000` in `test`) | Generates encrypted pending TOTP secret and returns `otpauthUri` for admin MFA enrollment |
| `POST` | `/v1/auth/mfa/setup/verify` | Public (`mfaToken` of purpose `enroll`) | `10` / `5m` (`1000` in `test`) | Verifies first TOTP code, activates MFA, returns 10 recovery codes once and `mfaVerified=true` session tokens |
| `POST` | `/v1/auth/mfa/challenge` | Public (`mfaToken` of purpose `challenge`) | `10` / `5m` (`1000` in `test`) | Verifies TOTP code (rejecting step reuse) or single-use recovery code; returns `mfaVerified=true` tokens |
| `POST` | `/v1/auth/mfa/recovery-codes/regenerate` | `JWT` (`@Roles('admin')`, `MfaVerifiedGuard`) | — | Regenerates 10 single-use recovery codes after fresh TOTP verification |
| `POST` | `/v1/auth/verify-otp` | Public | — | Verifies a six-digit OTP for required `channel: phone|email`; registration creates permanent records only after both channels succeed |
| `POST` | `/v1/auth/resend-otp` | Public | `3` / `60s` + 60s per-channel cooldown (`RATE_LIMITED`) | Issues fresh OTP for required channel and invalidates that channel's prior code |
| `POST` | `/v1/auth/forgot-password` | Public | `auth.forgot_password` | Dispatches password reset OTP to verified channel only (enumeration-safe generic response) |
| `POST` | `/v1/auth/reset-password` | Public | — | Resets password with verified OTP and atomically consumes challenge & revokes active refresh sessions |
| `POST` | `/v1/auth/refresh` | Public (refresh token body) | — | Rotates single-use refresh token preserving `fid` and `mfaVerified`; replay revokes entire `familyId` lineage |
| `POST` | `/v1/auth/switch-role` | `JWT` | — | Switches `activeRole` for dual-role users after checking live DB approval |
| `POST` | `/v1/auth/logout` | Public / Bearer (`AllowApplicationSession`) | — | Revokes refresh token family, access token session family (`fid`), or `applicationToken` session |
| `POST` | `/v1/auth/client-credentials` | Public (`clientId` + `clientSecret`) | — | Issues M2M `client_credentials` access JWT for verified organizations |
| `GET` | `/v1/auth/me` | `JWT` | — | Returns current authenticated user profile, roles, and verified memberships (denies `applicationToken`) |
| `POST` | `/v1/auth/me/verify/start` | `JWT` | — | Starts OTP verification for a missing contact or a proposed changed phone/email |
| `POST` | `/v1/auth/me/verify/confirm` | `JWT` | — | Confirms OTP; applies a changed contact only after verification and notifies the old value |

---

## Key Behaviour & Security Rules

- **Dual-Channel OTP Registration (CR-02)**: Patient, practitioner, and organization signups require independent phone and email verification. No permanent records are created until both challenges succeed in the same finalization transaction. Each code has a 10-minute expiry, attempt limit, and channel-specific resend cooldown; the code is stored only as a hash and never returned. This is an approved CR-02 requirement.
- **Privacy-Safe Duplicate Checks (CR-02)**: Before sending either OTP, registration checks phone, email, and national identity. Duplicate responses use `PHONE_ALREADY_REGISTERED`, `EMAIL_ALREADY_REGISTERED`, or `NATIONAL_ID_ALREADY_REGISTERED` with a field and no other-account data. IP and HMACed identifier checks are rate-limited and repeated duplicate attempts are audited without raw identifiers. Login, forgot-password, and resend remain enumeration-safe.
- **Profile status and action gate (CR-02)**: `/v1/auth/me` returns per-role profile status, `missingFields`, and `unverifiedChannels`. Backend `RequireCompleteProfile` gates booking, slot creation, consent grant, and shared-patient workflows; incomplete profiles receive `403 PROFILE_INCOMPLETE`. Profile read/update and contact verification remain available for remediation.
- **Own identity privacy (CR-02-11)**: `/v1/auth/me` includes only a masked identity number when available. `POST /v1/me/identity/reveal` returns the authenticated user's own verified identity only after current-password confirmation; it is limited to 3 requests per 15 minutes, audited, and returns `Cache-Control: no-store` and `Pragma: no-cache`. Client screens must localize confirmation and errors without logging the returned value.
- **Practitioner Application Session Gate**: Pending/rejected practitioners receive `403 PRACTITIONER_NOT_APPROVED` or `403 PRACTITIONER_REJECTED` with a 10-minute `applicationToken` (`scope: practitioner_application`) and zero full tokens. That limited token is accepted only on `GET /v1/practitioners/me/application`, `POST /v1/practitioners/me/credentials`, `DELETE /v1/practitioners/me/credentials/:id`, `POST /v1/practitioners/me/application/resubmit`, and `POST /v1/auth/logout`.
- **Mandatory Admin TOTP MFA**: Admin password login yields `{ mfaRequired: true, mfaToken, enrolled }` with zero session tokens; only `setup/verify` or `mfa/challenge` mints tokens with `mfaVerified: true`.
- **Web/Admin BFF Integration**: Browsers never store returned tokens in JS/storage; Next.js BFF routes hold tokens in `HttpOnly`, `Secure`, `SameSite` cookies.

## Login, verification and recovery integration

- Send `identifier` and `password` to login. The identifier can be email, phone or CNIC. The DTO accepts optional `deviceToken` and `platform` (`android`, `ios`, `web`). Check the active role and current account state through `GET /v1/auth/me` when restoring a session.
- Keep the registration challenge until both channels verify. Send `code` as a six-digit string, preserving leading zeroes, `channel: phone|email`, and `purpose: verify_account`. Use the `challengeId` returned by signup. Verification responses state only the channels still unverified; they never contain an OTP. Resend must specify the channel and only invalidates that channel's previous code. Existing users use `userId` or the authenticated `/me/verify/*` routes.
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

## Session controls and public features

| Method | Path | Access | Contract |
|---|---|---|---|
| `GET` | `/v1/auth/session` | Human JWT and MFA for admins | Returns `remainingSeconds`, `idleRemainingSeconds` and `maxAgeRemainingSeconds`. Polling leaves activity unchanged. |
| `GET` | `/v1/auth/sessions` | Human JWT and MFA for admins | Lists own active sessions by stable ID, with browser/device label, creation, latest activity and current flag. |
| `DELETE` | `/v1/auth/sessions/:id` | Own session and MFA for admins | Revokes the selected session. Unknown or another user's session returns `404`. |
| `POST` | `/v1/auth/sessions/sign-out-others` | Human JWT and MFA for admins | Revokes all other own sessions and returns `{ revokedCount }`. |
| `POST` | `/v1/admin/admins/:id/sessions/revoke` | MFA-verified `super_admin` | Revokes another administrator's sessions. Requires a trimmed reason of 1–500 characters and records it in the audit. |
| `GET` | `/v1/features` | Public | Returns an array of `{ key, enabled, message }`. Cache for 60 seconds. |

Send `X-Background-Request: 1` on BFF polling and other unattended requests. Refresh checks expiry without advancing foreground activity. The session status route uses `Cache-Control: no-store`. Treat `SESSION_IDLE_TIMEOUT` and `SESSION_EXPIRED` as terminal authentication states and clear local/BFF session state. For ordinary access-token expiry, refresh once and retry the original foreground request.

The API-client exchange returns `403 API_CLIENT_DISABLED` after valid credentials identify a revoked client or an unverified organization. Requests using an existing API client token are checked against live status. An individual feature denial returns `503 FEATURE_DISABLED` with a top-level `feature`. A disabled route group returns `503 SERVICE_TEMPORARILY_DISABLED`.
