# API Overview & Standards

> **Status:** Partial update · **Last updated:** 2026-12-12 · **Owner:** Abdul Rafay · **Source of truth for:** OpenAPI/Swagger usage, standard success and error envelopes, pagination, date/enum/ID conventions, rate limits, and API guides

---

## 1. Contract & Interactive Swagger

- **Base URL (Local)**: `http://localhost:3000/v1` (global URI prefix `/v1`, configured in `src/main.ts`).
- **Interactive Swagger UI**: `http://localhost:3000/v1/docs` — enabled when `NODE_ENV !== 'production'` or `ENABLE_SWAGGER=true`.
- **Machine-Readable Contract**: [openapi.json](openapi.json) (`OpenAPI 3.0.0`, **112 paths**, **137 operations**, **96 schemas**).
  - Regenerate after any controller/DTO change: `npm run openapi:export` (runs `scripts/export-openapi.ts`).
  - Zero-drift check: `test/zero-trust.e2e-spec.ts` asserts 1:1 parity between live NestJS routes, `docs/03-api/openapi.json`, and [API_CATALOGUE.md](API_CATALOGUE.md).

---

## 2. Authentication & Media Types

- **Auth Header**: `Authorization: Bearer <JWT>` (RS/HS256 access token from `/v1/auth/login` or `/v1/auth/client-credentials`).
- **Standard JSON**: `application/json; charset=utf-8`.
- **Document Upload**: `multipart/form-data` (`POST /v1/phr/documents`, max `5 MB`, PDF/JPEG/PNG with magic-byte check).
- **FHIR R4 Endpoints (`/v1/fhir/*`)**: Return raw HL7 FHIR R4 JSON with `Content-Type: application/fhir+json` (not wrapped in `ApiResponseDto`).

---

## 3. Standard Envelopes

### 3.1 Success Envelope (`ApiResponseDto` / `src/common/dto/api-response.dto.ts`)

```json
{
  "success": true,
  "data": [{}, {}],
  "meta": {
    "page": 1,
    "limit": 2,
    "total": 5,
    "totalPages": 3
  },
  "requestId": "3a7b98d2-4e92-4a7b-89fc-1b2c3d4e5f6a"
}
```

- On standard paginated lists, `data` is the array for the requested page. Omit `meta` on nonpaginated responses.
- `requestId` matches the `X-Request-Id` response header assigned by `RequestIdMiddleware`.

| Metadata field | Meaning |
|---|---|
| `page` | 1-based page index. |
| `limit` | Requested maximum items per page, capped by the endpoint. Standard maximum is 100. |
| `total` | Number of matching items across all pages after filtering. |
| `totalPages` | Ceiling of `total / limit`. Empty results return `totalPages: 0`. Use `total === 0` to render the empty state. |

[The envelope helper](../../src/common/utils/envelope.util.ts) wraps data at the controller. Existing auth routes return their documented endpoint-specific DTOs directly. See the [auth guide](guides/AUTH.md) and OpenAPI before decoding existing routes. The raw FHIR success format is described in §2.

### 3.2 Error Envelope (`ErrorResponseDto` / `GlobalExceptionFilter`)

```json
{
  "statusCode": 400,
  "errorCode": "BAD_REQUEST",
  "message": "Validation failed",
  "requestId": "3a7b98d2-4e92-4a7b-89fc-1b2c3d4e5f6a"
}
```

- Prisma errors map uniformly: `P2002` → `409 CONFLICT`, `P2025` → `404 NOT_FOUND`, `P2003` → `400 BAD_REQUEST`, other known Prisma errors → `400 DATABASE_ERROR` (details masked in production).
- Resolve user-facing copy by `errorCode` from the [error catalogue](ERROR_CATALOGUE.md) or [JSON registry](error-codes.json). Validation failures additionally return field-level `{ field, errorCode, message }` entries in `errors`; see [validation rules](VALIDATION_RULES.md) and [validation-rules.json](validation-rules.json). Keep raw `message` out of UI and use `requestId` as the support reference.

---

## 4. Data Format Conventions

| Convention | Rule |
|---|---|
| **IDs** | UUID v4 for application-generated resource IDs. Treat identifiers as opaque. FHIR resource identifiers and incoming correlation IDs follow their own contracts. |
| **Timestamps & Dates** | ISO 8601 UTC timestamps with `Z`, for example `2026-12-05T16:30:00.000Z`. Use `YYYY-MM-DD` for date-only fields where defined by the endpoint, such as DOB collection. Preserve existing endpoint-specific representations. |
| **Enums** | `snake_case` application values, for example `pending_verification` and `org_staff`. Preserve standard FHIR wire literals such as `entered-in-error` in raw FHIR. |
| **DTO Validation** | Global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `enableImplicitConversion: false`) — unknown properties are rejected with `400` |
| **Versioning** | URI prefix `/v1` (`NFR-12`) |

---

## 5. Rate Limiting (`ThrottlerGuard`)

