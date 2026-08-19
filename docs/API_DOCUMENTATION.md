# mySeha API & Authentication Documentation

Complete API specification for the **mySeha** Personal Health Record (PHR) authentication module.

---

## 📁 Project Architecture & Folder Layout

All codebase organizational modules live strictly inside the `src/` directory:

```
mySehaBackend/
├── docs/
│   └── API_DOCUMENTATION.md        # API & Endpoint Documentation (This File)
├── migrations/                     # node-pg-migrate SQL/JS files
│   ├── 1700000000000_create_users.js
│   └── 1700000000001_create_refresh_tokens.js
├── scripts/
│   ├── run_migrations.js           # Database migration runner script
│   └── test_auth.js                # Integration test runner script
├── src/
│   ├── db/
│   │   └── pool.js                 # PostgreSQL connection pool (pg)
│   ├── validators/
│   │   └── authValidator.js        # Input validation logic
│   ├── middleware/
│   │   └── auth.js                 # JWT Authentication middleware
│   ├── services/
│   │   └── authService.js          # Password hashing, JWT & DB logic
│   ├── controllers/
│   │   └── authController.js       # HTTP controllers
│   ├── routes/
│   │   └── auth.js                 # Express Auth Router
│   ├── app.ts                      # Express app setup & route mounting
│   └── index.ts                    # Server entrypoint
├── .env.example                    # Template environment variables
├── package.json
└── tsconfig.json
```

---

## 🗄️ Database Schema Summary

### `users` Table

| Field | Type | Constraint / Default | Description |
|---|---|---|---|
| `id` | UUID | Primary Key, `gen_random_uuid()` | Account identifier |
| `patient_id` | UUID | FK → `patients(id)`, Nullable | Linked clinical FHIR `Patient` resource |
| `phone` | VARCHAR(255) | UNIQUE, NOT NULL | Primary login & OTP phone number |
| `email` | VARCHAR(255) | NOT NULL | User contact email |
| `password_hash` | VARCHAR(255) | NOT NULL | One-way bcrypt password hash (Salt rounds: 10-12) |
| `otp_verified` | BOOLEAN | NOT NULL, Default: `false` | Status of phone/email OTP verification |
| `last_login_at` | TIMESTAMP | Nullable | Timestamp of last successful login |
| `created_at` | TIMESTAMP | NOT NULL, Default: `CURRENT_TIMESTAMP` | Account creation timestamp |

---

## 🔑 Authentication Security Specifications

- **Access Token**: JWT signed with `JWT_SECRET`, Expiry: **15 minutes**.
  - Payload: `{ "userId": "<UUID>", "patientId": "<UUID|null>" }`
- **Refresh Token**: JWT signed with `JWT_REFRESH_SECRET`, Expiry: **30 days**.
  - Payload: `{ "userId": "<UUID>" }`
- **Password Hashing**: `bcrypt` (10-12 salt rounds). `password_hash` is never logged or returned in responses.
- **Token Revocation**: Refresh tokens are registered in `refresh_tokens` DB table. Calling `/auth/logout` revokes the token server-side.

---

## 🚀 API Endpoint Reference

---

### 1. Flow 1 — App-First Registration

Registers a new user account before a clinical patient record exists. Sets `patient_id = NULL` and `otp_verified = false`.

- **HTTP Method**: `POST`
- **Endpoint Path**: `/auth/register` (Alias: `/auth/signup`)
- **Authentication**: None required

#### Request Headers
```http
Content-Type: application/json
```

#### Request Body
```json
{
  "phone": "+15551234567",
  "email": "jane.doe@example.com",
  "password": "SecurePassword123!"
}
```

#### Request Validation Rules
- `phone`: Required, E.164 international format (`+` optional, 8–15 digits).
- `email`: Required, valid RFC 5322 email syntax.
- `password`: Required, minimum 8 characters, must contain both letters and numbers.

#### Success Response (`201 Created`)
```json
{
  "message": "Registration successful. OTP verification required.",
  "user": {
    "id": "655f8c54-c7b6-4628-8b09-8943afc924ef",
    "patientId": null,
    "phone": "+15551234567",
    "email": "jane.doe@example.com",
    "otpVerified": false,
    "lastLoginAt": null,
    "createdAt": "2026-08-19T01:05:26.384Z"
  },
  "otpInfo": "OTP sent to registered phone number. Default stub code is 123456 for testing."
}
```

#### Error Responses
- **`400 Bad Request`** (Validation Failure):
  ```json
  {
    "error": "Validation failed",
    "details": [
      "Phone number must be a valid international format (e.g., +1234567890 or 10-15 digits).",
      "Password must contain both letters and numbers."
    ]
  }
  ```
