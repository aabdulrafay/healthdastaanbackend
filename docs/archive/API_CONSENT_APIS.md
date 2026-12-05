> ARCHIVED on 2026-12-05 – replaced by docs/03-api/guides/CONSENT.md. Kept for history; do not use for development.

# HealthDastaan — Consent and Audit (M2) API Documentation

Comprehensive developer reference for all Consent Management and Access Audit Log APIs in the HealthDastaan Backend. This subsystem forms the **privacy and authorization core** of HealthDastaan (officially P1 – PAT-31, PAT-32, PAT-33, ADM-09), strictly enforcing **Universal Zero-Client-Trust (ADR-023)**, **Append-Only Forensic Auditing (ADR-014)**, **Protected Health Information (PHI) Zero-Leakage (ADR-025)**, and **Database Row-Level Security (RLS)**.

---

## 1. General Information

- **Base URL (Local Development)**: `http://localhost:3000/v1`
- **Swagger Interactive Docs**: `http://localhost:3000/v1/docs`
- **Content-Type**: `application/json`
- **Authentication Scheme**: Standard HTTP `Bearer <accessToken>` token in the `Authorization` header.
- **Envelope Standard**: All endpoints return standard structured envelopes:
  ```json
  {
    "success": true,
    "data": { ... },
    "meta": { "page": 1, "limit": 20, "total": 100, "totalPages": 5 },
    "requestId": "c8a14b03-5be8-4234-a212-07a827ba046c"
  }
  ```

### Privacy & Zero-Trust Architecture
1. **Server-Authoritative Identity**: The client cannot specify arbitrary `patientId` values in request bodies. The backend derives the patient identity directly from the authenticated JWT session (`AuthenticatedUser`).
2. **Polymorphic Grantee Resolution**: Consent can be granted to either an individual `practitioner` or an `organization`. The backend verifies the existence and status of the target grantee before persisting the consent policy.
3. **Immutability & Forensic Auditability**: Every consent mutation (`consent.grant`, `consent.withdraw`) and every clinical authorization check (`consent.check`) is recorded in the append-only `audit_log` table protected by PostgreSQL triggers (`reject_append_only_mutation`).
4. **Vector Embedding Purge Hook**: Withdrawing consent automatically triggers the deletion of all patient embeddings tied to that consent ID in `patient_embeddings`, preventing stale AI knowledge retrieval.
5. **Centralized Evaluation Engine**: The internal `ConsentService.hasActiveConsent(...)` method evaluates unexpired active consents (treating `dataType: 'all'` as covering any specific clinical category) and feeds `ConsentService.getAuthorizedPatientIds(...)` into RLS session variables (`app.authorized_patient_ids`).

---

## 2. API Summary Table

| # | Method | Endpoint | Auth Required | Description |
|---|---|---|---|---|
| 1 | `POST` | `/v1/consents` | ✅ Bearer (`patient`) | Grant clinical data access consent to a practitioner or organization |
| 2 | `GET` | `/v1/consents/me` | ✅ Bearer (`patient`) | List all consents granted by the authenticated patient |
| 3 | `POST` | `/v1/consents/:id/withdraw` | ✅ Bearer (`patient`) | Withdraw an active consent (triggers vector embedding purge) |
| 4 | `GET` | `/v1/consents/received` | ✅ Bearer (`practitioner`/org staff) | List consents where the caller or their facility is the grantee |
| 5 | `GET` | `/v1/access-log/me` | ✅ Bearer (`patient`) | View patient access audit log (who viewed or attempted to view data) |
| 6 | `GET` | `/v1/consents/access-log/me` | ✅ Bearer (`patient`) | Sub-route alias for viewing patient access audit log |

---

## 3. Endpoints in Detail

### 3.1 Grant Consent
- **Method**: `POST`
- **Path**: `/v1/consents`
- **Roles Allowed**: `patient`
- **Description**: Grants time-bound, purpose-restricted, and data-type-scoped consent to an organization or practitioner. Automatically dispatches an email notification to the grantee (`consent-email.template.ts` with action `grant`) informing them of the granted access policy.

#### Request Body
```json
{
  "granteeType": "practitioner",
  "granteeId": "550e8400-e29b-41d4-a716-446655440000",
  "dataType": "all",
  "purpose": "treatment",
  "periodStart": "2026-03-15T00:00:00.000Z",
  "periodEnd": "2027-03-15T00:00:00.000Z",
  "notes": "Consent granted for ongoing cardiology consultation."
}
```

| Field | Type | Required | Description |
|---|---|---|---|
| `granteeType` | `enum` | Yes | `practitioner` or `organization` |
| `granteeId` | `string (UUID)` | Yes | Target entity identifier |
| `dataType` | `enum` | Yes | `all`, `demographics`, `vitals`, `labs`, `conditions`, `medications`, `allergies`, `documents`, `encounters`, `mental_health`, `ai_signals` |
| `purpose` | `enum` | Yes | `treatment`, `care_coordination`, `ai_recommendation`, `emergency_access` |
| `periodStart` | `string (ISO)` | No | Defaults to current server time |
| `periodEnd` | `string (ISO)` | Yes | Must be strictly in the future |
| `notes` | `string` | No | Optional notes (max 500 chars) |

