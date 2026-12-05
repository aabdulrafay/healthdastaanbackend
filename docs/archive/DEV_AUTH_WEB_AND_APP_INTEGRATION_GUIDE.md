> ARCHIVED on 2026-12-05 – replaced by docs/01-requirements/AUTH_FLOWS.md and docs/03-api/README.md. Kept for history; do not use for development.

# HealthDastaan — Web & Mobile Authentication Integration Guide

A complete, practical guide explaining **how the HealthDastaan Authentication APIs connect with and work inside both the Web App (Next.js) and the Mobile App (Flutter)**.

---

## 1. High-Level Architecture: How It Works

Both the **Next.js Web frontend** and the **Flutter Mobile app** talk to the **exact same backend endpoints**. The backend does not care which device is calling it—it uses standard **JSON over HTTPS** with **JWT Bearer Tokens**.

```
  ┌─────────────────────────┐          ┌─────────────────────────┐
  │   Next.js (Web App)     │          │   Flutter (Mobile App)  │
  └────────────┬────────────┘          └────────────┬────────────┘
               │                                    │
               │ HTTP Requests (JSON)               │ HTTP Requests (JSON)
               │ Authorization: Bearer <token>      │ Authorization: Bearer <token>
               ▼                                    ▼
       ┌────────────────────────────────────────────────────┐
       │       HealthDastaan NestJS Backend (/v1/auth)      │
       └────────────────────────┬───────────────────────────┘
                                │
                                ▼
       ┌────────────────────────────────────────────────────┐
       │             Neon PostgreSQL Database               │
       │   (users, patients, practitioners, refresh_tokens) │
       └────────────────────────────────────────────────────┘
```

---

## 2. Token Strategy: Access Token vs. Refresh Token

When a user logs in, the backend sends back **two tokens**:

```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "refreshToken": "e0c710ec-02e3-47c4-b906-e02ae3ab2115",
  "user": {
    "id": "...",
    "roles": ["patient"],
    "nationality_code": "PK",
    "fullName": "Fatima Khan",
    "email": "fatima.khan@example.com",
    "phone": "+923001234567",
    "status": "active",
    "organizations": [
      {
        "id": "32f6a77c-f791-42a9-a357-71ed30b22ce4",
        "name": "Shifa International Hospital",
        "typeCode": "hospital",
        "role": "owner",
        "status": "verified"
      }
    ]
  }
}
```

### Why two tokens?

| Token | Lifespan | What It Is Used For | Where It Is Stored |
|---|---|---|---|
| **Access Token** | **15 minutes** | Attached to **every** HTTP request header (`Authorization: Bearer <token>`) to access protected data (e.g. view medical records, book appointments). | Kept in **memory** (Web) or **Secure Storage** (Mobile). Short lifespan means if it is stolen, it expires quickly. |
| **Refresh Token** | **7 days** | Used **only** to get a new access token when the 15-minute one expires. Never sent on regular API calls. | Stored in **Flutter Secure Storage** (Mobile) or **HTTP-only Cookie / Storage** (Web). |

---

## 3. The 5 Core Authentication Flows

---

### Flow 1: Signup & Account Activation (OTP)

```
User (Web/App)              Frontend Client                   Backend API
     │                             │                               │
     │── 1. Fills signup form ────▶│                               │
     │                             │── 2. POST /auth/register ────▶│
     │                             │                               │── 3. Hashes password (bcrypt)
     │                             │                               │── 4. Generates 6-digit OTP
     │                             │                               │── 5. Saves user as 'pending'
     │                             │◀─ 6. Returns { userId } ──────│
     │                             │                               │
     │◀─ 7. Shows OTP screen ──────│                               │
     │                             │                               │
     │── 8. Enters 6-digit code ──▶│                               │
     │                             │── 9. POST /auth/verify-otp ──▶│
     │                             │      { userId, code }         │── 10. Validates OTP hash
     │                             │                               │── 11. Upgrades status to 'active'
     │                             │◀─ 12. "Verified successfully"─│
     │                             │                               │
     │◀─ 13. Navigates to Login ───│                               │
```

