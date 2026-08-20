# mySeha API & Authentication Documentation

Complete technical specification and API documentation for **mySeha**, a Personal Health Record (PHR) application, focusing on Node.js/Express authentication, PostgreSQL storage, and HL7 FHIR R4 CNIC-based patient matching.

---

## 📁 Project Architecture & Folder Layout

All application source code resides inside `src/`, with migrations in `migrations/` and test/management scripts in `scripts/`:

```
mySehaBackend/
├── docs/
│   └── API_DOCUMENTATION.md        # API & Architecture Documentation (This File)
├── migrations/                     # node-pg-migrate JavaScript migration files
│   ├── 1700000000000_create_patients.js
│   ├── 1700000000001_create_users.js
│   ├── 1700000000002_create_refresh_tokens.js
│   └── 1700000000003_create_patient_fhir_links.js
├── scripts/
│   ├── run_migrations.js           # Migration runner script
│   └── test_auth.js                # Integration test runner script for all routes
├── src/
│   ├── db/
│   │   └── pool.js                 # PostgreSQL connection pool (pg) reading DATABASE_URL
│   ├── validators/
│   │   └── authValidator.js        # Input validation rules for auth endpoints
│   ├── middleware/
│   │   └── auth.js                 # JWT access token authentication middleware
│   ├── services/
│   │   ├── fhirClient.js           # HAPI FHIR R4 API client & CNIC matching logic
│   │   └── authService.js          # Auth business logic, bcrypt hashing & JWT tokens
│   ├── controllers/
│   │   └── authController.js       # Express HTTP endpoint handlers
│   ├── routes/
│   │   └── auth.js                 # Express router mounting auth endpoints
│   ├── app.ts                      # Express app initialization & route registration
│   └── index.ts                    # Application entry point & server start
├── .env.example                    # Template environment variables (placeholders only)
├── package.json
└── tsconfig.json
```

---

## 🗄️ Database Schema Specification

### 1. `patients` Table (HL7 FHIR R4 Verified Schema)

Stores patient clinical demographic identity. Compliant with HL7 FHIR R4 `Patient` resource standard.

```sql
CREATE TABLE patients (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  app_patient_id UUID UNIQUE NOT NULL DEFAULT gen_random_uuid(),
  national_id VARCHAR(20) UNIQUE NOT NULL,
  fhir_id VARCHAR,
  first_name VARCHAR,
  last_name VARCHAR,
  date_of_birth DATE,
  gender VARCHAR(10),
  phone VARCHAR(20),
  email VARCHAR,
  address TEXT,
  registration_type VARCHAR CHECK (registration_type IN ('app_only', 'hospital_linked')),
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_patients_national_id ON patients(national_id);
CREATE INDEX idx_patients_fhir_id ON patients(fhir_id);
```

| Field | Type | Constraints / Defaults | Description |
|---|---|---|---|
| `id` | UUID | Primary Key, `gen_random_uuid()` | Internal database primary key |
| `app_patient_id` | UUID | UNIQUE, NOT NULL, `gen_random_uuid()` | mySeha's permanent, unified MRN identity |
| `national_id` | VARCHAR(20) | UNIQUE, NOT NULL | Patient CNIC used for FHIR matching |
| `fhir_id` | VARCHAR | Nullable | Primary matched FHIR `Patient` resource ID |
| `first_name` | VARCHAR | Nullable | Patient given name |
| `last_name` | VARCHAR | Nullable | Patient family name |
| `date_of_birth` | DATE | Nullable | Birth date (YYYY-MM-DD) |
| `gender` | VARCHAR(10) | Nullable | Administrative gender (`male`, `female`, etc.) |
| `phone` | VARCHAR(20) | Nullable | Patient phone number |
| `email` | VARCHAR | Nullable | Patient email address |
| `address` | TEXT | Nullable | Physical address |
| `registration_type` | VARCHAR | `CHECK ('app_only', 'hospital_linked')` | Flow type: `app_only` or `hospital_linked` |
| `created_at` | TIMESTAMP | NOT NULL, `NOW()` | Record creation timestamp |
| `updated_at` | TIMESTAMP | NOT NULL, `NOW()` | Record update timestamp |

---

### 2. `users` Table (Normalized 3NF Login & Auth Schema)

Stores authentication credentials and account state. Isolated from direct FHIR dependency.

```sql
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID REFERENCES patients(id) ON DELETE SET NULL,
  phone VARCHAR(20) UNIQUE NOT NULL,
  email VARCHAR UNIQUE,
  password_hash VARCHAR NOT NULL,
  phone_verified BOOLEAN NOT NULL DEFAULT false,
  phone_verified_at TIMESTAMP,
  email_verified BOOLEAN NOT NULL DEFAULT false,
  email_verified_at TIMESTAMP,
  biometric_enabled BOOLEAN NOT NULL DEFAULT false,
  two_factor_enabled BOOLEAN NOT NULL DEFAULT false,
  last_login_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_users_patient_id ON users(patient_id);
```

