# FYP-I Non-Functional Requirements (NFR) & Security Review Report

- **Date:** 2026-12-26
- **Branch:** `hassanzahid`

---

## 1. S1 — `withContext({ systemContext: true })` Security Audit

Every `withContext({ systemContext: true }, ...)` call in `healthdastaanbackend/src/` was audited to verify why system RLS context is required and which explicit application-level authorization/ownership check protects it.

| File & Line(s) | Purpose (Why `systemContext` is Needed) | Explicit Protecting Check |
|---|---|---|
| `src/common/guards/practitioner-capability.guard.ts:33` | Reads practitioner's category capabilities during request guard execution | Guard runs after `JwtAuthGuard` + `RolesGuard` (`user.id` derived from verified JWT) |
| `src/modules/admin/admin.repository.ts:589, 600` | Platform admin queries across users/practitioners/orgs/clients | `isAdmin: true` + `RolesGuard` (`super_admin` / `verification_admin` / `api_control_admin`) + `MfaVerifiedGuard` |
| `src/modules/appointments/appointments.repository.ts:18, 87, 108, 207` | Reads `SystemSetting` (`fee_schedule`) and cross-party slot/appointment lookups | Scoped by verified `practitionerId` / `patientId` / `organizationId` inside service methods |
| `src/modules/appointments/appointments.service.ts:953, 1296, 1361, 1379, 1383, 1400, 1482, 1500, 1581, 1645, 1737, 1797` | Clinic/front-desk slot creation, booking, reschedule, arrival, completion, no-show, and payment lookup | Explicit `assertFrontDeskMembership` / `assertPractitionerOrFrontDesk` verifying active `OrganizationMember` for that clinic's `organizationId`, plus `slot.practitionerId` belonging to that clinic (`fyp1-r1-r7-security.e2e-spec.ts` S1 cross-clinic denial test passes) |
| `src/modules/appointments/availability-requests.service.ts:104, 160, 205, 342, 382, 476, 646, 862, 892, 1005, 1113, 1195` | Online doctor directory, lazy auto-offline sweeps, atomic instant-consultation acceptance, and slotless time requests | Public directory filters `verificationStatus = 'approved'`; mutations verify `user.id` owns the `patientId` or `practitionerId` and use atomic conditional `updateMany` |
| `src/modules/audit/audit.repository.ts:15` | Append-only audit log writes across all roles | Write-only helper; reads restricted to `super_admin` / `compliance_admin` or patient's own `access-log/me` |
| `src/modules/auth/auth.repository.ts:81, 115, 146, 209, 230, 237, 293, 317, 797, 809, 819, 834, 844, 872, 942, 1204` | Pre-auth login, OTP staging, token refresh/revocation, MFA, API client credentials | Password/OTP/TOTP/bcrypt secret verification and rate limiting before returning claims or tokens |
| `src/modules/consent/consent.repository.ts:100, 262, 314, 331, 661, 681` | Consent verification and authorized-patient ID resolution for shared clinical queries | Filters strictly by `patientId`, `practitionerId`, or `organizationId` of caller, `status = 'active'`, and unexpired `expiresAt` |
| `src/modules/fhir/fhir.repository.ts:24, 118, 155, 177` & `fhir.service.ts:501, 622, 809, 823` | Outbox processing, `client_credentials` FHIR ingestion, and `$everything` assembly | Protected by `ScopesGuard`, `ConsentService` active consent + data-type check, and `apiClient.status === 'active'` |
| `src/modules/notifications/notifications.repository.ts:10` | OTP/notification rate-limit bucket tracking | Keyed by HMAC-hashed identifier/IP; never exposes user PII |
| `src/modules/organizations/organizations.repository.ts:599, 618, 625, 631, 648, 665, 672, 682` | Org registration, staff membership checks, department/service & affiliation management | Service enforces `requireOrgAdmin` (`owner`/`admin`) or `practitionerId === user.practitionerId` before repository calls |
| `src/modules/payments/payment-provider.ts:35` & `payments.service.ts:151, 191, 198, 273` | Mock webhook verification, hold-expiry cleanup, and clinic payment recording | Verifies webhook HMAC / caller `patientId`, `practitionerId`, or clinic `OrganizationMember` ownership |
| `src/modules/phr/phr.repository.ts:306, 316` | Shared/author lookup for correction requests and record history | Scoped to caller's `patientId` or consented `authorizedPatientIds` |
| `src/modules/practitioners/practitioners.service.ts:78` | Public directory practitioner detail lookup | Filters `verificationStatus = 'approved'` and excludes private user credentials |
| `src/modules/reference/reference.service.ts:23, 44, 75, 108, 117, 145, 178` | Public reference lists and super-admin updates | Public reads return active reference rows only; mutations require `super_admin` (`isAdmin: true`) + `MfaVerifiedGuard` |

---

## 2. S2 — Security Controls Verification

- **No tokens in browser storage:** Web (`healthdastaanweb`) and Admin (`healthdastaanadmin`) keep `accessToken` and `refreshToken` in `HttpOnly`, `SameSite=Strict` cookies (`secure: true` in production) via Next.js BFF route handlers (`/api/auth/*`, `/api/proxy/[...path]`).
- **OTP privacy:** OTP values are stored as SHA-256 hashes in `verification_codes` / `pending_registrations` / `pending_contact_changes` and never returned in API responses.
- **API client secrets:** OAuth2 client secrets are generated once, returned only at creation/rotation, and stored hashed with `bcrypt` (`secretHash`).
- **CORS & Security Headers:** Backend restricts CORS to configured origins; Web and Admin enforce CSP, HSTS, `X-Frame-Options`, `X-Content-Type-Options`, and `Cache-Control: no-store` on clinical/proxy responses (`cr02-refinement.spec.ts`, `p7-bff-flows.spec.ts`).
- **Rate Limiting & Audit Logging:** `@Throttle` guards auth, OTP resend, identity reveal, and `client_credentials`; `AuditService` logs sensitive actions fail-closed inside transactions where applicable.
- **Production Note:** Live `/v1/health/ready` currently reports `rls.enforced: false` because `DATABASE_URL_APP` is not configured in the hosted environment; set `DATABASE_URL_APP` to a `NOBYPASSRLS` Postgres role before evaluation.
