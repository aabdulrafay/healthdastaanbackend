# Organizations & Practitioner Directory API Guide

> **Status:** Current · **Last updated:** 2026-12-08 · **Owner:** Abdul Rafay · **Source of truth for:** `/v1/organizations/*`, `/v1/practitioners/me`, and `/v1/directory/practitioners*` endpoints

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
- **Organization OTP verification (CR-02-01)**: Registration stages separate OTP challenges for the administrator's phone and email. Use the returned `challengeId`, required `channel: phone|email`, six-digit `code`, and `purpose: verify_account` with `POST /v1/auth/verify-otp`; permanent organization, owner account, and membership records are created only after both succeed. Registration returns only unverified channels and never returns either code. Duplicate official/admin email or phone conflicts use field-specific codes without other-account details; checks are rate-limited and audited without raw identifiers.

**Requirements question:** SRS FR-081 requires an authorized representative to submit an organization registration for approval but does not define the exact required fields by organization type. Current completion status requires name, type, official email, and phone; confirm with the supervisor whether address and registration number are mandatory for specific organization types.

## Integration credentials

Create an API client with its name and scopes. Save the `clientSecret` on creation because later reads omit it. Exchange `clientId` and `clientSecret` as JSON at `POST /v1/auth/client-credentials`. The result contains `access_token`, `token_type: Bearer`, `expires_in: 3600`, and a space-delimited `scope`.

The backend records the successful exchange in the audit log. Protected routes that accept these tokens recheck the active API client and verified organization in the JWT strategy. Revoking the client therefore cuts off access before token expiry. The [auth guide](AUTH.md) covers interactive user sessions.
