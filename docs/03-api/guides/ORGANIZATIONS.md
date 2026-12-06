# Organizations & Practitioner Directory API Guide

> **Status:** Current · **Last updated:** 2026-12-06 · **Owner:** Abdul Rafay · **Source of truth for:** `/v1/organizations/*`, `/v1/practitioners/me`, and `/v1/directory/practitioners*` endpoints

Controllers: `src/modules/organizations/organizations.controller.ts` & `src/modules/practitioners/practitioners.controller.ts` · OpenAPI contract: [../openapi.json](../openapi.json)

---

## Endpoints (`8` Operations)

### Organizations (`/v1/organizations/*`)

| Method | Path | Auth / Roles | Feature Flag | Purpose |
|---|---|---|---|---|
| `POST` | `/v1/organizations/register` | Public | `organizations.register` | Register a healthcare facility (`pending` until admin verification) + initial `org_staff` (`owner`) |
| `GET` | `/v1/organizations/me/api-clients` | `JWT` (`org_staff`, `org_owner`, `org_admin`) | — | List OAuth2 M2M API clients for the caller's organization |
| `POST` | `/v1/organizations/me/api-clients` | `JWT` (`org_owner`, `org_admin`) | — | Provision new OAuth2 `clientId` + one-time `clientSecret` |
| `DELETE` | `/v1/organizations/me/api-clients/:id` | `JWT` (`org_owner`, `org_admin`) | — | Revoke an organization API client |

### Practitioner Self-Profile & Public Directory

| Method | Path | Auth / Roles | Purpose |
|---|---|---|---|
| `GET` | `/v1/practitioners/me` | `JWT` (`@Roles('practitioner')`) | Get own approved practitioner profile |
| `PATCH` | `/v1/practitioners/me` | `JWT` (`@Roles('practitioner')`) | Update editable profile fields (`bio`, `qualification`, `languages`, `serviceMode`, `fee`); credential-locked fields (`registrationNumber`, name) rejected |
| `GET` | `/v1/directory/practitioners` | Public | Search public directory of approved, active practitioners |
| `GET` | `/v1/directory/practitioners/:id` | Public | View public profile of an approved, active practitioner |

---

## Behaviour Notes & Open Defects

- **Role Naming**: Backend uses `org_staff` (with membership sub-roles `org_owner`, `org_admin`, `org_staff`), not `org_owner` as a top-level `UserRole` or `hospital_admin`.
- **Solo Practitioner Org**: Independent practitioners receive a `pending` solo `Organization` (`isIndividual: true`) activated atomically upon admin practitioner approval.
- **Organization OTP verification (`S2-06`)**: The registration `201` returns a top-level `challengeId`, `channel: email`, `expiresIn` (600 seconds), and `retryAfterSeconds` (60 seconds). The compatibility `userId` repeats the challenge ID. The `organization` and `admin` objects summarize the staged submission. Use `challengeId`, the emailed code and `purpose: verify_account` with `POST /v1/auth/verify-otp`. Successful verification creates the pending organization, its owner account, and the membership. The top-level `200` body includes `message`, `userId`, `roles`, and `organizationId`. See the [auth guide](AUTH.md#practitioner-application-responses) for practitioner application credentials.

## Integration credentials

Create an API client with its name and scopes. Save the `clientSecret` on creation because later reads omit it. Exchange `clientId` and `clientSecret` as JSON at `POST /v1/auth/client-credentials`. The result contains `access_token`, `token_type: Bearer`, `expires_in: 3600`, and a space-delimited `scope`.

The backend records the successful exchange in the audit log. Protected routes that accept these tokens recheck the active API client and verified organization in the JWT strategy. Revoking the client therefore cuts off access before token expiry. The [auth guide](AUTH.md) covers interactive user sessions.