#### Success Response (201 Created)
```json
{
  "success": true,
  "data": {
    "id": "7b844b20-6d33-4712-9c98-ecb18ec4489e",
    "patientId": "fa9c6611-d07f-4c12-a7d5-3977c7b8c001",
    "granteeType": "practitioner",
    "granteeId": "550e8400-e29b-41d4-a716-446655440000",
    "dataType": "all",
    "purpose": "treatment",
    "status": "active",
    "periodStart": "2026-03-15T00:00:00.000Z",
    "periodEnd": "2027-03-15T00:00:00.000Z",
    "grantedAt": "2026-03-15T08:30:00.000Z",
    "withdrawnAt": null,
    "withdrawnReason": null,
    "createdAt": "2026-03-15T08:30:00.000Z",
    "updatedAt": "2026-03-15T08:30:00.000Z",
    "patient": {
      "id": "fa9c6611-d07f-4c12-a7d5-3977c7b8c001",
      "givenName": "Faiza",
      "familyName": "Rehman"
    }
  },
  "requestId": "9c1b7a2d-4f18-4b2a-89aa-5a8286a03192"
}
```

---

### 3.2 List My Consents
- **Method**: `GET`
- **Path**: `/v1/consents/me`
- **Roles Allowed**: `patient`
- **Description**: Returns all consents granted by the authenticated patient, enriched with grantee profile information (practitioner full name or organization title).

#### Query Parameters
- `status`: Filter by lifecycle status (`active`, `withdrawn`, `expired`)
- `granteeType`: Filter by `organization` or `practitioner`
- `granteeId`: Filter by specific grantee UUID
- `dataType`: Filter by clinical data category
- `purpose`: Filter by authorized medical purpose
- `page`: Page number (default: 1)
- `limit`: Items per page (default: 20, max: 100)

#### Success Response (200 OK)
```json
{
  "success": true,
  "data": [
    {
      "id": "7b844b20-6d33-4712-9c98-ecb18ec4489e",
      "patientId": "fa9c6611-d07f-4c12-a7d5-3977c7b8c001",
      "granteeType": "practitioner",
      "granteeId": "550e8400-e29b-41d4-a716-446655440000",
      "dataType": "all",
      "purpose": "treatment",
      "status": "active",
      "periodStart": "2026-03-15T00:00:00.000Z",
      "periodEnd": "2027-03-15T00:00:00.000Z",
      "grantedAt": "2026-03-15T08:30:00.000Z",
      "grantee": {
        "name": "Dr. Zahid Hussain",
        "registrationNumber": "PMC-12345"
      }
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 1,
    "totalPages": 1
  },
  "requestId": "d047384a-91d8-4bca-8798-29472ba18c72"
}
```

---

### 3.3 Withdraw Consent
- **Method**: `POST`
- **Path**: `/v1/consents/:id/withdraw`
- **Roles Allowed**: `patient`
- **Description**: Revokes an active consent policy immediately, initiates the automated deletion of any vector embeddings tied to this consent in `patient_embeddings`, and dispatches an email notification to the grantee (`consent-email.template.ts` with action `withdraw`) indicating data access has been revoked.

#### Request Body
```json
{
  "withdrawnReason": "Consultation completed. Revoking practitioner access."
}
```

#### Success Response (200 OK)
```json
{
  "success": true,
  "data": {
    "id": "7b844b20-6d33-4712-9c98-ecb18ec4489e",
    "status": "withdrawn",
    "withdrawnAt": "2026-03-20T14:15:00.000Z",
    "withdrawnReason": "Consultation completed. Revoking practitioner access."
  },
  "requestId": "a5d893f1-281b-4f90-8e12-c28a8d11e891"
}
```

---

### 3.4 List Received Consents
- **Method**: `GET`
- **Path**: `/v1/consents/received`
- **Roles Allowed**: `practitioner`, `facility_admin`, `doctor`, `nurse`
- **Description**: Retrieves all consents where the calling practitioner or their healthcare facility is the designated grantee.

#### Query Parameters
- `organizationId`: Optional organization UUID when caller belongs to multiple facilities
- `status`: Filter by lifecycle status (defaults to `active`)
- `dataType`: Filter by clinical data category
- `purpose`: Filter by medical purpose
- `page`: Page number (default: 1)
- `limit`: Items per page (default: 20, max: 100)

#### Success Response (200 OK)
```json
{
  "success": true,
  "data": [
    {
      "id": "7b844b20-6d33-4712-9c98-ecb18ec4489e",
      "granteeType": "practitioner",
      "granteeId": "550e8400-e29b-41d4-a716-446655440000",
      "dataType": "all",
      "purpose": "treatment",
      "status": "active",
      "periodStart": "2026-03-15T00:00:00.000Z",
      "periodEnd": "2027-03-15T00:00:00.000Z",
      "patient": {
        "id": "fa9c6611-d07f-4c12-a7d5-3977c7b8c001",
        "givenName": "Faiza",
        "familyName": "Rehman",
        "gender": "female",
        "dob": "1994-08-15"
      }
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 1,
    "totalPages": 1
  },
  "requestId": "e2f1837a-4299-4d87-bc5b-9b71a293c12a"
}
```

