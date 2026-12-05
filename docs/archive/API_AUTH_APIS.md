> ARCHIVED on 2026-12-05 – replaced by docs/03-api/guides/AUTH.md and docs/01-requirements/AUTH_FLOWS.md. Kept for history; do not use for development.

# HealthDastaan — Authentication API Documentation

Complete developer reference for all Authentication APIs in the HealthDastaan Backend. This API is designed to work seamlessly with both **Web (Next.js)** and **Mobile (Flutter)** clients.

---

## 1. General Information

- **Base URL (Local Development)**: `http://localhost:3000/v1`
- **Swagger Interactive Docs**: `http://localhost:3000/v1/docs`
- **Content-Type**: `application/json`
- **Authentication Scheme**: Standard HTTP `Bearer <accessToken>` token in the `Authorization` header.

### Client Token Storage Recommendation

| Client | Access Token (15 min) | Refresh Token (7 days) |
|---|---|---|
| **Mobile (Flutter)** | `flutter_secure_storage` (Encrypted SharedPreferences / Keychain) | `flutter_secure_storage` |
| **Web (Next.js)** | In-memory React state / NextAuth session | HTTP-only Secure Cookie or Encrypted Session |

---

## 2. API Summary Table

| # | Method | Endpoint | Auth Required | Description |
|---|---|---|---|---|
| 1 | `POST` | `/v1/auth/register/patient` | ❌ No | Register new patient account & send OTP |
| 2 | `POST` | `/v1/auth/register/practitioner` | ❌ No | Register healthcare provider & send OTP |
| 3 | `POST` | `/v1/auth/verify-otp` | ❌ No | Verify 6-digit OTP to activate account or approve password reset |
| 4 | `POST` | `/v1/auth/login` | ❌ No | Authenticate with email or phone & receive token pair |
| 5 | `GET`  | `/v1/auth/me` | ✅ Bearer | Retrieve profile of the currently logged-in user |
| 6 | `POST` | `/v1/auth/forgot-password` | ❌ No | Request password reset 6-digit OTP code |
| 7 | `POST` | `/v1/auth/reset-password` | ❌ No | Verify reset OTP & update password |
| 8 | `POST` | `/v1/auth/refresh` | ❌ No | Rotate refresh token for a new access/refresh pair |
| 9 | `POST` | `/v1/auth/logout` | ✅ Bearer | Invalidate refresh token and logout session |
| 10 | `POST` | `/v1/auth/client-credentials` | ❌ No | OAuth2 Client Credentials grant for system-to-system integration |

> **Hospital & Clinic APIs**: For healthcare organization onboarding, facility verification, and OAuth2 API clients, refer to the **[Hospital and Clinic APIs Guide](./HOSPITAL_AND_CLINIC_APIS.md)**.
> **Administrative & Control APIs**: For administrative user management, account blocking/suspension, feature flags, and audit logs, refer to the dedicated **[Admin and API Control Guide](./ADMIN_AND_CONTROL_APIS.md)**.

---

## 3. Endpoints Reference

---

### 1. Register Patient

Creates a new User account, Patient demographic profile, and national identifier record. If the account already exists with another role (e.g., Practitioner), it validates credentials and dynamically links the Patient profile. Automatically generates a 6-digit activation OTP and dispatches a verification email via the Transactional Email Service (`MailService` using `otp-email.template.ts`).

- **Method**: `POST`
- **Endpoint**: `/v1/auth/register/patient`
- **Auth**: None

#### Headers
```http
Content-Type: application/json
```

#### Request Body
```json
{
  "nationality_code": "PK",
  "fullName": "Fatima Khan",
  "email": "fatima.khan@example.com",
  "phone": "+923001234567",
  "password": "SecurePassword123!",
  "dateOfBirth": "1995-08-14",
  "gender": "female",
  "nationalId": "42101-1234567-1",
  "acceptedTerms": true
}
```