1. The patient or doctor fills in the registration form in the app or website.
2. The frontend sends `POST /v1/auth/register/patient` (or `/register/practitioner`).
3. The backend creates the account with status `pending_verification`, generates a 6-digit OTP, and returns the `userId`.
4. The frontend transitions to the **"Enter Verification Code"** screen.
5. User enters the code, frontend sends `POST /v1/auth/verify-otp`.
6. Backend verifies the code, marks the user `active`, and frontend redirects to login.

---

### Flow 2: Login Flow (Email or Phone)

```
User (Web/App)              Frontend Client                   Backend API
     │                             │                               │
     │── 1. Enters email/phone ───▶│                               │
     │      and password           │── 2. POST /auth/login ───────▶│
     │                             │      { identifier, password,  │── 3. Detects email vs phone
     │                             │        platform, deviceToken }│── 4. Verifies password
     │                             │                               │── 5. Checks lockout / status
     │                             │                               │── 6. Creates JWT token pair
     │                             │◀─ 7. { accessToken, ──────────│
     │                             │        refreshToken, user }   │
     │                             │                               │
     │                             │── 8. Saves tokens in storage  │
     │◀─ 9. Opens Home Dashboard ──│                               │
```

1. User enters either **Email** or **Phone number** (`+923001234567`) and password.
2. Frontend optionally includes `platform: "android"` and FCM `deviceToken` (for push notifications).
3. Backend validates credentials, checks if the account is locked (5 failed attempts locks for 15 mins).
4. Backend returns `{ accessToken, refreshToken, user }`.
5. Frontend stores tokens securely and updates the app state to **Logged In**.

---

### Flow 3: Calling Protected APIs

Every time the user navigates the app (e.g., viewing medical records, appointments, mental health logs), the frontend attaches the access token:

```http
GET /v1/phr/records
Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...
```

The backend's `JwtAuthGuard` intercepts the request:
- Checks the cryptographic signature of the token.
- Extracts the user's ID, role, and profile ID.
- If valid: lets the request proceed to the controller.
- If invalid or expired: immediately returns `401 Unauthorized`.

---

### Flow 4: Silent Token Refresh (The "Never Logged Out" Magic)

When the 15-minute access token expires, **we do not log the user out!** 

Instead, the frontend HTTP client has an **Interceptor** that automatically detects the `401 Unauthorized`, asks the backend for a new access token, and retries the original request without the user even noticing!

```
Frontend Client                        Backend API
     │                                      │
     │── 1. GET /v1/phr/records ───────────▶│
     │      (with expired accessToken)      │── 2. Token expired!
     │◀─ 3. 401 Unauthorized ───────────────│
     │                                      │
     │── 4. POST /v1/auth/refresh ─────────▶│
     │      { refreshToken }                │── 5. Checks refresh token in DB
     │                                      │── 6. Rotates to new token pair
     │◀─ 7. { new accessToken, ─────────────│
     │        new refreshToken }            │
     │                                      │
     │── 8. Re-sends GET /v1/phr/records ──▶│
     │      (with NEW accessToken)          │── 9. Token valid!
     │◀─ 10. 200 OK (Medical Records Data) ─│
```

> [!IMPORTANT]
> **Token Rotation & Anti-Theft**: Every time `/v1/auth/refresh` is called, the old refresh token is destroyed and replaced with a new one. If a hacker tries to steal and reuse an old refresh token, the backend detects the replay attack and revokes all sessions in that family immediately.

---

### Flow 5: Logout Flow

1. User clicks **"Logout"** in settings.
2. Frontend sends `POST /v1/auth/logout` with `refreshToken`.
3. Backend marks the refresh token as revoked (`revoked_at = NOW()`).
4. Frontend wipes the tokens from local storage and redirects to the Login screen.