- **`409 Conflict`** (Phone already registered):
  ```json
  {
    "error": "Phone number already registered"
  }
  ```

---

### 2. Flow 3 — OTP Verification

Verifies phone/email OTP and updates `users.otp_verified = true`.

- **HTTP Method**: `POST`
- **Endpoint Path**: `/auth/verify-otp`
- **Authentication**: None required

#### Request Body
```json
{
  "phone": "+15551234567",
  "code": "123456"
}
```

#### Success Response (`200 OK`)
```json
{
  "message": "OTP verified successfully",
  "otpVerified": true,
  "user": {
    "id": "655f8c54-c7b6-4628-8b09-8943afc924ef",
    "patientId": null,
    "phone": "+15551234567",
    "email": "jane.doe@example.com",
    "otpVerified": true,
    "lastLoginAt": null,
    "createdAt": "2026-08-19T01:05:26.384Z"
  }
}
```

#### Error Responses
- **`400 Bad Request`** (Invalid OTP Code):
  ```json
  {
    "error": "Invalid OTP code"
  }
  ```
- **`404 Not Found`** (User not found):
  ```json
  {
    "error": "User not found"
  }
  ```

---

### 3. Flow 2 — Hospital-First Patient Linking (Stub)

Links an existing user account (`userId`) to a clinical FHIR `Patient` record (`patientId`).

- **HTTP Method**: `POST`
- **Endpoint Path**: `/auth/link-patient`
- **Authentication**: None required (or Admin/Internal)

#### Request Body
```json
{
  "userId": "655f8c54-c7b6-4628-8b09-8943afc924ef",
  "patientId": "ff86d974-0759-4c07-9c45-4395deb86e52"
}
```

#### Success Response (`200 OK`)
```json
{
  "message": "Patient record linked successfully",
  "user": {
    "id": "655f8c54-c7b6-4628-8b09-8943afc924ef",
    "patientId": "ff86d974-0759-4c07-9c45-4395deb86e52",
    "phone": "+15551234567",
    "email": "jane.doe@example.com",
    "otpVerified": true,
    "lastLoginAt": null,
    "createdAt": "2026-08-19T01:05:26.384Z"
  }
}
```

#### Error Responses
- **`404 Not Found`** (Patient or User record not found):
  ```json
  {
    "error": "Patient record not found"
  }
  ```

---

### 4. Flow 4 — User Login

Authenticates user via `phone` and `password`. Updates `last_login_at` and returns an Access Token + Refresh Token pair.

- **HTTP Method**: `POST`
- **Endpoint Path**: `/auth/login`
- **Authentication**: None required

#### Request Body
```json
{
  "phone": "+15551234567",
  "password": "SecurePassword123!"
}
```

#### Success Response (`200 OK`)
```json
{
  "message": "Login successful",
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "user": {
    "id": "655f8c54-c7b6-4628-8b09-8943afc924ef",
    "patientId": "ff86d974-0759-4c07-9c45-4395deb86e52",
    "phone": "+15551234567",
    "email": "jane.doe@example.com",
    "otpVerified": true,
    "lastLoginAt": "2026-08-19T06:05:50.181Z",
    "createdAt": "2026-08-19T01:05:26.384Z"
  }
}
```

#### Error Responses
- **`401 Unauthorized`** (Invalid phone or password — generic for security):
  ```json
  {
    "error": "Invalid credentials"
  }
  ```

---

### 5. Access Token Refresh

Exchanges a valid, non-revoked refresh token for a brand new 15-minute access token.

- **HTTP Method**: `POST`
- **Endpoint Path**: `/auth/refresh`
- **Authentication**: None required

#### Request Body
```json
{
  "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
}
```

#### Success Response (`200 OK`)
```json
{
  "message": "Token refreshed successfully",
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJ1c2VySWQiOiI2NTVmOGM1NC..."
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

### 6. Flow 5 — User Logout

Revokes the refresh token in the database to prevent further access token generation.

- **HTTP Method**: `POST`
- **Endpoint Path**: `/auth/logout`
- **Authentication**: Optional Bearer token or token body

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

### 7. Protected User Profile (`GET /auth/me`)

Demonstration of a protected route using the `authenticateToken` middleware.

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
    "id": "655f8c54-c7b6-4628-8b09-8943afc924ef",
    "patientId": "ff86d974-0759-4c07-9c45-4395deb86e52",
    "phone": "+15551234567",
    "email": "jane.doe@example.com",
    "otpVerified": true,
    "lastLoginAt": "2026-08-19T06:05:50.181Z",
    "createdAt": "2026-08-19T01:05:26.384Z"
  }
}
```

#### Error Responses
- **`401 Unauthorized`** (Missing or invalid access token):
  ```json
  {
    "error": "Invalid or expired token"
  }
  ```
