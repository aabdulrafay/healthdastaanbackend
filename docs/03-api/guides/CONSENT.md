# Consent & Access Log API Guide

> **Status:** Current · **Last updated:** 2026-12-05 · **Owner:** Abdul Rafay · **Source of truth for:** `/v1/consents/*` and `/v1/access-log/me` endpoints from `ConsentController` and `AccessLogController`

Controllers: `src/modules/consent/consent.controller.ts` & `src/modules/consent/access-log.controller.ts` · Guards: `JwtAuthGuard`, `RolesGuard`, `FeatureFlagsGuard` · OpenAPI contract: [../openapi.json](../openapi.json)

---

## Endpoints (`5` Operations)

| Method | Path | Auth / Roles | Feature Flag / Throttle | Purpose |
|---|---|---|---|---|
| `POST` | `/v1/consents` | `JWT` (`@Roles('patient')`) | `consents.grant`, `10` / `60s` | Grants time-bound, purpose-bound `read` or `write` consent to an approved `practitioner` or verified `organization` |
| `GET` | `/v1/consents/me` | `JWT` (`@Roles('patient')`) | — | Lists consents granted by the authenticated patient |
| `POST` | `/v1/consents/:id/withdraw` | `JWT` (`@Roles('patient')`) | `consents.withdraw`, `10` / `60s` | Withdraws an active consent (triggers audit + consent notification + embedding cleanup) |
| `GET` | `/v1/consents/received` | `JWT` (`@Roles('practitioner', 'org_staff')`) | — | Lists consents granted to the authenticated practitioner or verified organization |
| `GET` | `/v1/access-log/me` | `JWT` (`@Roles('patient')`) | — | Returns forensic access audit entries showing who accessed or was denied access to the patient's PHR |

---

## Domain Rules

- **Canonical Access Log Path**: Only `GET /v1/access-log/me` exists. Legacy references to `/v1/consents/access-log/me` are obsolete.
- **Granular Access Types**: `ConsentAccessType` distinguishes `read` (view PHR / FHIR `$everything`) from `write` (submit observations/conditions via `/v1/shared/patients/*`).
- **Valid `UserRole` Values**: `patient`, `practitioner`, `org_staff`, `admin` (plus org staff sub-roles `org_owner`, `org_admin`, `org_staff`).
- **Expiration**: `ConsentExpirationTask` periodically expires elapsed `active` consents.
- **Audit Guarantee**: Both granted and denied checks through `ConsentService.hasActiveConsent(..., audit: true)` append immutable rows to `audit_log`.

## List filters

Both consent lists accept one-based pagination (`page` defaults to 1, `limit` defaults to 20 and is capped at 100). The patient list supports `status`, `granteeType`, `granteeId`, `dataType`, `purpose` and `accessType` filters. The received list supports `status`, `dataType`, `purpose` and `organizationId`, subject to the caller's live organization scope.
