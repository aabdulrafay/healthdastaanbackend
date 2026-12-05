> ARCHIVED on 2026-12-05 – replaced by docs/03-api/guides/PHR.md and docs/03-api/guides/SHARED.md. Kept for history; do not use for development.

# HealthDastaan — Personal Health Record (PHR) API Documentation

Comprehensive developer reference for all Personal Health Record (PHR) APIs in the HealthDastaan Backend. This clinical subsystem follows **FHIR R4 (Fast Healthcare Interoperability Resources)** principles, **Strict 4-Tier Layering** (Controller → Service → Repository → Prisma), **Database Row-Level Security (RLS)**, and **Zero Client Trust** verification.

---

## 1. General Information

- **Base URL (Local Development)**: `http://localhost:3000/v1`
- **Swagger Interactive Docs**: `http://localhost:3000/v1/docs`
- **Content-Type**: `application/json` (except Document Upload which uses `multipart/form-data`)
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

### Zero Client Trust & Security Architecture
1. **Server-Side Patient Scoping**: Clients cannot pass arbitrary `patientId` parameters in clinical mutations or queries. The backend extracts `user.patientId` directly from the validated JWT session or resolves the user's active patient record server-side.
2. **PostgreSQL RLS Parameterization**: Every database query executes through `PrismaService.withContext(ctx, tx => ...)` setting `app.current_patient_id`, `app.current_practitioner_id`, `app.user_id`, and `app.current_org_id` in database session variables.
3. **Zero-Trust Consent Enforcement (ADR-023)**: When a practitioner or healthcare organization accesses clinical records, `PhrService` invokes `ConsentService.hasActiveConsent()` gating encounters, vitals, conditions, medications, allergies, and documents. If active consent is missing or expired, the request fails with `403 Forbidden`.
4. **Defense-in-Depth ID Scoping**: Every individual record fetch (`GET /:id`) and update (`PATCH /:id`) verifies caller authorization and consent before returning clinical data, guaranteeing cross-tenant isolation.
5. **Clinical Document Security (ADR-BE-007)**: Multipart uploads enforce binary magic bytes sniffing, 5MB size limit, unconditional SVG rejection (stored XSS prevention), and SHA-256 cryptographic checksum calculation.

---

## 2. API Summary Table