---

## 4. Complete Code: Flutter (Mobile App) Integration

Here is the production-ready implementation for Flutter using the popular `dio` package and `flutter_secure_storage`.

### Step 1: Install Dependencies in Flutter (`pubspec.yaml`)
```yaml
dependencies:
  dio: ^5.7.0
  flutter_secure_storage: ^9.2.2
```

### Step 2: Storage Helper (`secure_storage_service.dart`)
```dart
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

class SecureStorageService {
  static const _storage = FlutterSecureStorage();

  static const _keyAccessToken = 'access_token';
  static const _keyRefreshToken = 'refresh_token';

  static Future<void> saveTokens({required String access, required String refresh}) async {
    await _storage.write(key: _keyAccessToken, value: access);
    await _storage.write(key: _keyRefreshToken, value: refresh);
  }

  static Future<String?> getAccessToken() async => await _storage.read(key: _keyAccessToken);
  static Future<String?> getRefreshToken() async => await _storage.read(key: _keyRefreshToken);

  static Future<void> clearAll() async => await _storage.deleteAll();
}
```

### Step 3: Dio HTTP Client with Auto-Refresh Interceptor (`api_client.dart`)
```dart
import 'package:dio/dio.dart';
import 'secure_storage_service.dart';

class ApiClient {
  // Use 10.0.2.2 for Android Emulator, or your machine's IP for physical devices
  static const String baseUrl = 'http://10.0.2.2:3000/v1';

  late final Dio dio;

  ApiClient() {
    dio = Dio(BaseOptions(
      baseUrl: baseUrl,
      connectTimeout: const Duration(seconds: 10),
      receiveTimeout: const Duration(seconds: 10),
      headers: {'Content-Type': 'application/json'},
    ));

    // Interceptor: attaches Bearer token & handles 401 token refresh automatically
    dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          final token = await SecureStorageService.getAccessToken();
          if (token != null) {
            options.headers['Authorization'] = 'Bearer $token';
          }
          return handler.next(options);
        },
        onError: (DioException error, handler) async {
          // If 401 Unauthorized received and not on login/refresh endpoints
          if (error.response?.statusCode == 401 &&
              !error.requestOptions.path.contains('/auth/login') &&
              !error.requestOptions.path.contains('/auth/refresh')) {

            final refreshed = await _refreshToken();
            if (refreshed) {
              // Retry original request with new access token
              final newToken = await SecureStorageService.getAccessToken();
              error.requestOptions.headers['Authorization'] = 'Bearer $newToken';

              final cloneReq = await dio.request(
                error.requestOptions.path,
                options: Options(
                  method: error.requestOptions.method,
                  headers: error.requestOptions.headers,
                ),
                data: error.requestOptions.data,
                queryParameters: error.requestOptions.queryParameters,
              );
              return handler.resolve(cloneReq);
            }
          }
          return handler.next(error);
        },
      ),
    );
  }

  Future<bool> _refreshToken() async {
    try {
      final refreshToken = await SecureStorageService.getRefreshToken();
      if (refreshToken == null) return false;

      // Create raw dio to avoid infinite interceptor loops
      final refreshDio = Dio(BaseOptions(baseUrl: baseUrl));
      final response = await refreshDio.post('/auth/refresh', data: {
        'refreshToken': refreshToken,
      });

      if (response.statusCode == 200) {
        await SecureStorageService.saveTokens(
          access: response.data['accessToken'],
          refresh: response.data['refreshToken'],
        );
        return true;
      }
    } catch (_) {
      // Refresh token expired or reused -> clear storage to force re-login
      await SecureStorageService.clearAll();
    }
    return false;
  }
}
```

