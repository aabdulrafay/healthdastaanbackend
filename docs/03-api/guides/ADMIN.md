# Admin & Control Plane API Guide

> **Status:** Current · **Last updated:** 2026-12-05 · **Owner:** Abdul Rafay · **Source of truth for:** `/v1/admin/*` endpoints from `AdminController`

Controller: `src/modules/admin/admin.controller.ts` · Guards: `JwtAuthGuard`, `RolesGuard` · OpenAPI contract: [../openapi.json](../openapi.json)

---

## Endpoints (`20` Operations)

### User & Sub-Admin Management

| Method | Path | Roles | Purpose |
|---|---|---|---|
| `GET` | `/v1/admin/users` | `super_admin`, `support_admin`, `verification_admin` | Paginated user listing with search and status filters |
| `GET` | `/v1/admin/users/:id` | `super_admin`, `support_admin`, `verification_admin` | Full user profile and status detail |
| `PATCH` | `/v1/admin/users/:id/status` | `super_admin`, `support_admin`, `verification_admin` | Update status (`active`, `suspended`, `blocked`) + audit + email alert |
| `POST` | `/v1/admin/users/:id/revoke-tokens` | `super_admin`, `support_admin` | Revoke all active refresh tokens and sessions for a user |
| `GET` | `/v1/admin/admins` | `super_admin` | List all admin accounts |
| `POST` | `/v1/admin/admins` | `super_admin` | Create sub-admin user (`AdminRole[]`, department) |
| `PATCH` | `/v1/admin/admins/:id` | `super_admin` | Update sub-admin roles or privileges |
| `DELETE` | `/v1/admin/admins/:id` | `super_admin` | Remove an admin account |

### Feature Flags & Audit Logs

| Method | Path | Roles | Purpose |
|---|---|---|---|
| `GET` | `/v1/admin/feature-flags` | `super_admin`, `api_control_admin` | List all 9 system feature flags and disabled reasons |
| `PATCH` | `/v1/admin/feature-flags/:key` | `super_admin`, `api_control_admin` | Enable or disable a feature flag (refreshes cache + writes audit log) |
| `GET` | `/v1/admin/audit-logs` | `super_admin`, `compliance_admin` | Query immutable `audit_log` entries with filters |

### Practitioner & Organization Verification

| Method | Path | Roles | Purpose |
|---|---|---|---|
| `GET` | `/v1/admin/practitioners` | `super_admin`, `verification_admin` | List practitioners (pending first) with status, search & pagination |
| `GET` | `/v1/admin/practitioners/:id` | `super_admin`, `verification_admin` | Practitioner profile + backend-proxied credential document metadata |
| `GET` | `/v1/admin/practitioners/:id/credentials/:credentialId` | `super_admin`, `verification_admin` | Stream/download verification credential via backend R2 proxy |
| `POST` | `/v1/admin/practitioners/:id/approve` | `super_admin`, `verification_admin` | Atomically approve practitioner (`user.status === 'active'` required), activate solo org, write audit log |
| `POST` | `/v1/admin/practitioners/:id/reject` | `super_admin`, `verification_admin` | Atomically reject practitioner with mandatory `reason` (`>= 5` chars) + audit log |
| `PATCH` | `/v1/admin/practitioners/:id/verification` | `super_admin`, `verification_admin` | **Deprecated** legacy status/revocation endpoint (removal/replacement tracked in `S2-04`) |
| `GET` | `/v1/admin/organizations` | `super_admin`, `verification_admin` | List healthcare organizations (optional `status` filter) |
| `GET` | `/v1/admin/organizations/:id` | `super_admin`, `verification_admin` | Full organization details with members and API clients |
| `PATCH` | `/v1/admin/organizations/:id/status` | `super_admin`, `verification_admin` | Approve (`verified`), `rejected`, or `suspended` organization + audit + email |

---

## Open Blockers

- **`S2-01` (Critical)**: Admin endpoints do not yet enforce `mfaVerified=true` (Admin TOTP MFA scheduled in `S2-2`).
- **`S2-04` (Medium)**: `PATCH /v1/admin/practitioners/:id/verification` remains mounted and will be removed/replaced in `S2-2`.