---

### 3. `refresh_tokens` Table (Token Revocation & Management)

Enforces server-side JWT refresh token tracking and revocation.

```sql
CREATE TABLE refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR NOT NULL,
  device_info TEXT,
  expires_at TIMESTAMP NOT NULL,
  revoked BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_refresh_tokens_user_id ON refresh_tokens(user_id);
CREATE INDEX idx_refresh_tokens_token_hash ON refresh_tokens(token_hash);
```

---

### 4. `patient_fhir_links` Table (Multi-Hospital MPI Case C Storage)

Preserves linked FHIR `Patient` resource pointers when a CNIC matches across multiple hospital systems.

```sql
CREATE TABLE patient_fhir_links (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id UUID NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  fhir_id VARCHAR NOT NULL,
  source_updated_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_patient_fhir_links_patient_id ON patient_fhir_links(patient_id);
```

---

## 🏥 CNIC-based FHIR Matching Logic (Registration)

When a user registers with their CNIC (`national_id`), `src/services/fhirClient.js` executes the following matching flow against HAPI FHIR:

1. Query FHIR Server: `GET /fhir/Patient?identifier=<CNIC>`
2. **Case A — 0 Results (Flow 1, `app_only`)**:
   - Creates a new `Patient` resource on FHIR via `POST /fhir/Patient` using signup details.
   - Inserts a `patients` row with returned `fhir_id` and `registration_type = 'app_only'`.
3. **Case B — 1 Result (Flow 2, `hospital_linked`)**:
   - Inserts a `patients` row using demographics from the matched FHIR resource.
   - Sets `registration_type = 'hospital_linked'`.
4. **Case C — >1 Results (MPI Scenario, Flow 2, `hospital_linked`)**:
   - Sorts matched resources by FHIR `meta.lastUpdated` descending (newest first).
   - Sets the newest resource's `id` as `patients.fhir_id`.
   - Merges non-conflicting demographics across all matched FHIR records into the single `patients` row.
   - Stores all matched `fhir_id` pointers in `patient_fhir_links`.
   - Sets `registration_type = 'hospital_linked'`.
5. Creates the `users` row pointing `patient_id` to the resolved `patients.id`.

> [!NOTE]
> On login (`POST /auth/login`), FHIR re-matching is **NOT** executed. `users.patient_id` remains stable after registration.

---

## 🔑 Authentication Security Specifications

- **Access Token**: JWT signed with `JWT_SECRET`, Expiry: **15 minutes**.
  - Payload: `{ "userId": "<UUID>", "patientId": "<UUID>" }`
- **Refresh Token**: JWT signed with `JWT_REFRESH_SECRET`, Expiry: **30 days**.
  - Payload: `{ "userId": "<UUID>" }`
- **Password Hashing**: `bcrypt` (10-12 salt rounds). `password_hash` is never returned or logged.
- **Generic Security Errors**: Invalid login attempts return generic `"Invalid phone number or password"` error (HTTP 401).

---

## 🚀 API Endpoint Reference

---

### 0. Health Check (`GET /`)

- **HTTP Method**: `GET`
- **Endpoint Path**: `/`
- **Authentication**: None

#### Success Response (`200 OK`)
```text
The Project Health is Healthy
```

---

### 1. User Registration (`POST /auth/register`)

Registers a user account and resolves/links their clinical patient record via CNIC FHIR matching.

- **HTTP Method**: `POST`
- **Endpoint Path**: `/auth/register`
- **Authentication**: None

#### Request Headers
```http
Content-Type: application/json
```

#### Request Body
```json
{
  "phone": "+923001234567",
  "email": "jane.doe@example.com",
  "password": "Password123!",
  "cnic": "35202-1234567-1",
  "firstName": "Jane",
  "lastName": "Doe",
  "dateOfBirth": "1995-05-15",
  "gender": "female",
  "address": "123 Health Ave, Lahore"
}
```

#### Request Validation Rules
- `phone`: Required, international format (8–15 digits).
- `email`: Required, valid email address syntax.
- `password`: Required, minimum 8 characters, must contain letters and numbers.
- `cnic`: Required, valid CNIC format (13 digits or hyphenated `12345-1234567-1`).
- `dateOfBirth`: Optional date string (YYYY-MM-DD).
- `gender`: Optional administrative gender (`male`, `female`, `other`, `unknown`).

#### Success Response (`201 Created`)
```json
{
  "userId": "c6782dde-15b4-4184-806e-4b776514b48e",
  "patientId": "258d9d46-7a05-40ba-a119-d01d8d48fe9d",
  "registrationType": "app_only"
}
```