#### Field Specifications
| Field | Type | Required | Description / Rules |
|---|---|---|---|
| `nationality_code` | String | **Yes** | ISO 3166-1 alpha-2 country code (e.g. `"PK"`, `"AE"`, `"US"`). |
| `fullName` | String | Optional* | Full name (automatically split into `givenName` & `familyName`). *Either `fullName` or `givenName`+`familyName` required. |
| `givenName` | String | Optional* | Patient first name. |
| `familyName` | String | Optional* | Patient last name. |
| `email` | String | Optional* | Valid email address. *At least one of `email` or `phone` is required. |
| `phone` | String | Optional* | Phone number. Automatically normalized to E.164 and stored in `patient_identifiers` with `system: "PHONE"`. |
| `password` | String | **Yes** | Minimum 8 characters. Hashed with bcrypt (12 rounds). |
| `dateOfBirth` / `dob` | String | Optional | Date of birth in `YYYY-MM-DD` format. |
| `gender` | String | Optional | Enum: `male`, `female`, `other`, `unknown` (default `unknown`). |
| `nationalId` / `cnic` | String | Optional | If `nationality_code === "PK"`, validated as `/^\d{5}-?\d{7}-?\d{1}$/` and stored as an AES-256-GCM encrypted payload (`v1:nonce:tag:ciphertext`) with `system: "PK-CNIC"` and indexed via deterministic HMAC-SHA256 (`lookup_hash`). For other nationalities, stored with `system: "PASSPORT"`. |
| `acceptedTerms` | Boolean | Optional | Terms & conditions acceptance flag. |

#### Successful Response (`201 Created`)
```json
{
  "userId": "92f7b889-cb6a-466f-b251-419b3a328c68",
  "roles": ["patient"],
  "message": "Account created successfully. Please verify the 6-digit code sent to your email/phone.",
  "email": "fatima.khan@example.com",
  "phone": "+923001234567"
}
```

#### Error Responses
- `400 Bad Request`: Missing both email & phone, invalid CNIC format (`/^\d{5}-?\d{7}-?\d{1}$/`), or missing required `nationality_code`.
- `401 Unauthorized`: When linking to an existing account, provided password does not match.
- `409 Conflict`: Account already registered as a patient.

---

### 2. Register Practitioner

Registers a healthcare provider (doctor, psychiatrist, etc.). Supports dual-role linking if the user already has a Patient account. Sets initial `verification_status: 'pending'` and `verified: false` for administrative credential verification. Generates a 6-digit activation OTP and dispatches a verification email via `MailService`.

- **Method**: `POST`
- **Endpoint**: `/v1/auth/register/practitioner`
- **Auth**: None

#### Request Body
```json
{
  "nationality_code": "PK",
  "registrationCountry": "PK",
  "fullName": "Dr. Ali Raza",
  "email": "dr.ali@example.com",
  "phone": "+923007654321",
  "password": "SecureDoctor123!",
  "gender": "male",
  "registrationNumber": "12345-P",
  "registrationAuthority": "PMDC",
  "category": "psychiatrist",
  "qualification": "MBBS, FCPS (Psychiatry)",
  "bio": "Consultant psychiatrist specializing in clinical mood disorders.",
  "acceptedTerms": true
}
```

#### Field Specifications
| Field | Type | Required | Description |
|---|---|---|---|
| `nationality_code` | String | **Yes** | ISO 3166-1 alpha-2 country code (e.g. `"PK"`, `"AE"`). |
| `registrationCountry` | String | Optional | 2-letter country code where license is registered (default: `"PK"`). |
| `fullName` | String | Optional* | Practitioner full name (or `givenName` + `familyName`). |
| `registrationNumber` | String | **Yes** | Council registration/license number (e.g. PMDC license). |
| `registrationAuthority`| String | Optional | Licensing body (default: `"PMDC"`). |
| `category` | String | **Yes** | Practitioner category enum: `psychiatrist`, `clinical_psychologist`, `counselling_psychologist`, `psychotherapist`, `counselor`, `psychiatric_nurse`, `psychiatric_social_worker`, `school_counselor`, `child_adolescent_specialist`, `couples_family_therapist`, `addiction_counselor`, `occupational_therapist`, `general_physician`, `peer_support_worker`. |
| `qualification` | String | Optional | Degrees and certifications. |
| `bio` | String | Optional | Professional biography. |
| `acceptedTerms` | Boolean | Optional | Terms & conditions acceptance flag. |