### Step 4: Authentication Repository (`auth_repository.dart`)
```dart
import 'package:dio/dio.dart';
import 'api_client.dart';
import 'secure_storage_service.dart';

class AuthRepository {
  final ApiClient _client = ApiClient();

  // 1. Patient Signup
  Future<String> registerPatient({
    String? email,
    String? phone,
    required String password,
    required String givenName,
    required String familyName,
    String? cnic,
  }) async {
    final res = await _client.dio.post('/auth/register/patient', data: {
      'email': email,
      'phone': phone,
      'password': password,
      'givenName': givenName,
      'familyName': familyName,
      'cnic': cnic,
    });
    return res.data['userId'];
  }

  // 2. Verify OTP
  Future<void> verifyOtp({required String userId, required String code}) async {
    await _client.dio.post('/auth/verify-otp', data: {
      'userId': userId,
      'code': code,
      'purpose': 'verify_account',
    });
  }

  // 3. Login
  Future<Map<String, dynamic>> login({
    required String identifier,
    required String password,
    String? fcmToken,
  }) async {
    final res = await _client.dio.post('/auth/login', data: {
      'identifier': identifier,
      'password': password,
      'platform': 'android',
      'deviceToken': fcmToken,
    });

    await SecureStorageService.saveTokens(
      access: res.data['accessToken'],
      refresh: res.data['refreshToken'],
    );

    return res.data['user'];
  }

  // 4. Get Current Profile
  Future<Map<String, dynamic>> getProfile() async {
    final res = await _client.dio.get('/auth/me');
    return res.data;
  }

  // 5. Logout
  Future<void> logout() async {
    final refreshToken = await SecureStorageService.getRefreshToken();
    if (refreshToken != null) {
      try {
        await _client.dio.post('/auth/logout', data: {'refreshToken': refreshToken});
      } catch (_) {}
    }
    await SecureStorageService.clearAll();
  }
}
```

---

## 5. Complete Code: Next.js (Web App) Integration

Here is the production-ready implementation for Next.js / React using `axios`.

### Step 1: Install Axios
```bash
npm install axios
```

### Step 2: Axios Client with Auto-Refresh Interceptor (`lib/apiClient.ts`)
```typescript
import axios from 'axios';

const BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000/v1';

export const apiClient = axios.create({
  baseURL: BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// 1. Request Interceptor: Attach Access Token
apiClient.interceptors.request.use(
  (config) => {
    if (typeof window !== 'undefined') {
      const token = localStorage.getItem('access_token');
      if (token) {
        config.headers.Authorization = `Bearer ${token}`;
      }
    }
    return config;
  },
  (error) => Promise.reject(error),
);

// 2. Response Interceptor: Catch 401 & Auto-Rotate Refresh Token
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;

    if (
      error.response?.status === 401 &&
      !originalRequest._retry &&
      !originalRequest.url?.includes('/auth/login') &&
      !originalRequest.url?.includes('/auth/refresh')
    ) {
      originalRequest._retry = true;

      try {
        const refreshToken = localStorage.getItem('refresh_token');
        if (!refreshToken) throw new Error('No refresh token');

        // Request new tokens using isolated axios instance
        const response = await axios.post(`${BASE_URL}/auth/refresh`, {
          refreshToken,
        });

        const { accessToken, refreshToken: newRefreshToken } = response.data;

        localStorage.setItem('access_token', accessToken);
        localStorage.setItem('refresh_token', newRefreshToken);

        // Retry original request with new token
        originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        return apiClient(originalRequest);
      } catch (refreshError) {
        // Refresh token failed -> clear session and redirect to login
        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
        if (typeof window !== 'undefined') {
          window.location.href = '/login';
        }
        return Promise.reject(refreshError);
      }
    }

    return Promise.reject(error);
  },
);
```

