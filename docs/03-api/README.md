# API Overview & Standards

> **Status:** Current · **Last updated:** 2026-12-05 · **Owner:** Abdul Rafay · **Source of truth for:** OpenAPI/Swagger usage, standard success and error envelopes, pagination, date/enum/ID conventions, rate limits, and API guides

---

## 1. Contract & Interactive Swagger

- **Base URL (Local)**: `http://localhost:3000/v1` (global URI prefix `/v1`, configured in `src/main.ts`).
- **Interactive Swagger UI**: `http://localhost:3000/v1/docs` — enabled when `NODE_ENV !== 'production'` or `ENABLE_SWAGGER=true`.
- **Machine-Readable Contract**: [openapi.json](openapi.json) (`OpenAPI 3.0.0`, **82 paths**, **106 operations**, **65 schemas**).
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
  "data": {},
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 42,
    "totalPages": 3
  },
  "requestId": "3a7b98d2-4e92-4a7b-89fc-1b2c3d4e5f6a"
}
```

- `meta` is present on paginated list responses (`page` 1-based, `limit` max `100`).
- `requestId` matches the `X-Request-Id` response header assigned by `RequestIdMiddleware`.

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
- Domain `errorCode` registry (`ERROR_CATALOGUE.md` and `error-codes.json`) is **Planned** for `U1`.

---

## 4. Data Format Conventions

| Convention | Rule |
|---|---|
| **IDs** | UUID v4 (`@db.Uuid`, validated by `ParseUUIDPipe`) |
| **Timestamps & Dates** | ISO 8601 UTC strings (`YYYY-MM-DDTHH:mm:ss.sssZ`); DOBs stored as UTC date |
| **Enums** | `snake_case` values (e.g. `pending_verification`, `confirmed_same`, `org_staff`) |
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
| `guides/APPOINTMENTS.md` | `/v1/appointments/*` | **Planned (not implemented)** — scheduled for `M7-1` |