| # | Method | Endpoint | Auth Required | Description |
|---|---|---|---|---|
| 1 | `GET` | `/v1/phr/me` | ✅ Bearer | Retrieve authenticated patient's profile & identifiers |
| 2 | `PATCH` | `/v1/phr/me` | ✅ Bearer | Update patient demographics (gender, bloodType, etc.) |
| 3 | `POST` | `/v1/phr/me/identifiers` | ✅ Bearer | Register national identity credential (CNIC AES-256-GCM encryption & HMAC indexing) |
| 4 | `GET` | `/v1/phr/me/identifiers` | ✅ Bearer | List all patient identifiers |
| 5 | `POST` | `/v1/phr/encounters` | ✅ Bearer | Record new clinical encounter / visit |
| 6 | `GET` | `/v1/phr/encounters` | ✅ Bearer | List clinical encounters (paginated & filtered) |
| 7 | `GET` | `/v1/phr/encounters/:id` | ✅ Bearer | Get single encounter details with nested clinical records |
| 8 | `PATCH` | `/v1/phr/encounters/:id` | ✅ Bearer | Update encounter status or closing period |
| 9 | `POST` | `/v1/phr/observations` | ✅ Bearer | Log vitals or laboratory observation |
| 10 | `GET` | `/v1/phr/observations` | ✅ Bearer | List observations (filtered by category, code, date) |
| 11 | `GET` | `/v1/phr/observations/:id` | ✅ Bearer | Retrieve single observation by UUID |
| 12 | `PATCH` | `/v1/phr/observations/:id` | ✅ Bearer | Update observation or soft delete (`isActive: false`) |
| 13 | `POST` | `/v1/phr/conditions` | ✅ Bearer | Record health condition / diagnosis |
| 14 | `GET` | `/v1/phr/conditions` | ✅ Bearer | List conditions (filter by clinical/verification status) |
| 15 | `GET` | `/v1/phr/conditions/:id` | ✅ Bearer | Retrieve single condition record |
| 16 | `PATCH` | `/v1/phr/conditions/:id` | ✅ Bearer | Update condition clinical status or abatement date |
| 17 | `POST` | `/v1/phr/medication-requests` | ✅ Bearer | Log prescribed medication order |
| 18 | `GET` | `/v1/phr/medication-requests` | ✅ Bearer | List prescribed medications |
| 19 | `GET` | `/v1/phr/medication-requests/:id` | ✅ Bearer | Retrieve single prescription record |
| 20 | `PATCH` | `/v1/phr/medication-requests/:id` | ✅ Bearer | Update prescription status (active, completed, stopped) |
| 21 | `POST` | `/v1/phr/medication-statements`| ✅ Bearer | Log patient-reported over-the-counter or herbal drug |
| 22 | `GET` | `/v1/phr/medication-statements` | ✅ Bearer | List patient-reported medications |
| 23 | `GET` | `/v1/phr/medication-statements/:id`| ✅ Bearer | Retrieve single medication statement |
| 24 | `PATCH` | `/v1/phr/medication-statements/:id`| ✅ Bearer | Update medication statement |
| 25 | `POST` | `/v1/phr/allergies` | ✅ Bearer | Record allergy intolerance |
| 26 | `GET` | `/v1/phr/allergies` | ✅ Bearer | List allergy intolerances |
| 27 | `GET` | `/v1/phr/allergies/:id` | ✅ Bearer | Retrieve single allergy record |
| 28 | `PATCH` | `/v1/phr/allergies/:id` | ✅ Bearer | Update allergy clinical status (active, resolved) |
| 29 | `POST` | `/v1/phr/documents` | ✅ Bearer | Upload clinical report (PDF/JPEG/PNG) to Cloudflare R2 |
| 30 | `GET` | `/v1/phr/documents` | ✅ Bearer | List document references |
| 31 | `GET` | `/v1/phr/documents/:id` | ✅ Bearer | Get single document metadata |
| 32 | `PATCH` | `/v1/phr/documents/:id` | ✅ Bearer | Update description or supersede document reference |

---

## 3. Endpoints Reference

---

### 1. Patient Profile

#### `GET /v1/phr/me`
Retrieves the demographic profile and national identifiers of the authenticated patient.

