> ARCHIVED on 2026-12-05 – replaced by docs/03-api/README.md and docs/03-api/API_CATALOGUE.md. Kept for history; do not use for development.

# HealthDastaan Backend — Master API Documentation Index

> **Version**: 1.0.0
> **Base URL (Local Development)**: `http://localhost:3000/v1`
> **Interactive Swagger Documentation**: `http://localhost:3000/v1/docs` (disabled in production unless `ENABLE_SWAGGER=true`)
> **Standard**: HL7 FHIR Release 4, Multi-Tenant Modular Monolith, Row-Level Security (RLS)

---

## 1. Domain API Documentation Guides

The HealthDastaan Backend API surface is partitioned into dedicated domain specifications:

| Domain Guide | Description | Key Modules & Routes |
|---|---|---|
| **[Authentication APIs](API_AUTH_APIS.md)** | Patient and practitioner registration, dual-role linking, OTP verification, login with anti-enumeration, token family rotation, logout, and M2M client credentials. | `/v1/auth/*` |
| **[Personal Health Record (PHR) APIs](API_PHR_APIS.md)** | 24 FHIR R4-aligned endpoints covering encounters, vitals & labs (observations), conditions, prescriptions, statements, allergies, and Cloudflare R2 clinical document uploads. | `/v1/phr/*` |
| **[Consent & Access Log APIs](API_CONSENT_APIS.md)** | Granular patient consent granting and revocation, polymorphic grantee resolution, automated expiration, RLS context federation, and patient access audit logs. | `/v1/consents/*`, `/v1/access-log/*` |
| **[Identity & Master Patient Index (MPI) APIs](API_IDENTITY_APIS.md)** | Deterministic duplicate detection (score 0–100), administrative review workflows, safe patient merging, reversible transactional undo, and record relinking. | `/v1/identity/*` |
| **[FHIR R4 Interoperability APIs](API_FHIR_APIS.md)** | Independent HL7 FHIR R4 federation endpoints, `$everything` patient bundle export, single resource retrieval, and HAPI FHIR server synchronization bridge. | `/v1/fhir/*` |
| **[Hospital & Clinic (Organization) APIs](API_HOSPITAL_AND_CLINIC_APIS.md)** | Healthcare organization onboarding, platform administrative verification, facility staff management, and OAuth2 client provisioning. | `/v1/organizations/*`, `/v1/admin/organizations/*` |
| **[Admin & Platform Control APIs](API_ADMIN_AND_CONTROL_APIS.md)** | RBAC user management, account blocking/suspension with token invalidation, dynamic HTTP 503 feature flags, and immutable regulatory audit trail queries. | `/v1/admin/*` |

---

## 2. Universal API Standards

### 2.1 Request Headers & Media Types

- Standard endpoints accept and return `application/json; charset=utf-8`.
- Clinical document upload (`POST /v1/phr/documents`) accepts `multipart/form-data`.
- FHIR R4 interoperability endpoints (`/v1/fhir/*`) return raw FHIR JSON with `Content-Type: application/fhir+json; charset=utf-8`.

### 2.2 Standard Success Envelope (`ApiResponseDto`)

All domain endpoints (except FHIR endpoints which return raw FHIR resources) return a unified envelope structure:

```json
{
  "success": true,
  "data": { ... },
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 42,
    "totalPages": 3
  },
  "requestId": "3a7b98d2-4e92-4a7b-89fc-1b2c3d4e5f6a"
}
```

### 2.3 Standard Error Format

Error responses return consistent error structures processed by `GlobalExceptionFilter`:

```json
{
  "statusCode": 400,
  "errorCode": "BAD_REQUEST",
  "message": "Validation failed: email must be an email",
  "timestamp": "2026-11-22T12:00:00.000Z",
  "path": "/v1/auth/register/patient",
  "requestId": "3a7b98d2-4e92-4a7b-89fc-1b2c3d4e5f6a"
}
```

### 2.4 Rate Limiting Tiers

- **Global Rate Limit**: 100 requests per 60 seconds per IP (`ThrottlerGuard`).
- **Authentication Login**: 5 requests per 60 seconds per IP on `POST /v1/auth/login` (with anti-enumeration timing equalization).
- **Organization Registration**: 10 requests per 60 seconds per IP on `POST /v1/organizations/register`.

---

## 3. Transactional Email Notification Matrix

HealthDastaan integrates an automated transactional email subsystem powered by **Resend** with 5 responsive HTML templates and a built-in simulation fallback mode:

| Event Trigger | Recipient | Template Type | Subject / Purpose |
|---|---|---|---|
| Patient / Practitioner Registration | Registered User | `otp` | 6-digit account verification code |
| Dual-Role Linking | Registered User | `otp` | Verification code to bind second role |
| Account Verification Success | Verified User | `welcome` | Welcome to HealthDastaan onboarding |
| Forgot Password Request | Account Owner | `otp` | 6-digit password reset authorization |
| Password Changed | Account Owner | `password-changed` | Security notice confirming password change and session invalidation |
| Healthcare Org Registration | Org Admin | `otp` + `org-status` | Facility registration verification OTP |
| Facility Status Review | Facility Admin | `org-status` | Notification of `verified`, `suspended`, or `rejected` status |
| Consent Granted | Practitioner / Org | `consent` | Notification of newly granted data access |
| Consent Withdrawn | Practitioner / Org | `consent` | Notification of revoked clinical access |
| User Status Changed | Target User | `security-alert` | Security notification on account block, suspend, or reactivate |

---

## 4. Frontend Client Integration & Validation

For full client-side form validation schemas, regex expressions, and drop-in code for Next.js (Zod) and Flutter (Dart), refer to:
👉 **[Web & App Validation Specification](WEB_AND_APP_VALIDATION_SPECIFICATION.md)**