#### Successful Response (`201 Created`)
```json
{
  "userId": "d748f3e2-6d1a-4d45-985e-bc8e15467389",
  "roles": ["practitioner"],
  "message": "Practitioner account created. Please verify your OTP. License credentials will be reviewed by admin.",
  "email": "dr.ali@example.com",
  "phone": "+923007654321"
}
```

> [!NOTE]
> If an existing Patient registers as Practitioner with their existing password, the response returns:
> ```json
> {
>   "userId": "d748f3e2-6d1a-4d45-985e-bc8e15467389",
>   "roles": ["patient", "practitioner"],
>   "message": "Practitioner account linked. Please verify your OTP. License credentials will be reviewed by admin."
> }
> ```

---

### 3. Verify OTP

Verifies the 6-digit code sent via Email or SMS. When verified for `verify_account`, the account status is updated from `pending_verification` to `active`, and a personalized Welcome email is asynchronously dispatched to the user (`welcome-email.template.ts`).

- **Method**: `POST`
- **Endpoint**: `/v1/auth/verify-otp`
- **Auth**: None

#### Request Body
```json
{
  "userId": "92f7b889-cb6a-466f-b251-419b3a328c68",
  "code": "123456",
  "purpose": "verify_account"
}
```

#### Field Specifications
| Field | Type | Required | Description |
|---|---|---|---|
| `userId` | UUID | Yes | User UUID returned from registration or forgot-password. |
| `code` | String | Yes | Exactly 6 digits. |
| `purpose` | String | Yes | `'verify_account'` or `'reset_password'`. |

#### Successful Response (`200 OK`)
```json
{
  "message": "Account verified successfully. You may now log in."
}
```

#### Error Responses
- `400 Bad Request`: Code expired, incorrect code, or exceeded 5 failed attempts.

---

### 4. Login (Web & Mobile)

Authenticates user credentials. Returns JWT access token (15-min lifespan) and long-lived refresh token (7-day lifespan). Protected by dedicated IP-based rate limiting (5 req/60s) and constant-time dummy bcrypt verification to prevent user account enumeration.

- **Method**: `POST`
- **Endpoint**: `/v1/auth/login`
- **Auth**: None
- **Rate Limit**: 5 requests per 60 seconds per IP (`@Throttle`)

#### Request Body
```json
{
  "identifier": "fatima.khan@example.com",
  "password": "SecurePassword123!",
  "platform": "android",
  "deviceToken": "fcm_device_push_token_xyz"
}
```

> [!TIP]
> The `identifier` field accepts **either** an email address or an E.164 phone number (`+923001234567`).

#### Field Specifications
| Field | Type | Required | Description |
|---|---|---|---|
| `identifier` | String | Yes | Email or Pakistani phone number. |
| `password` | String | Yes | Plaintext password. |
| `platform` | String | Optional | `'android'`, `'ios'`, or `'web'`. |
| `deviceToken` | String | Optional | FCM device push token for notifications. |

#### Successful Response (`200 OK`)
```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "refreshToken": "e0c710ec-02e3-47c4-b906-e02ae3ab2115",
  "user": {
    "id": "92f7b889-cb6a-466f-b251-419b3a328c68",
    "roles": ["patient", "practitioner"],
    "nationality_code": "PK",
    "email": "fatima.khan@example.com",
    "phone": "+923001234567",
    "fullName": "Fatima Khan",
    "status": "active"
  }
}
```

#### Error Responses
- `401 Unauthorized`: `"Invalid email or password"` (Standardized message for all authentication failures with timing equalization against enumeration).
- `403 Forbidden`: 
  - `"Account is pending verification. Please verify the OTP code..."`
  - `"Account is temporarily locked due to multiple failed login attempts. Try again in X minute(s)."` (Triggered after 5 bad attempts).
  - `"Account has been suspended: <reason>"`
  - `"Account has been blocked: <reason>"`
