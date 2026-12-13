# Admin & Control Plane API Guide

> **Status:** Current · **Last updated:** 2026-12-10 · **Owner:** Abdul Rafay · **Source of truth for:** `/v1/admin/*` endpoints from `AdminController`

Controller: `src/modules/admin/admin.controller.ts` · Guards: `JwtAuthGuard`, `RolesGuard`, `MfaVerifiedGuard` (`mfaVerified = true` required on every admin endpoint) · OpenAPI contract: [../openapi.json](../openapi.json)

---

## Endpoints (`22` Operations)

### User & Sub-Admin Management

| Method | Path | Roles | Purpose |
|---|---|---|---|
| `GET` | `/v1/admin/users` | `super_admin`, `support_admin`, `verification_admin` | Paginated user listing with search and status filters |
| `GET` | `/v1/admin/users/:id` | `super_admin`, `support_admin`, `verification_admin` | Full user profile and status detail |
| `PATCH` | `/v1/admin/users/:id/status` | `super_admin`, `support_admin`, `verification_admin` | Update status (`active`, `suspended`, `blocked`) + audit + email alert |
| `POST` | `/v1/admin/users/:id/revoke-tokens` | `super_admin`, `support_admin` | Revoke all active refresh tokens and sessions for a user |
| `GET` | `/v1/admin/admins` | `super_admin` | List admin accounts with stored full names (`Name not set` for legacy rows) |
| `POST` | `/v1/admin/admins` | `super_admin` | Create sub-admin with required validated 2–100 character full name |
| `PATCH` | `/v1/admin/admins/:id` | `super_admin` | Update sub-admin name, roles or privileges; name changes are audited |
| `PATCH` | `/v1/admin/me/name` | `admin` | Update the signed-in administrator's own full name and audit the change |
| `DELETE` | `/v1/admin/admins/:id` | `super_admin` | Remove an admin account |
| `POST` | `/v1/admin/admins/:id/mfa/reset` | `super_admin` | Reset an admin's TOTP MFA enrollment, clear recovery codes, revoke active sessions, and audit `ADMIN_MFA_RESET` |

### Feature Flags & Audit Logs

| Method | Path | Roles | Purpose |
|---|---|---|---|
| `GET` | `/v1/admin/feature-flags` | `super_admin`, `api_control_admin` | List approved feature flags, effective state and safeguard metadata |
| `PATCH` | `/v1/admin/feature-flags/:key` | `super_admin`, `api_control_admin` | Change an approved flag and write its audit event in the same transaction |
| `GET` | `/v1/admin/audit-logs` | `super_admin`, `compliance_admin` | Query immutable `audit_log` entries with actor names; old unnamed admin actors display `Name not set` |

### Practitioner & Organization Verification

| Method | Path | Roles | Purpose |
|---|---|---|---|
| `GET` | `/v1/admin/practitioners` | `super_admin`, `verification_admin` | List practitioners (pending first) with status, search & pagination |
| `GET` | `/v1/admin/practitioners/:id` | `super_admin`, `verification_admin` | Practitioner profile + backend-proxied credential document metadata |
| `GET` | `/v1/admin/practitioners/:id/credentials/:credentialId` | `super_admin`, `verification_admin` | Stream/download verification credential via backend R2 proxy |
| `POST` | `/v1/admin/practitioners/:id/approve` | `super_admin`, `verification_admin` | Atomically approve practitioner (`user.status === 'active'` + >= 1 uploaded credential required), activate solo org, mark pending credentials approved, write audit log |
| `POST` | `/v1/admin/practitioners/:id/reject` | `super_admin`, `verification_admin` | Atomically reject practitioner with mandatory `reason` (`>= 3` chars), mark credentials rejected, revoke application sessions, write audit log |
| `POST` | `/v1/admin/practitioners/:id/revoke` | `super_admin`, `verification_admin` | Revoke an already-approved practitioner (`verificationStatus === 'approved'`), reject solo org, revoke all tokens & application sessions, write `PRACTITIONER_REVOKED` audit log (`replaces removed PATCH .../verification`) |
| `GET` | `/v1/admin/organizations` | `super_admin`, `verification_admin` | List healthcare organizations (optional `status` filter) |
| `GET` | `/v1/admin/organizations/:id` | `super_admin`, `verification_admin` | Full organization details with members and API clients |
| `PATCH` | `/v1/admin/organizations/:id/status` | `super_admin`, `verification_admin` | Approve (`verified`), `rejected`, or `suspended` organization + audit + email |

---

## Security & Control Plane Notes

- **`S2-01` Resolved**: Every `/v1/admin/*` and `/v1/identity/*` route enforces `MfaVerifiedGuard` (`403 MFA_REQUIRED` unless `mfaVerified = true` and DB session remains enrolled).
- **`S2-04` Resolved**: Ambiguous `PATCH /v1/admin/practitioners/:id/verification` has been removed; approvals use `POST .../approve`, pending rejections use `POST .../reject`, and post-approval revocations use `POST .../revoke`.


### Feature flag safeguards

`auth.login` and `consents.withdraw` stay available. A valid attempt to disable them returns `403 FORBIDDEN` and records a denied audit event. Unknown or unapproved keys return `404 NOT_FOUND` on updates and fail closed at runtime. The list and update responses include the recorded disablement actor and time when available. Admin shows protected controls as read-only.

## Revoke another administrator’s sessions

`POST /v1/admin/admins/:id/sessions/revoke` requires a super administrator with session-bound MFA. Send `{ "reason": "Support case reference" }` and read `{ revokedCount }`. The reason, actor, target and affected count are audited as `SESSION_REVOKED`. Use the self-service endpoints for your own sessions. The general user-token revocation route serves non-admin accounts.