---

### 3.5 Patient Access Log
- **Method**: `GET`
- **Path**: `/v1/access-log/me` (alias: `/v1/consents/access-log/me`)
- **Roles Allowed**: `patient`
- **Description**: Displays who accessed or evaluated patient clinical data, timestamps, outcomes (`granted`, `denied`, `success`), and purposes, fulfilling forensic transparency requirements.

#### Query Parameters
- `actionCode`: Filter by action code (e.g. `consent.grant`, `consent.withdraw`, `consent.check`)
- `outcome`: Filter by event outcome (`granted`, `denied`, `success`, `failure`)
- `from`: ISO timestamp filter start
- `to`: ISO timestamp filter end
- `page`: Page number (default: 1)
- `limit`: Items per page (default: 20, max: 100)

#### Success Response (200 OK)
```json
{
  "success": true,
  "data": [
    {
      "id": "19b48a01-52cf-4b10-8b1a-b39178ad3812",
      "actionCode": "consent.grant",
      "resourceType": "Consent",
      "resourceId": "7b844b20-6d33-4712-9c98-ecb18ec4489e",
      "outcome": "granted",
      "recordedAt": "2026-03-15T08:30:00.000Z",
      "metadata": {
        "granteeType": "practitioner",
        "granteeId": "550e8400-e29b-41d4-a716-446655440000",
        "dataType": "all",
        "purpose": "treatment"
      },
      "actorType": "user",
      "actorUser": {
        "id": "fa9c6611-d07f-4c12-a7d5-3977c7b8c001",
        "role": "patient"
      },
      "organization": null
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 1,
    "totalPages": 1
  },
  "requestId": "f891a2bc-3341-482a-a9f8-7b9381c6d123"
}
```

---

## 4. Architectural Integration & Enforcement Model

The Consent Module is actively wired into the data plane via `PhrModule` and PostgreSQL Row-Level Security (RLS) to enforce Zero Client Trust (ADR-023).

### 4.1 Data-Plane Enforcement in `PhrService`

All practitioner queries for patient clinical records (encounters, observations, conditions, medication requests/statements, allergies, documents) invoke `ConsentService.hasActiveConsent()` before returning data:

```typescript
// Enforced inside PhrService.verifyClinicalAccess():
const hasConsent = await this.consentService.hasActiveConsent({
  patientId,
  granteeType: ConsentGranteeType.practitioner,
  granteeId: practitionerId,
  dataType: clinicalDataType,
  purpose: ConsentPurpose.treatment,
  actorUserId: user.id,
  audit: true, // Fail-closed forensic audit trail recorded
});

if (!hasConsent) {
  throw new ForbiddenException('Access denied: No active consent policy grants permission for this clinical data');
}
```

### 4.2 Multi-Tenant RLS & Session Context

The database enforces defense-in-depth RLS across `consents`, `audit_log`, and clinical tables using session variables set via `PrismaService.withContext()`:
- `app.current_patient_id`: Scopes patient operations to their own records.
- `app.current_practitioner_id`: Authorizes practitioners to access consents granted to them.
- `app.authorized_patient_ids`: Array of patient UUIDs authorized for bulk practitioner queries via `getAuthorizedPatientIds()`.
- `audit_log`: Protected by immutable append-only triggers (`audit_log_prevent_mutation`) prohibiting `UPDATE` and `DELETE`.

### 4.3 Automated Consent Expiration Task

The backend runs a scheduled background task (`ConsentExpirationTask`) that periodically inspects `consents`:
- Identifies records where `status = 'active'` and `periodEnd < NOW()`.
- Transitions their status to `expired` atomically.
- Records `consent.expire` events into `audit_log`.

---

## 5. Error Code Reference

| Status Code | Error Code | Scenario |
|---|---|---|
| `400 Bad Request` | `BAD_REQUEST` | Validation error, `periodEnd` in past, or withdrawing already withdrawn consent |
| `401 Unauthorized` | `UNAUTHORIZED` | Missing, expired, or invalid JWT access token |
| `403 Forbidden` | `FORBIDDEN` | Missing active consent for clinical access, or caller lacks required role |
| `404 Not Found` | `NOT_FOUND` | Target practitioner or organization does not exist, or consent ID not found |
| `409 Conflict` | `CONFLICT` | Duplicate active consent already exists with overlapping scope |
| `429 Too Many Requests` | `THROTTLED` | Exceeded rate limit (10 requests/minute on grant/withdraw) |
| `503 Service Unavailable` | `SERVICE_UNAVAILABLE` | Feature flag disabled for maintenance |
| `500 Server Error` | `INTERNAL_SERVER_ERROR` | Unexpected database exception |