- `429 Too Many Requests`: Triggered when exceeding 5 requests in a 60-second window per IP.

---

### 5. Get Current User Profile

Retrieves profile information for the authenticated user based on their JWT token.

- **Method**: `GET`
- **Endpoint**: `/v1/auth/me`
- **Auth**: `Bearer <accessToken>`

#### Headers
```http
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

#### Successful Response (`200 OK`)
```json
{
  "id": "92f7b889-cb6a-466f-b251-419b3a328c68",
  "roles": ["patient", "practitioner"],
  "nationality_code": "PK",
  "email": "fatima.khan@example.com",
  "phone": "+923001234567",
  "fullName": "Fatima Khan",
  "status": "active"
}
```

#### Error Responses
- `401 Unauthorized`: Token missing, expired, or signature invalid.

---

### 6. Forgot Password

Requests a 6-digit password reset OTP code. If the user account has a registered email, a password reset authorization email containing the 6-digit code is dispatched via `MailService` (`otp-email.template.ts` with type `reset`).

- **Method**: `POST`
- **Endpoint**: `/v1/auth/forgot-password`
- **Auth**: None

#### Request Body
```json
{
  "identifier": "fatima.khan@example.com"
}
```

#### Successful Response (`200 OK`)
```json
{
  "message": "If an account exists with this email or phone, a password reset code has been sent."
}
```

> [!NOTE]
> This endpoint is enumeration-safe: it always returns `200 OK` with the same message, regardless of whether the identifier exists in the database.

---

### 7. Reset Password

Verifies the reset OTP and sets a new password. Automatically revokes all existing refresh tokens across all devices and dispatches an automated security confirmation email (`password-changed-email.template.ts`) notifying the user that their password was changed.

- **Method**: `POST`
- **Endpoint**: `/v1/auth/reset-password`
- **Auth**: None

#### Request Body
```json
{
  "userId": "92f7b889-cb6a-466f-b251-419b3a328c68",
  "identifier": "fatima.khan@example.com",
  "code": "789123",
  "newPassword": "NewSecurePassword456!"
}
```

#### Field Specifications
| Field | Type | Required | Description |
|---|---|---|---|
| `userId` | UUID | Yes | User UUID. |
| `code` | String | Yes | 6-digit reset OTP code. |
| `newPassword` | String | Yes | New password (minimum 8 characters). |

#### Successful Response (`200 OK`)
```json
{
  "message": "Password reset successful. Please log in with your new password."
}
```

#### Error Responses
- `400 Bad Request`: Invalid or expired OTP code, or password too short.

---

### 8. Token Refresh (Token Rotation & Theft Detection)

Exchanges a refresh token for a brand-new access token and a brand-new rotated refresh token.

- **Method**: `POST`
- **Endpoint**: `/v1/auth/refresh`
- **Auth**: None

#### Request Body
```json
{
  "refreshToken": "e0c710ec-02e3-47c4-b906-e02ae3ab2115"
}
```

#### Successful Response (`200 OK`)
```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "refreshToken": "3a45c71b-d51e-4509-9150-13f836338b1d"
}
```

#### Security Feature: Replay Attack Defense
If an attacker intercepts and replays an already-used refresh token:
1. The backend immediately detects token reuse (`revoked_at IS NOT NULL`).
2. The entire token family (`family_id`) is instantly revoked.
3. The server responds with `401 Unauthorized`:
   ```json
   {
     "statusCode": 401,
     "errorCode": "UNAUTHORIZED",
     "message": "Refresh token reuse detected. All sessions in this family have been terminated for security."
   }
   ```

---

### 9. Logout

Revokes the specified refresh token and terminates the current session.

- **Method**: `POST`
- **Endpoint**: `/v1/auth/logout`
- **Auth**: `Bearer <accessToken>`

#### Headers
```http
Authorization: Bearer <accessToken>
```

#### Request Body
```json
{
  "refreshToken": "3a45c71b-d51e-4509-9150-13f836338b1d"
}
```

#### Successful Response (`200 OK`)
```json
{
  "message": "Logged out successfully"
}
```

---

## 4. Frontend Integration Examples

### Flutter (Mobile) Integration

```dart
import 'dart:convert';
import 'package:http/http.dart' as http;
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class AuthService {
  final String baseUrl = 'http://10.0.2.2:3000/v1'; // 10.0.2.2 for Android Emulator
  final _storage = const FlutterSecureStorage();

  // 1. Login
  Future<Map<String, dynamic>> login(String identifier, String password) async {
    final response = await http.post(
      Uri.parse('$baseUrl/auth/login'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({
        'identifier': identifier,
        'password': password,
        'platform': 'android',
      }),
    );

    if (response.statusCode == 200) {
      final data = jsonDecode(response.body);
      await _storage.write(key: 'access_token', value: data['accessToken']);
      await _storage.write(key: 'refresh_token', value: data['refreshToken']);
      return data['user'];
    } else {
      throw Exception(jsonDecode(response.body)['message']);
    }
  }

  // 2. Authenticated Request
  Future<Map<String, dynamic>> getProfile() async {
    final token = await _storage.read(key: 'access_token');
    final response = await http.get(
      Uri.parse('$baseUrl/auth/me'),
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer $token',
      },
    );

    if (response.statusCode == 200) {
      return jsonDecode(response.body);
    } else if (response.statusCode == 401) {
      // Token expired -> rotate using refreshToken
      await refreshTokens();
      return getProfile();
    } else {
      throw Exception('Failed to load profile');
    }
  }

  // 3. Token Rotation
  Future<void> refreshTokens() async {
    final oldRefreshToken = await _storage.read(key: 'refresh_token');
    final response = await http.post(
      Uri.parse('$baseUrl/auth/refresh'),
      headers: {'Content-Type': 'application/json'},
      body: jsonEncode({'refreshToken': oldRefreshToken}),
    );

    if (response.statusCode == 200) {
      final data = jsonDecode(response.body);
      await _storage.write(key: 'access_token', value: data['accessToken']);
      await _storage.write(key: 'refresh_token', value: data['refreshToken']);
    } else {
      // Refresh token expired or reused -> logout
      await _storage.deleteAll();
      throw Exception('Session expired. Please log in again.');
    }
  }
}
```

---

### Next.js (Web) Integration

```typescript
// services/apiClient.ts
const BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000/v1';

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = localStorage.getItem('access_token');

  const headers: HeadersInit = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...options.headers,
  };

  let response = await fetch(`${BASE_URL}${endpoint}`, {
    ...options,
    headers,
  });

  // Handle 401 by attempting token refresh
  if (response.status === 401 && !endpoint.includes('/auth/login') && !endpoint.includes('/auth/refresh')) {
    const refreshToken = localStorage.getItem('refresh_token');
    if (refreshToken) {
      const refreshRes = await fetch(`${BASE_URL}/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });

      if (refreshRes.ok) {
        const { accessToken, refreshToken: newRefreshToken } = await refreshRes.json();
        localStorage.setItem('access_token', accessToken);
        localStorage.setItem('refresh_token', newRefreshToken);

        // Retry the original request with new token
        headers['Authorization'] = `Bearer ${accessToken}`;
        response = await fetch(`${BASE_URL}${endpoint}`, {
          ...options,
          headers,
        });
      } else {
        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
        window.location.href = '/login';
      }
    }
  }

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'API request failed');
  }

  return data;
}
```

---

## 5. Standard Error Format

All error responses from the backend adhere to this consistent JSON structure:

```json
{
  "statusCode": 400,
  "errorCode": "BAD_REQUEST",
  "message": "password must be longer than or equal to 8 characters",
  "path": "/v1/auth/register/patient",
  "method": "POST",
  "timestamp": "2026-10-27T13:30:00.000Z",
  "requestId": "4c947098-b861-463e-a16d-e9622d10034a"
}
```

---

## 6. Frontend Form Validation Specification

For complete field constraints, regex specifications, and ready-to-use **Zod (Web)** and **Dart (Flutter)** validation schemas, see:
👉 **[Frontend Validation Specification](../Validation/WEB_AND_APP_VALIDATION_SPECIFICATION.md)**