- **Method**: `GET`
- **Path**: `/v1/phr/me`
- **Headers**: `Authorization: Bearer <token>`
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": {
    "id": "a0000000-0000-4000-8000-000000000001",
    "userId": "u0000000-0000-4000-8000-000000000001",
    "givenName": "Ayesha",
    "familyName": "Khan",
    "dob": "1996-04-12T00:00:00.000Z",
    "gender": "female",
    "bloodType": "O+",
    "identifiers": [
      {
        "id": "i0000000-0000-4000-8000-000000000001",
        "idType": "cnic",
        "system": "PK-CNIC",
        "value": "42101-*******-1",
        "maskedValue": "42101-*******-1"
      }
    ]
  },
  "requestId": "9c8a14b0-35be-4234-a212-07a827ba046c"
}
```

#### `PATCH /v1/phr/me`
Updates editable demographic fields.

- **Method**: `PATCH`
- **Path**: `/v1/phr/me`
- **Request Body**:
```json
{
  "bloodType": "A+",
  "familyName": "Khan-Siddiqui"
}
```
- **Response `200 OK`**: Returns updated patient record.

#### `POST /v1/phr/me/identifiers`
Registers an identity credential. If `idType` is `cnic` (or legacy `cnic_hash`), raw 13-digit CNIC is encrypted using AES-256-GCM with a unique 12-byte nonce, and indexed using deterministic HMAC-SHA256 for duplicate detection. Returned values in profile and listings are automatically masked.

- **Method**: `POST`
- **Path**: `/v1/phr/me/identifiers`
- **Request Body**:
```json
{
  "idType": "cnic",
  "system": "PK-CNIC",
  "value": "42201-1234567-1"
}
```
- **Response `201 Created`**: Returns created identifier record with masked value.

#### `GET /v1/phr/me/identifiers`
Lists all identifiers registered to the current patient profile.

---

### 2. Clinical Encounters

#### `POST /v1/phr/encounters`
Creates an ambulatory, virtual, emergency, or inpatient encounter. PeriodEnd cannot precede periodStart.

- **Method**: `POST`
- **Path**: `/v1/phr/encounters`
- **Request Body**:
```json
{
  "status": "in_progress",
  "encounterClass": "ambulatory",
  "reason": "Routine cardiovascular assessment",
  "periodStart": "2026-11-12T09:00:00.000Z"
}
```
- **Response `201 Created`**: Returns created encounter object.

#### `GET /v1/phr/encounters`
Lists encounters with pagination and date filtering.

- **Query Parameters**:
  - `page`: default `1`
  - `limit`: default `20` (max `100`)
  - `status`: optional `in_progress | finished | cancelled`
  - `startDate`: optional ISO 8601
  - `endDate`: optional ISO 8601
- **Response `200 OK`**:
```json
{
  "success": true,
  "data": [
    {
      "id": "e0000000-0000-4000-8000-000000000001",
      "status": "in_progress",
      "encounterClass": "ambulatory",
      "periodStart": "2026-11-12T09:00:00.000Z",
      "_count": { "observations": 2, "conditions": 1 }
    }
  ],
  "meta": { "page": 1, "limit": 20, "total": 1, "totalPages": 1 },
  "requestId": "9c8a14b0-35be-4234-a212-07a827ba046c"
}
```

#### `GET /v1/phr/encounters/:id`
Retrieves single encounter along with up to 10 recent observations, conditions, and medication requests recorded during that encounter.

#### `PATCH /v1/phr/encounters/:id`
Updates encounter status (e.g. `finished`), `periodEnd`, or `reason`.

---

### 3. Observations (Vitals & Labs)

#### `POST /v1/phr/observations`
Creates a clinical observation. Must provide at least one finding: `valueNumeric`, `valueString`, or `components`.

- **Method**: `POST`
- **Path**: `/v1/phr/observations`
- **Request Body (Numeric Vital)**:
```json
{
  "category": "vital_signs",
  "code": "8867-4",
  "codeDisplay": "Heart rate",
  "valueNumeric": 74,
  "unit": "beats/minute",
  "effectiveTime": "2026-11-12T08:30:00.000Z"
}
```
- **Request Body (Component Observation e.g. Blood Pressure)**:
```json
{
  "category": "vital_signs",
  "code": "85354-9",
  "codeDisplay": "Blood pressure systolic & diastolic",
  "components": [
    { "code": "8480-6", "display": "Systolic", "value": 120, "unit": "mmHg" },
    { "code": "8462-4", "display": "Diastolic", "value": 80, "unit": "mmHg" }
  ]
}
```
- **Response `201 Created`**: Returns created observation.

#### `GET /v1/phr/observations`
Lists observations.
- **Query Parameters**: `category`, `code`, `startDate`, `endDate`, `page`, `limit`.

#### `PATCH /v1/phr/observations/:id`
Updates observation or performs clinical soft-delete:
```json
{
  "isActive": false
}
```

---

### 4. Conditions (Diagnoses & Problems)

#### `POST /v1/phr/conditions`
- **Request Body**:
```json
{
  "code": "73211009",
  "codeDisplay": "Diabetes mellitus",
  "clinicalStatus": "active",
  "verificationStatus": "confirmed",
  "onsetDate": "2023-01-15"
}
```

#### `PATCH /v1/phr/conditions/:id`
- **Request Body**:
```json
{
  "clinicalStatus": "remission",
  "abatementDate": "2026-11-10"
}
```

---

### 5. Medication Requests (Prescriptions)

#### `POST /v1/phr/medication-requests`
- **Request Body**:
```json
{
  "code": "316049",
  "codeDisplay": "Metformin 500mg Oral Tablet",
  "dosageText": "Take 1 tablet twice daily with meals",
  "status": "active",
  "authoredOn": "2026-11-01T00:00:00.000Z"
}
```

#### `PATCH /v1/phr/medication-requests/:id`
- **Request Body**:
```json
{
  "status": "completed"
}
```

---

### 6. Medication Statements (Patient-Reported)

#### `POST /v1/phr/medication-statements`
- **Request Body**:
```json
{
  "code": "panadol",
  "codeDisplay": "Paracetamol 500mg",
  "dosageText": "1 tablet as needed for headache",
  "status": "active",
  "informationSource": "patient"
}
```

---

### 7. Allergy Intolerances

#### `POST /v1/phr/allergies`
- **Request Body**:
```json
{
  "substanceCode": "91936005",
  "substanceDisplay": "Penicillin allergy",
  "clinicalStatus": "active",
  "severity": "severe",
  "reaction": "Skin rash, facial edema, wheezing"
}
```

#### `PATCH /v1/phr/allergies/:id`
- **Request Body**:
```json
{
  "clinicalStatus": "resolved"
}
```

---

### 8. Document References & Upload

#### `POST /v1/phr/documents`
Uploads a clinical report or diagnostic image.
- **Method**: `POST`
- **Path**: `/v1/phr/documents`
- **Content-Type**: `multipart/form-data`
- **Multipart Form Fields**:
  - `file`: Binary file (PDF, JPEG, PNG). Max 5MB. Must match binary magic bytes (`%PDF`, `FF D8 FF`, `89 50 4E 47`).
  - `docType`: `lab_report | prescription | imaging_report | discharge_summary | referral_letter | clinical_note | vaccination_card | insurance_card | other`
  - `description`: optional string description
  - `encounterId`: optional encounter UUID
- **Response `201 Created`**:
```json
{
  "success": true,
  "data": {
    "id": "d0000000-0000-4000-8000-000000000001",
    "patientId": "a0000000-0000-4000-8000-000000000001",
    "docType": "lab_report",
    "status": "current",
    "fileName": "cbc_report.pdf",
    "contentType": "application/pdf",
    "sizeBytes": 204850,
    "checksumSha256": "f675fcb04b4ed088d8d43d423f63c0d9dd90c9979627ea0ba65097320fbe1104",
    "uploadedAt": "2026-11-12T00:25:00.000Z"
  },
  "requestId": "9c8a14b0-35be-4234-a212-07a827ba046c"
}
```

#### `PATCH /v1/phr/documents/:id`
Updates document reference metadata or supersedes a document:
```json
{
  "status": "superseded",
  "description": "Superseded by updated lab panel from reference hospital"
}
```

---

## 4. Error Responses

All endpoints adhere to the standard JSON error envelope:

```json
{
  "statusCode": 400,
  "errorCode": "BAD_REQUEST",
  "message": "Observation must specify at least one finding: valueNumeric, valueString, or components",
  "path": "/v1/phr/observations",
  "method": "POST",
  "requestId": "505e90ac-932a-4261-b2ab-46fc0e881344"
}
```

| HTTP Status | Error Code | Typical Cause |
|---|---|---|
| `400 Bad Request` | `BAD_REQUEST` | Validation error, periodEnd before periodStart, SVG file uploaded, or missing observation value |
| `401 Unauthorized`| `UNAUTHORIZED` | Missing, expired, or invalid Bearer JWT token |
| `403 Forbidden`   | `FORBIDDEN` | User account is blocked, suspended, or unverified |
| `404 Not Found`   | `NOT_FOUND` | Record does not exist or belongs to another patient (RLS isolation) |
| `500 Server Error`| `INTERNAL_SERVER_ERROR` | Unhandled database or storage exception (sanitized in production) |