- **Default Global Tier**: `THROTTLE_LIMIT` (`100`) requests per `THROTTLE_TTL` (`60` seconds) per IP.
- **Auth & High-Risk Overrides** (`@Throttle` decorators on controllers): tighter limits on `POST /v1/auth/login`, `POST /v1/auth/resend-otp` (`3` / `60s`), `POST /v1/auth/forgot-password`, and `POST /v1/organizations/register`.

---

## 6. Domain API Guides

| Guide | Base Path(s) | Scope |
|---|---|---|
| [AUTH.md](guides/AUTH.md) | `/v1/auth/*` | Registration, OTP, login, refresh, logout, role switching, M2M client credentials |
| [CONSENT.md](guides/CONSENT.md) | `/v1/consents/*`, `/v1/access-log/me` | Grant/withdraw consents, received consents, patient access history |
| [PHR.md](guides/PHR.md) | `/v1/phr/*` | Patient profile, identifiers, emergency contacts, clinical resources, R2 documents |
| [SHARED.md](guides/SHARED.md) | `/v1/shared/patients/*` | Consent-gated practitioner/organization clinical reads & writes |
| [FHIR.md](guides/FHIR.md) | `/v1/fhir/*`, `/v1/health*` | HAPI health, `$everything` bundle export, single resource read, outbox overview |
| [IDENTITY.md](guides/IDENTITY.md) | `/v1/identity/*` | MPI duplicate scoring, review tasks, patient merge, undo, record move |
| [ORGANIZATIONS.md](guides/ORGANIZATIONS.md) | `/v1/organizations/*`, `/v1/practitioners/me`, `/v1/directory/practitioners*` | Facility onboarding, M2M API clients, practitioner profile & public directory |
| [ADMIN.md](guides/ADMIN.md) | `/v1/admin/*` | Users, sub-admins, practitioner/org approvals, feature flags, audit logs |
| [APPOINTMENTS.md](guides/APPOINTMENTS.md) | `/v1/appointments/*`, `/v1/payments/*` | Booking, schedule, cancellation and test-mode checkout |

## U-25 client call inventory

Existing v1 direct DTOs stay direct. Success-envelope endpoints continue to return `{ success, data, meta?, requestId }` and list DTO endpoints continue to return `{ items, meta }`. Clients should use each endpoint’s OpenAPI shape and render empty lists from `total === 0`. Changing an existing response shape requires an explicit versioned client rollout. Empty-list producers use zero total pages in the audited consumers. The pending client work is to verify each direct DTO and envelope adapter, including BFF forwarding and mobile recovery messages.

| Client area | Calls | Handling |
|---|---|---|
| Mobile, Web and Admin auth | `POST /v1/auth/login`, `/refresh`, `/logout`, and `GET /v1/auth/me` | Consume the direct response DTOs. Treat session expiry codes as terminal. |
| Mobile and Web onboarding, verification and recovery | `POST /v1/auth/register/patient`, `/register/practitioner`, `/roles/practitioner`, `/verify-otp`, `/resend-otp`, `/forgot-password`, `/reset-password`, `/switch-role`, `/me/verify/start`, `/me/verify/confirm` | Consume direct DTOs. Preserve documented top-level fields on practitioner application and validation errors. |
| Admin MFA | `POST /v1/auth/mfa/setup`, `/mfa/setup/verify`, `/mfa/challenge`, `/mfa/recovery-codes/regenerate` | Consume direct DTOs. Relay status, error code and request ID when the BFF handles the response. |
| Organization integrations | `POST /v1/auth/client-credentials` | Consume the direct OAuth response. Map `403 API_CLIENT_DISABLED` to the support action. |
| Mobile patient records | `GET /v1/phr/encounters`, `/observations`, `/conditions`, `/medication-requests`, `/medication-statements`, `/allergies`, `/documents` and `/me/timeline` | Keep the documented list shape. Empty results have zero total pages. Timeline already used zero. |
| Web doctor/organization shared records | `GET /v1/shared/patients/:patientId/observations`, `/conditions`, `/allergies`, `/medications` and `/documents` | The same PHR repository pagination applies. Keep the existing success envelope or DTO documented for the call. |
| Consent screens | `GET /v1/consents/me` and `/received` | Keep the existing list envelope. These already reported zero total pages. |
| Web and Mobile practitioner directory and appointments | `GET /v1/directory/practitioners` and `/:id/slots`, `GET /v1/appointments/me`, `GET /v1/practitioners/me/slots` and `/appointments` | Empty results now have zero total pages. Existing response fields stay in place. |

For any disabled-feature envelope, preserve `feature`, `errorCode` and `requestId` through the BFF. Use the [English and Urdu catalogue](ERROR_CATALOGUE.md) when displaying errors. Use `NETWORK_UNAVAILABLE`, `REQUEST_TIMEOUT` or `SERVER_UNREACHABLE` for client-side transport failures without an HTTP response. The API sends a generic message and request ID for every HTTP 500.