#### Error Responses
- **`400 Bad Request`** (Validation Failure):
  ```json
  {
    "error": "Validation failed",
    "details": [
      "Phone number must be a valid international format (e.g., +923001234567 or 10-15 digits).",
      "CNIC (national_id) is required in valid format."
    ]
  }
  ```
- **`409 Conflict`** (Phone, Email, or CNIC already registered):
  ```json
  {
    "error": "Phone number or email is already registered"
  }
  ```

---

### 2. Verify OTP (`POST /auth/verify-otp`)

Verifies phone or email OTP code and updates verification flags.

- **HTTP Method**: `POST`
- **Endpoint Path**: `/auth/verify-otp`
- **Authentication**: None

#### Request Body
```json
{
  "userId": "c6782dde-15b4-4184-806e-4b776514b48e",
  "code": "123456",
  "channel": "phone"
}
```

#### Success Response (`200 OK`)
```json
{
  "message": "OTP verified successfully",
  "user": {
    "id": "c6782dde-15b4-4184-806e-4b776514b48e",
    "patientId": "258d9d46-7a05-40ba-a119-d01d8d48fe9d",
    "phone": "+923001234567",
    "email": "jane.doe@example.com",
    "phoneVerified": true,
    "phoneVerifiedAt": "2026-08-20T01:57:13.950Z",
    "emailVerified": false,
    "emailVerifiedAt": null,
    "biometricEnabled": false,
    "twoFactorEnabled": false,
    "lastLoginAt": null,
    "createdAt": "2026-08-20T01:50:00.000Z"
  }
}
```

---

### 3. User Login (`POST /auth/login`)

Authenticates user via `phone` and `password`. Updates `last_login_at` and issues access + refresh JWT tokens.

- **HTTP Method**: `POST`
- **Endpoint Path**: `/auth/login`
- **Authentication**: None

#### Request Body
```json
{
  "phone": "+923001234567",
  "password": "Password123!"
}
```

#### Success Response (`200 OK`)
```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "expiresIn": 900,
  "user": {
    "id": "c6782dde-15b4-4184-806e-4b776514b48e",
    "patientId": "258d9d46-7a05-40ba-a119-d01d8d48fe9d",
    "phone": "+923001234567",
    "email": "jane.doe@example.com",
    "phoneVerified": true,
    "phoneVerifiedAt": "2026-08-20T01:57:13.950Z",
    "emailVerified": false,
    "emailVerifiedAt": null,
    "biometricEnabled": false,
    "twoFactorEnabled": false,
    "lastLoginAt": "2026-08-20T01:57:15.000Z",
    "createdAt": "2026-08-20T01:50:00.000Z"
  }
}
```

#### Error Responses
- **`401 Unauthorized`** (Invalid credentials — generic for security):
  ```json
  {
    "error": "Invalid phone number or password"
  }
  ```

---

### 4. Refresh Access Token (`POST /auth/refresh`)

Exchanges a valid refresh token for a new 15-minute access token. Checks database revocation status.

- **HTTP Method**: `POST`
- **Endpoint Path**: `/auth/refresh`
- **Authentication**: None

#### Request Body
```json
{
  "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

#### Success Response (`200 OK`)
```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "expiresIn": 900
}
```

#### Error Responses
- **`401 Unauthorized`** (Revoked or expired refresh token):
  ```json
  {
    "error": "Invalid or revoked refresh token"
  }
  ```

---

### 5. User Logout (`POST /auth/logout`)

Revokes the refresh token in `refresh_tokens` database table.

- **HTTP Method**: `POST`
- **Endpoint Path**: `/auth/logout`
- **Authentication**: None

#### Request Body
```json
{
  "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

#### Success Response (`200 OK`)
```json
{
  "message": "Logged out successfully"
}
```

---

### 6. Get Current User Profile (`GET /auth/me`)

Protected route retrieving the authenticated user's profile details.

- **HTTP Method**: `GET`
- **Endpoint Path**: `/auth/me`
- **Authentication**: Required (`Authorization: Bearer <accessToken>`)

#### Request Headers
```http
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

#### Success Response (`200 OK`)
```json
{
  "user": {
    "id": "c6782dde-15b4-4184-806e-4b776514b48e",
    "patientId": "258d9d46-7a05-40ba-a119-d01d8d48fe9d",
    "phone": "+923001234567",
    "email": "jane.doe@example.com",
    "phoneVerified": true,
    "phoneVerifiedAt": "2026-08-20T01:57:13.950Z",
    "emailVerified": false,
    "emailVerifiedAt": null,
    "biometricEnabled": false,
    "twoFactorEnabled": false,
    "lastLoginAt": "2026-08-20T01:57:15.000Z",
    "createdAt": "2026-08-20T01:50:00.000Z"
  }
}
```

---

## 🧪 Testing

To execute all integration tests covering all HTTP routes, FHIR matching cases (A, B, C), OTP verification, JWT login/refresh, and token revocation:

```bash
node scripts/test_auth.js
```
