# Authentication and account lifecycle

> **Status:** Current standard · **Last updated:** 2026-12-12 · **Owner:** Abdul Rafay · **Source of truth for:** Mobile, web and admin authentication flows

This document specifies required behavior. The [open mismatch table](../05-quality/DEFECTS.md#21-auth-flow-mismatches) records implementation gaps. User-facing error strings belong in the U1 error catalogue. The normative inputs are [UC-01–UC-04](USE_CASES.md), [M1](M1-M10_TEAM_REVIEW.md#m1--authentication-and-role-management), [SRS](UNIFIED_SRS_v6.md) FR-001, FR-002 and FR-097, and [team decisions](../05-quality/DEFECTS.md#1-team-business-decisions--conflict-resolutions-authoritative). FR-003 concerns profile changes and FR-004–FR-010 concern PHR measurements. Apply CONF-05's split signup routes where UC-01 and UC-03 refer to the older combined route. See the [validation reference](../05-quality/VALIDATION_SPEC.md) for DTO details.

## Accounts and portal routing

| Account | Signup or provisioning | Sign-in and authorized destination |
|---|---|---|
| Patient | Mobile only | Mobile patient workspace. Web directs patient-only accounts to the mobile app. |
| Practitioner | Mobile or web `/signup`. Submit qualifications, specialty, applicable registration number and credential files. | Mobile practitioner workspace or web `/login` → `/doctor`. Pending or rejected applicants enter the application flow. `/org` shows “Not for this account” for a practitioner without eligible organization membership. |
| Organization admin or staff | Organization admin starts at web `/organization/register`. Other staff use individually provisioned accounts and active memberships. | Web `/login` → `/org` for active members of verified organizations. `/doctor` shows “Not for this account” without an approved practitioner role. |
| Platform admin | Super admin provisions the account. Public signup has no platform admin option. | Dedicated admin portal `/login`, password plus MFA. Public web and mobile direct platform admins to the admin portal. Admin portal denies non-admin accounts. |

Patient, practitioner and organization sign-in accept a registered email, phone or CNIC where available. The admin portal uses the provisioned email. Evaluate the requested role and portal server-side before issuing a full session. Determine eligibility after credential verification and show routes only for eligible roles. A portal mismatch leaves no full session on that portal. An approved dual-role user may switch roles through `POST /v1/auth/switch-role`. An independently usable patient role remains available during practitioner review, rejection or practitioner-only restriction.

## Registration and account states

Registration start validates input and stages independent phone and email OTP challenges, each with a 10-minute expiry, attempt limit, and resend cooldown. Registration checks phone, email, and national identity before sending OTP and returns field-specific duplicate codes without identifying another account; checks are limited by IP and HMACed identifier, and repeated duplicate attempts are audited without raw identifiers. Permanent account/profile/identifier records are created atomically only after both channels verify. Resend requires a channel and invalidates only that channel's prior code. Abandoned challenges expire and do not reserve identifiers. This is the approved CR-02-01/02 implementation contract.

### Patient

```mermaid
sequenceDiagram
    participant M as Mobile
    participant A as Auth API
    participant D as Identity and database
    M->>A: POST /v1/auth/register/patient
    A->>D: Stage normalized details and verification challenge
    A-->>M: Challenge reference; dispatch phone SMS and email OTP
    opt Resend after cooldown
        M->>A: POST /v1/auth/resend-otp { channel }
        A-->>M: Rotate that channel's code and return retry timing
    end
    loop Until both channels are verified
        M->>A: POST /v1/auth/verify-otp { channel, code }
        A-->>M: Remaining unverified channels; never return a code
    end
    A->>D: Atomically resolve MPI and create account after both verifications
    A-->>M: Account created; continue to sign-in
```

### Practitioner

```mermaid
sequenceDiagram
    participant C as Mobile or web BFF
    participant A as Auth and application API
    participant V as Verification admin
    alt New practitioner
        C->>A: POST /v1/auth/register/practitioner
        A-->>C: Stage challenge and dispatch phone and email OTPs
        C->>A: POST /v1/auth/verify-otp once per channel
        A-->>C: Pending application and limited application session
    else Verified patient adding practitioner role
        C->>A: POST /v1/auth/roles/practitioner with patient session
        A-->>C: Pending application, patient session remains active
    end
    C->>A: Upload credential files
    A-->>C: Pending review after required evidence is complete
    V->>A: Review real documents and approve or reject with reason
    alt Approved
        A->>A: Record reviewer and time, activate solo organization, audit
        A-->>C: Approved on status check, sign in or switch role
    else Rejected
        A-->>C: Rejected on status check with applicant-safe reason
        C->>A: Replace evidence and resubmit
        A-->>C: Pending review
    end
```

Use canonical admin approve and reject actions under `/v1/admin/practitioners/:id`. Require verified contact and submitted evidence before approval, and serialize state changes. Pending includes applications still gathering evidence. Show whether the application is ready for review. Approval records the reviewer and server timestamp and enables directory visibility if otherwise eligible. Never activate an affiliated organization as a side effect of individual approval.

### Organization

```mermaid
sequenceDiagram
    participant W as Web BFF
    participant A as Registration API
    participant V as Platform reviewer
    W->>A: POST /v1/organizations/register
    A-->>W: Stage application and dispatch phone and email OTPs
    W->>A: POST /v1/auth/verify-otp once per channel
    A->>A: Atomically create organization, verified user and membership
    A-->>W: Organization pending approval
    V->>A: Review and approve organization
    A-->>W: Verified organization can sign in through /org
```

Account verification, professional approval and organization membership are separate. An active account can have a pending practitioner profile or pending organization membership. Organization approval maps to stored status `verified`. Rejection or suspension removes organization access. Account suspension or lock denies use of all scopes while effective.

### Legacy contact verification and contact changes

Existing non-admin accounts may sign in when one contact channel is unverified. `GET /v1/auth/me` reports `unverifiedChannels` and role-specific `profile` / `profilesByRole` values (`complete`, `incomplete`, or `pending_review`) with stable `missingFields` codes. A signed-in user starts and confirms verification at `POST /v1/auth/me/verify/start` and `POST /v1/auth/me/verify/confirm` using the selected channel and OTP. For a changed email or phone, start accepts `newValue`; the new contact remains pending until confirmation, then the prior contact receives a security notice. Admin accounts use their separate provisioned/MFA flow.

The server guards profile-dependent actions, including appointment booking, slot creation, consent grant, and shared-patient workflows. An incomplete profile returns `403 PROFILE_INCOMPLETE` with `missingFields`; profile read/update, contact verification, logout, and public legal pages remain available for remediation. Practitioner review and organization approval remain distinct eligibility gates.

Patient profile requirements are full name, date of birth, sex, nationality, verified CNIC/passport and verified phone/email. Practitioner requirements are category, registration authority/number, qualification, specialization, fee, practice address, credential documents and verified phone/email; after these are present the profile remains `pending_review` until approval. Organization staff requirements are organization name/type, official email and phone; approval then determines review state.

## Sign-in

```mermaid
sequenceDiagram
    participant C as Mobile or portal BFF
    participant A as Auth API
    C->>A: POST /v1/auth/login with identifier, password and portal intent
    A->>A: Verify credentials and check live account, role and portal
    alt Patient mobile, approved practitioner mobile or doctor web, or active staff on org web
        A-->>C: Access and refresh session for eligible role
    else Pending or rejected practitioner requesting professional access
        A-->>C: 403 state and limited application session
    else Verified user with pending organization
        A-->>C: 403 ORGANIZATION_PENDING
    else Credentials, account state or portal rejected
        A-->>C: Applicable code and safe routing outcome
    else Eligible platform admin on admin portal
        A-->>C: MFA_REQUIRED and single-purpose challenge
        opt First sign-in or authorized reset
            C->>A: Begin TOTP enrollment using challenge
            A-->>C: otpauth URI and QR over protected enrollment flow
        end
        C->>A: Submit TOTP or eligible unused recovery code
        alt valid factor
            A-->>C: MFA-verified session and recovery codes once on enrollment
        else Invalid factor
            A-->>C: MFA_INVALID or RATE_LIMITED
        end
    end
```

### Practitioner application session

After registration OTP, issue a 10-minute application credential scoped to `practitioner_application`, with a distinct audience and server-revocable session ID. On practitioner login, pending and rejected states return `403 PRACTITIONER_NOT_APPROVED` and `403 PRACTITIONER_REJECTED` respectively, with an application credential and zero professional tokens. Deliver a credential as authenticated response data associated with that outcome, outside error messages, logs and telemetry. Browser BFFs consume the credential and expose only the state to JavaScript. Mobile keeps it in secure storage separate from full sessions.

The credential grants exactly four operations on the caller's own application: view status, upload or replace credential files, resubmit after rejection and logout. Resolve ownership from the verified subject. Each request checks current account and application state. Approved applicants may read the terminal status until the credential expires, then sign in for a full session. The credential has no refresh or role-switch capability and cannot call clinical, organization, ordinary profile or admin endpoints. Expired applicants reauthenticate. A verified dual-role applicant uses the normal patient session for the same application operations, alongside their authorized patient operations. Reject duplicates, concurrent conflicting review actions and resubmissions without required evidence.

### Platform admin MFA

Use each TOTP time step once per account across sign-in verification and recovery-code regeneration. Commit the step claim and replacement recovery-code hashes in the same transaction. A reused step returns `401 MFA_INVALID` while throttling allows attempts.

Use a TOTP authenticator app with six-digit codes, 30-second steps and at most one step of clock skew in either direction. Reject reuse of an accepted step. First-time enrollment requires a valid password challenge. Show the `otpauth` URI and its QR once within the secure setup flow and activate the encrypted seed only after verifying the first TOTP. Issue ten random one-time recovery codes at enrollment, show them once, store only hashes and consume one atomically on recovery. A privileged, audited recovery process verifies identity and revokes existing sessions before re-enrollment.

The `mfaToken` expires after five minutes, binds the account, challenge, portal and allowed action, and is consumed on success. Keep it in separate transient HttpOnly BFF state. Require a fresh password challenge after expiry or five failed submissions. Rate-limit enrollment and factor submission server-side by account and IP, including new challenges. Proposed starting policy is five factor attempts per account and per IP per five minutes, in addition to the existing password throttle. An MFA challenge never grants admin route access. Every admin and admin-scoped Identity endpoint must require a live admin role and session-bound `mfaVerified` state. Preserve that state on refresh only if the MFA enrollment and session remain valid. Audit challenge issuance, enrollment start and completion, factor success and failure, throttle, recovery-code use, MFA reset and session revocation. Record actor where known, outcome, time and request ID. Keep factor values, QR contents, seeds, recovery codes and tokens out of audit and request logs.

## Shared field rules

| Field | Standard |
|---|---|
| Email | Trim, lowercase for identity lookup, validate with backend email validation. Required for patient and practitioner registration, platform admins, and official and administrator email on organization signup. Organization emails max 255 characters. |
| Phone | Pakistani mobile accepts `03XXXXXXXXX` or `+923XXXXXXXXX`, with equivalent `923XXXXXXXXX` input normalized to the same `+92` form. Strip formatting separators and require exactly ten national digits starting with 3. Apply nationality-aware E.164 validation to supported international numbers. Organization facility contact may use a valid landline. |
| CNIC | Remove display dashes and store a 13-digit normalized identity for encrypted storage and HMAC lookup per CONF-01. Display `XXXXX-XXXXXXX-X` during collection and mask the middle seven digits after save. Use nationality-specific rules for other identifiers. Never return a raw saved CNIC to the client. |
| Names | Trim human-readable Unicode text. Patient/practitioner requires full name (minimum two characters) or given name (minimum one), with optional family name. Organization legal name 2–255 characters and administrator name 2–100. |
| Date of birth | Calendar date `YYYY-MM-DD`, strictly in the past and within 125 years. Collect for patient signup under UC-01. Apply the same date validation on practitioner signup when supplied. |
| Password | Preserve exactly as entered. Backend `IsStrongPassword` requires at least eight characters, an ASCII uppercase letter, an ASCII lowercase letter, a digit and at least one symbol from the validator set `@$!%*?&#^()_+-=[]{}|;:,.<>`. Apply to new passwords, including reset. Sign-in follows the login DTO's minimum length of eight. |
| OTP | Six decimal digits as a string. Backend enforces 10-minute expiry, 5 failed attempts, 3 resend requests per 60 seconds, and a 60-second per-challenge resend cooldown returning `429 RATE_LIMITED` with `retryAfterSeconds` / `Retry-After`. |
| Registration OTP channel | `verify-otp` and `resend-otp` require `channel: phone|email`. Registration responses return only `unverifiedChannels`; OTP values are never in API responses. |
| Credential file | Use the backend validator defaults of PDF (`application/pdf`), JPEG (`image/jpeg`) and PNG (`image/png`) with maximum 5 MiB (5,242,880 bytes) per file. Verify file signatures, reject SVG and empty or truncated files, and expose files only to the owner and authorized reviewers. |

## Auth error and state contract

Use the backend response envelope and request ID. Handle by `errorCode` and HTTP status. Release localized user messages through U1.

| Code | HTTP | Meaning and current backend support |
|---|---:|---|
| `PENDING_VERIFICATION` | 403 | Contact verification incomplete for a known legacy pending account. Staged signup yields no normal account before OTP. |
| `PRACTITIONER_NOT_APPROVED` | 403 | Pending practitioner. Returns `practitionerStatus` and limited 10-minute `applicationToken` (no full session tokens). |
| `PRACTITIONER_REJECTED` | 403 | Practitioner rejection, returning `rejectionReason` and limited 10-minute `applicationToken`. |
| `ORGANIZATION_PENDING` | 403 | Organization awaits admin approval. |
| `ACCOUNT_SUSPENDED` | 403 | Suspended or blocked account (after password verification). |
| `ACCOUNT_LOCKED` | 403 | Temporary or administrative lock (after password verification). |
| `MFA_REQUIRED` | 403 | Password accepted requiring MFA, or admin route called without `mfaVerified=true`. |
| `MFA_INVALID` | 401 | Challenge or factor invalid, expired, or reused in the same 30s time step. |
| `INVALID_CREDENTIALS` | 401 | Generic outcome for unknown identifier or incorrect password. |
| `OTP_INVALID` | 400 | Wrong, unknown or already consumed code or invalid challenge binding. |
| `OTP_EXPIRED` | 400 | Challenge expired; restart or resend if eligible. |
| `RATE_LIMITED` | 429 | Throttle, 60s resend cooldown, or MFA factor attempt limit reached (`Retry-After` + `retryAfterSeconds`). |
| `WRONG_PORTAL` | 403 | Valid credentials for an active account with no eligible role for the requested portal. Optional top-level `destination` is `mobile` when the only effective role is patient or `admin` for a platform administrator. Other mismatches omit the field. |
| `CONFLICT` | 409 | Generic concurrent conflict; field-specific duplicates use `PHONE_ALREADY_REGISTERED`, `EMAIL_ALREADY_REGISTERED`, or `NATIONAL_ID_ALREADY_REGISTERED`. |
| `PROFILE_INCOMPLETE` | 403 | Profile-gated action denied; response includes `missingFields`. |
| `PHONE_ALREADY_REGISTERED`, `EMAIL_ALREADY_REGISTERED`, `NATIONAL_ID_ALREADY_REGISTERED` | 409 | Field-specific registration/contact duplicate; no value or details about the other account. |
| `REGISTRATION_CONFLICT`, `ACCOUNT_EXISTS` | 409 | Existing signup conflict variants maintained for client compatibility. |
| `DUPLICATE_REGISTRATION_NUMBER` | 409 | Existing practitioner license duplicate. |
| `BAD_REQUEST`, `UNAUTHORIZED`, `FORBIDDEN`, `INVALID_STATUS_TRANSITION` | 400, 401, 403, 400 | Generic validation, unusable session, denied operation, and workflow state-transition guard codes. |
| `TOO_MANY_REQUESTS` | 429 | Default throttler mapping outside auth routes (`RATE_LIMITED` used on `/v1/auth/*` and `/v1/organizations/register`). |
| `REJECTION_REASON_REQUIRED`, `USER_NOT_VERIFIED` | 400 | Practitioner review validation codes. |
| `DECISION_ALREADY_RECORDED` | 409 | Conflict when another review decision already won. |
| `NOT_FOUND`, `INTERNAL_SERVER_ERROR`, `DATABASE_ERROR` | 404, 500, 400 | Missing-resource, internal failure, and generic Prisma request-error mappings. |

## Sessions, refresh and logout

Administrator provisioning requires a 2–100 character full name. `PATCH /v1/admin/me/name` updates the signed-in administrator's own name; `PATCH /v1/admin/admins/:id` permits a super admin to update another administrator. Admin lists, details, and audit responses expose the actor name, using `Name not set` for legacy rows; historical audit events are not rewritten.

| Client | Session handling |
|---|---|
| Mobile | Store access and refresh credentials in `flutter_secure_storage`. Attach bearer access token only to authorized API calls. Wipe secure tokens, user and role state, application state, device association where applicable, and cached account data on logout or failed session recovery. |
| Web and admin | BFF handles tokens with separate host-only HttpOnly, Secure, SameSite cookies. Scope cookies and authorized routes to the named portal. Keep MFA and application credentials separate. Clear cookies, session data, client profile state and cached account data on logout or failed recovery. Protect mutations against cross-site requests. |

Default backend access expiry is 15 minutes and refresh lifetime is seven days per rotation. Live account, membership, role, family revocation and MFA checks apply to protected requests and refresh. Coalesce concurrent refreshes for the same session. Retry the original request once after success. A failed refresh or failed authenticated retry ends local authentication. Honor terminal account or portal restrictions without repeated refreshes.

```mermaid
sequenceDiagram
    participant C as Mobile or BFF
    participant A as Auth API
    C->>A: Protected request
    A-->>C: Access token expired
    C->>A: POST /v1/auth/refresh once per session recovery
    alt Eligible session and unused refresh token
        A->>A: Check live authorization and atomically rotate refresh credential
        A-->>C: New access and refresh tokens
        C->>A: Retry original request once
    else Refresh fails
        A-->>C: Deny, revoke family on detected refresh reuse
        C->>C: End session and clear stored state
    end
```

```mermaid
sequenceDiagram
    participant C as Mobile or portal BFF
    participant A as Auth API
    C->>A: POST /v1/auth/logout with current revocation credential
    A->>A: Revoke session family or limited session and audit
    A-->>C: Idempotent response
    C->>C: Clear all credentials, cookies, account state and caches
```

Logout must support revocation when access has expired. Clear the local session even if the revocation request cannot reach the server. Keep revocation results observable without retaining credentials in logs.

## Forgot and reset password

Mobile serves patients and practitioners. Web serves practitioners and organization staff. A platform admin uses a dedicated recovery process, with MFA enrollment and access still enforced after credential reset. Eligibility and recovery-channel ownership are evaluated server-side. Return indistinguishable initiation responses for eligible, unknown and ineligible identifiers.

```mermaid
sequenceDiagram
    participant C as Mobile or web BFF
    participant A as Auth API
    C->>A: POST /v1/auth/forgot-password with registered identifier
    A->>A: If eligible, replace prior reset challenge and send code
    A-->>C: Generic recovery acknowledgement
    C->>A: POST /v1/auth/reset-password with identifier, code and new password
    A->>A: Atomically consume reset code, set password, revoke sessions and audit
    A-->>C: Reset complete
    C->>C: Clear recovery state and return to sign-in
```

## Policy details to confirm

The backend code supplies the current password and file constraints and OTP lifetime, attempts and route throttle. The 60-second per-challenge cooldown, 10-minute application token, five-minute MFA challenge and factor rate window are standard design values proposed here for S2-2. M1's unresolved nationality, imported identity, affiliation, staff invitation, recovery and multi-device policy decisions remain subject to the existing team sign-off process.

### Server-enforced session timing (CR-02-04)

Administrator sessions expire after 15 minutes of inactivity or eight hours from the original sign-in, whichever comes first. Doctor and organization portal sessions expire after 30 idle minutes. These defaults come from `ADMIN_IDLE_TIMEOUT_MINUTES`, `ADMIN_SESSION_MAX_HOURS` and `PORTAL_IDLE_TIMEOUT_MINUTES`. Patient mobile sessions continue to use the existing access and rotating refresh lifetimes.

Foreground authenticated requests advance only their own session’s activity. The BFF marks unattended requests with `X-Background-Request: 1`. Refresh and `GET /v1/auth/session` check expiry without advancing activity. Refresh preserves the family ID, original sign-in time and last activity. The portal can poll the status endpoint and show its warning using `remainingSeconds`. It can clear its session state immediately on `401 SESSION_IDLE_TIMEOUT` or `401 SESSION_EXPIRED`.

List or revoke sessions with the [session API](../03-api/guides/AUTH.md#session-controls-and-public-features). Administrator session actions require verified MFA. Successful MFA enrollment or challenge sign-in dispatches an email to the administrator’s recorded address. The password challenge and refresh flows do not send sign-in mail. Idle expiry records `ADMIN_SESSION_IDLE_EXPIRED` for administrators. Session revocation records `SESSION_REVOKED`.

### Sensitive request limits

OTP verification, password recovery and other public auth entry points use per-route request limits. Actual OTP SMS delivery also has a shared ten-attempt quota per normalized phone number per calendar day in Asia/Karachi. The quota includes both registration and recovery sends. Existing OTP challenge expiry and lockout rules continue to apply.

### Practitioner reference transition

Practitioner profile completeness uses the active category and its active, compatible qualifications and specializations when a profile has a reference category. Unmapped legacy profiles continue to use their existing category, qualification and specialty fields during the transition. Profiles with a mapping cannot fall back to legacy fields when the mapping is inactive or incompatible. Existing profile statuses and missing-field codes apply.