### Step 3: Auth Service (`services/authService.ts`)
```typescript
import { apiClient } from '@/lib/apiClient';

export interface UserProfile {
  id: string;
  role: string;
  status: string;
  email?: string;
  phone?: string;
  givenName?: string;
  familyName?: string;
  profileId?: string;
}

export const authService = {
  // 1. Patient Registration
  async registerPatient(data: {
    email?: string;
    phone?: string;
    password: string;
    givenName: string;
    familyName: string;
    cnic?: string;
    dob?: string;
    gender?: string;
  }) {
    const res = await apiClient.post('/auth/register/patient', data);
    return res.data; // { userId, message }
  },

  // 2. Verify OTP
  async verifyOtp(userId: string, code: string, purpose: 'verify_account' | 'reset_password') {
    const res = await apiClient.post('/auth/verify-otp', { userId, code, purpose });
    return res.data;
  },

  // 3. Login
  async login(identifier: string, password: string) {
    const res = await apiClient.post('/auth/login', {
      identifier,
      password,
      platform: 'web',
    });

    const { accessToken, refreshToken, user } = res.data;
    localStorage.setItem('access_token', accessToken);
    localStorage.setItem('refresh_token', refreshToken);

    return user as UserProfile;
  },

  // 4. Get Current Profile
  async getProfile(): Promise<UserProfile> {
    const res = await apiClient.get('/auth/me');
    return res.data;
  },

  // 5. Logout
  async logout() {
    const refreshToken = localStorage.getItem('refresh_token');
    if (refreshToken) {
      try {
        await apiClient.post('/auth/logout', { refreshToken });
      } catch (_) {}
    }
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    window.location.href = '/login';
  },
};
```

---

## 6. Summary Comparison: Web vs. Mobile

| Feature | Next.js (Web) | Flutter (Mobile) |
|---|---|---|
| **Base URL** | `http://localhost:3000/v1` | `http://10.0.2.2:3000/v1` (Android Emulator) |
| **HTTP Client** | `axios` or `fetch` | `dio` or `http` |
| **Token Storage** | `localStorage` or Secure Cookies | `flutter_secure_storage` |
| **Header Format** | `Authorization: Bearer <accessToken>` | `Authorization: Bearer <accessToken>` |
| **Auto-Refresh** | Axios Response Interceptor | Dio Response Interceptor |
| **Push Notifications** | Web Push API (optional) | FCM Device Token (`deviceToken`) |
| **Account Lockout** | Same: 5 bad attempts = 15-min lock | Same: 5 bad attempts = 15-min lock |
| **Account Blocked / Suspended** | HTTP 403 with `blockedReason` | HTTP 403 with `blockedReason` |
| **Feature Maintenance** | HTTP 503 with maintenance message | HTTP 503 with maintenance message |

---

## 7. Handling Account Status & Feature Flags on Frontends

### 7.1 Handling Account Suspension / Block (HTTP 403)
When an account is blocked or suspended by an administrator, the backend returns:
```json
{
  "statusCode": 403,
  "errorCode": "FORBIDDEN",
  "message": "Account has been blocked: Violation of Terms of Service",
  "requestId": "uuid"
}
```
**Frontend Action**: Show an informative modal displaying `message` and provide a "Contact Support" button. Clear local storage tokens.

### 7.2 Handling Feature Flags / Maintenance Mode (HTTP 503)
When an administrative feature flag is disabled (e.g. `auth.forgot_password` or `phr.document_upload`), the backend returns:
```json
{
  "statusCode": 503,
  "errorCode": "SERVICE_UNAVAILABLE",
  "message": "Feature 'auth.forgot_password' is temporarily disabled: Emergency maintenance on mail gateway",
  "requestId": "uuid"
}
```
**Frontend Action**: Intercept `statusCode === 503` in your Axios / Dio error interceptor to display a friendly maintenance banner with the exact server-provided reason.

---

## 8. Frontend Form Validation Specification & Schemas

For complete copy-paste ready **Zod validation schemas (Next.js)** and **Dart validators (Flutter)** matching all backend rules (strong passwords, E.164 phone formats, CNIC/Passport, DOB limits), refer to:
👉 **[Web & Mobile Frontend Validation Specification](../Validation/WEB_AND_APP_VALIDATION_SPECIFICATION.md)**
