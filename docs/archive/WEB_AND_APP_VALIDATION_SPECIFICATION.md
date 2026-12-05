> ARCHIVED on 2026-12-05 – replaced by docs/05-quality/VALIDATION_SPEC.md. Kept for history; do not use for development.

# HealthDastaan — Web & Mobile Frontend Validation Specification

> **Target Audience**: Next.js (Web) and Flutter (Mobile App) Frontend Engineers  
> **Last Updated**: October 28, 2026  
> **Backend Version**: v1.0.0 (Strict Validation Pipeline)  
> **Base URL**: `http://localhost:3000/v1` (or production host)

This document contains the exact validation rules, regex patterns, field constraints, error messages, and **copy-paste ready frontend validation schemas (Zod for Web and Dart for Flutter)** for all HealthDastaan APIs.

---

## 1. Global Validation Principles

1. **Fail-Fast & Whitelisting**: The backend rejects any unexpected payload fields with `HTTP 400 Bad Request` (`forbidNonWhitelisted: true`). Never send extraneous form state to the API.
2. **Whitespace Sanitization**: Text fields (names, emails, phone numbers, codes) are trimmed automatically.
3. **Unified Error Envelope**: All validation failures return a single consistent JSON response:
   ```json
   {
     "statusCode": 400,
     "errorCode": "BAD_REQUEST",
     "message": "Password must be at least 8 characters long and contain at least one uppercase letter...; Either email or phone number must be provided",
     "path": "/v1/auth/register/patient",
     "method": "POST",
     "timestamp": "2026-10-28T16:00:00.000Z",
     "requestId": "4c947098-b861-463e-a16d-e9622d10034a"
   }
   ```
   *Multiple errors are joined with `; ` (semicolon + space) in the `message` string.*

---

## 2. Field-by-Field Validation Matrix

### 2.1 Patient Registration (`POST /v1/auth/register/patient`)

| Field | Type | Required? | Rules & Constraints | Regex / Allowed Values | Backend Error Message |
|---|---|---|---|---|---|
| `email` | String | **Conditional** | Valid RFC 5322 email. Required if `phone` is omitted. | Standard email format | `"Please provide a valid email address"` |
| `phone` | String | **Conditional** | E.164 or PK local format. Required if `email` is omitted. | `/^(\+?[1-9]\d{7,14}\|03\d{9})$/` | `"Phone number must be a valid E.164 or mobile format (e.g. +923001234567)"` |
| *(email or phone)* | - | **Mandatory** | At least one of `email` or `phone` must be present. | - | `"Either email or phone number must be provided for registration"` |
| `password` | String | **Mandatory** | Min 8 chars, 1 uppercase, 1 lowercase, 1 number, 1 special character. | `/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#^()_+\-=[\]{}|;:,.<>]).{8,}$/` | `"Password must be at least 8 characters long and contain at least one uppercase letter, one lowercase letter, one number, and one special character"` |
| `nationality_code` | String | **Mandatory** | ISO 3166-1 alpha-2 two-letter uppercase code. | `/^[A-Za-z]{2}$/` (e.g. `"PK"`, `"AE"`, `"US"`) | `"nationality_code must be a 2-letter ISO country code"` |
| `fullName` | String | **Conditional** | Full name (min 2 chars). Required if `givenName` is omitted. | Min length: 2 | `"fullName must be at least 2 characters long"` |
| `givenName` | String | **Conditional** | First name. Required if `fullName` is omitted. | Min length: 1 | `"givenName cannot be empty"` |
| `familyName` | String | Optional | Last / family name. | - | - |
| *(name constraint)* | - | **Mandatory** | At least one of `fullName` or `givenName` must be provided. | - | `"Either fullName or givenName must be provided"` |
| `dateOfBirth` / `dob` | String | Optional | ISO date format (YYYY-MM-DD). Must be in the past, max 125 years ago. | `YYYY-MM-DD` | `"dateOfBirth must be a valid date in the past within 125 years"` |
| `gender` | String | Optional | Biological gender. Default: `"unknown"`. | `'male'`, `'female'`, `'other'`, `'unknown'` | `"gender must be male, female, other, or unknown"` |
| `nationalId` / `cnic` | String | Optional | If `nationality_code === 'PK'`: Pakistani CNIC (13 digits or 5-7-1 format). If foreign: Passport/ID (4-30 chars). | `/^\d{5}-?\d{7}-?\d{1}$/` for PK | `"nationalId must be between 4 and 30 characters"` |
| `acceptedTerms` | Boolean | **Mandatory** | Must be strictly boolean `true`. | `true` | `"You must accept the Terms of Service to register"` |

---

### 2.2 Practitioner Registration (`POST /v1/auth/register/practitioner`)

*Inherits all Patient fields above, plus:*

| Field | Type | Required? | Rules & Constraints | Allowed Values / Regex | Backend Error Message |
|---|---|---|---|---|---|
| `registrationNumber` | String | **Mandatory** | Medical license / council registration number. | Length: 3 to 50 chars | `"registrationNumber must be between 3 and 50 characters"` |
| `category` | String | **Mandatory** | Licensed specialty category. | Enum: `psychiatrist`, `clinical_psychologist`, `counselling_psychologist`, `psychotherapist`, `counselor`, `psychiatric_nurse`, `psychiatric_social_worker`, `school_counselor`, `child_adolescent_specialist`, `couples_family_therapist`, `addiction_counselor`, `occupational_therapist`, `general_physician`, `peer_support_worker` | `"Please select a valid practitioner specialty category"` |
| `registrationAuthority`| String | Optional | Issuing body (default `"PMDC"` for PK). | String | - |
| `registrationCountry` | String | Optional | Country of registration (default `"PK"`). | `/^[A-Za-z]{2}$/` | `"registrationCountry must be a 2-letter ISO country code"` |
| `qualification` | String | Optional | Academic degrees (e.g. `"MBBS, FCPS"`). | String | - |
| `bio` | String | Optional | Professional bio / summary. | String | - |

---

### 2.3 User Login (`POST /v1/auth/login`)

| Field | Type | Required? | Rules | Backend Error Message |
|---|---|---|---|---|
| `identifier` | String | **Mandatory** | Registered email address or E.164 / local mobile number. | `"Email or phone number is required"` |
| `password` | String | **Mandatory** | Plaintext password (min 8 chars). | `"Password is required"`, `"Password must be at least 8 characters long"` |
| `deviceToken` | String | Optional | FCM / APNS push token for push alerts. | - |
| `platform` | String | Optional | Client device platform: `'android'`, `'ios'`, or `'web'`. | `"platform must be android, ios, or web"` |

---

### 2.4 OTP Verification (`POST /v1/auth/verify-otp`)

| Field | Type | Required? | Rules | Backend Error Message |
|---|---|---|---|---|
| `userId` | String | **Mandatory** | Valid UUIDv4 string returned in signup response. | `"userId must be a valid UUID"` |
| `code` | String | **Mandatory** | Exactly 6 numeric digits. Regex: `/^\d{6}$/`. | `"OTP code must contain only numeric digits"`, `"OTP code must be exactly 6 characters"` |
| `purpose` | String | **Mandatory** | One of: `'verify_account'` or `'reset_password'`. | `"purpose must be either verify_account or reset_password"` |

---

### 2.5 Password Reset Flow

#### Step A: Request OTP (`POST /v1/auth/forgot-password`)
| Field | Type | Required? | Rules |
|---|---|---|---|
| `identifier` | String | **Mandatory** | Registered email or phone number. |

#### Step B: Reset Password (`POST /v1/auth/reset-password`)
| Field | Type | Required? | Rules |
|---|---|---|---|
| `userId` | String | **Mandatory** | UUIDv4. |
| `code` | String | **Mandatory** | Exactly 6 numeric digits (`/^\d{6}$/`). |
| `newPassword`| String | **Mandatory** | Strong password regex (8+ chars, uppercase, lowercase, digit, special symbol). |

---

### 2.6 Token Refresh (`POST /v1/auth/refresh`)

| Field | Type | Required? | Rules |
|---|---|---|---|
| `refreshToken`| String | **Mandatory** | Refresh token UUID string. |

---

### 2.7 Administrative Endpoints (`/v1/admin/*`)

| Endpoint | Parameter / Field | Validation Rule |
|---|---|---|
| `GET /v1/admin/users/:id` | `id` (URL Param) | Strictly valid UUIDv4 (`ParseUUIDPipe`). Returns 400 if malformed. |
| `PATCH /v1/admin/users/:id/status` | `status` | Enum: `'active'`, `'suspended'`, `'blocked'`. |
| `PATCH /v1/admin/users/:id/status` | `reason` | **Mandatory when status is `blocked` or `suspended`** (min 5 chars). Optional when `active`. |
| `PATCH /v1/admin/feature-flags/:key`| `isEnabled` | Boolean (`true` or `false`). |
| `PATCH /v1/admin/feature-flags/:key`| `reason` | **Mandatory when `isEnabled` is `false`** (min 5 chars). Explains maintenance reason to users. |
| `POST /v1/admin/admins` | `email`, `password`, `roles` | Valid email, strong password, non-empty array of `AdminRole` enums. |

---

### 2.8 Organization Registration (`POST /v1/organizations/register`)

| Field | Type | Required? | Rules & Constraints | Regex / Allowed Values | Backend Error Message |
|---|---|---|---|---|---|
| `name` | String | **Mandatory** | 2–255 characters. Legal name of organization. | - | `"Organization name must be at least 2 characters"` |
| `type_code` | Enum | **Mandatory** | Facility category. | `hospital`, `clinic`, `laboratory`, `other` | `"type_code must be one of: hospital, clinic, laboratory, other"` |
| `official_email` | String | **Mandatory** | Valid RFC 5322 email address. | Standard email regex | `"Official email must be a valid email address"` |
| `phone` | String | **Mandatory** | E.164 phone or local PK number. | `/^(\+?[1-9]\d{7,14}\|03\d{9})$/` | `"Official phone must be in valid E.164 format (e.g. +92518463000)"` |
| `address` | String | Optional | Max 500 characters. | - | `"Address must not exceed 500 characters"` |
| `registration_number` | String | Optional | Max 100 characters. Regulatory operating license. | - | `"Registration number must not exceed 100 characters"` |
| `admin_full_name` | String | **Mandatory** | 2–100 characters. Admin contact person name. | - | `"Admin full name must be at least 2 characters"` |
| `admin_email` | String | **Mandatory** | Valid RFC 5322 email address for admin login. | Standard email regex | `"Admin email must be a valid email address"` |
| `admin_phone` | String | Optional | Admin mobile number. | `/^(\+?[1-9]\d{7,14}\|03\d{9})$/` | `"Admin phone must be in valid E.164 format (e.g. +923001234567)"` |
| `admin_password` | String | **Mandatory** | Strong password regex (8+ chars, uppercase, lowercase, digit, special symbol). | `STRONG_PASSWORD_REGEX` | `"Password must be at least 8 characters long and contain at least one uppercase letter..."` |
| `nationality_code` | String | **Mandatory** | Exactly 2 uppercase letters. | `/^[A-Za-z]{2}$/` | `"Nationality code must be exactly 2 uppercase letters (e.g. PK)"` |

---

### 2.9 Create API Client (`POST /v1/organizations/me/api-clients`)

| Field | Type | Required? | Rules & Constraints | Backend Error Message |
|---|---|---|---|---|
| `name` | String | **Mandatory** | 2–100 characters. Descriptive label for system client. | `"API client name must be at least 2 characters"` |
| `scopes` | Array<String> | **Mandatory** | Non-empty array of OAuth2 scopes (e.g. `['fhir:read', 'fhir:write']`). | `"At least one scope must be provided"` |
| `organizationId` | String | Optional | Valid UUIDv4. Required only if user manages multiple facilities. | `"organizationId must be a valid UUIDv4"` |

---

## 3. Web Implementation: Next.js + Zod Schemas

Copy and paste this file into your Next.js project at `src/lib/validations/auth.ts`:

```typescript
import { z } from 'zod';

// Regex constants matching backend exactly
export const STRONG_PASSWORD_REGEX =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#^()_+\-=[\]{}|;:,.<>])[A-Za-z\d@$!%*?&#^()_+\-=[\]{}|;:,.<>]{8,}$/;

export const PHONE_REGEX = /^(\+?[1-9]\d{7,14}|03\d{9})$/;
export const CNIC_REGEX = /^\d{5}-?\d{7}-?\d{1}$/;
export const OTP_REGEX = /^\d{6}$/;
export const ISO2_COUNTRY_REGEX = /^[A-Za-z]{2}$/;

// ---------------------------------------------------------------------------
// 1. Patient Registration Schema
// ---------------------------------------------------------------------------
export const registerPatientSchema = z
  .object({
    email: z.string().email('Please enter a valid email address').optional().or(z.literal('')),
    phone: z
      .string()
      .regex(PHONE_REGEX, 'Please enter a valid mobile number (+923XXXXXXXXX or 03XXXXXXXXX)')
      .optional()
      .or(z.literal('')),
    password: z
      .string()
      .regex(
        STRONG_PASSWORD_REGEX,
        'Password must be at least 8 characters long and contain at least one uppercase letter, one lowercase letter, one number, and one special character'
      ),
    nationality_code: z
      .string()
      .regex(ISO2_COUNTRY_REGEX, 'Nationality code must be a 2-letter ISO country code (e.g. PK)'),
    fullName: z.string().min(2, 'Full name must be at least 2 characters long').optional().or(z.literal('')),
    givenName: z.string().min(1, 'First name is required').optional().or(z.literal('')),
    familyName: z.string().optional(),
    dateOfBirth: z
      .string()
      .refine((val) => {
        if (!val) return true;
        const d = new Date(val);
        const now = new Date();
        const min = new Date();
        min.setFullYear(now.getFullYear() - 125);
        return !isNaN(d.getTime()) && d <= now && d >= min;
      }, 'Date of birth must be a valid date in the past (within 125 years)')
      .optional(),
    gender: z.enum(['male', 'female', 'other', 'unknown']).default('unknown'),
    nationalId: z.string().optional(),
    acceptedTerms: z.literal(true, {
      errorMap: () => ({ message: 'You must accept the Terms of Service to register' }),
    }),
  })
  .refine((data) => (data.email && data.email.length > 0) || (data.phone && data.phone.length > 0), {
    message: 'Either email or phone number must be provided for registration',
    path: ['email'],
  })
  .refine(
    (data) => (data.fullName && data.fullName.length > 0) || (data.givenName && data.givenName.length > 0),
    {
      message: 'Either fullName or givenName must be provided',
      path: ['fullName'],
    }
  );

export type RegisterPatientInput = z.infer<typeof registerPatientSchema>;

// ---------------------------------------------------------------------------
// 2. Practitioner Registration Schema
// ---------------------------------------------------------------------------
export const registerPractitionerSchema = registerPatientSchema.and(
  z.object({
    registrationNumber: z
      .string()
      .min(3, 'Registration number must be at least 3 characters')
      .max(50, 'Registration number cannot exceed 50 characters'),
    category: z.enum([
      'psychiatrist',
      'clinical_psychologist',
      'counselling_psychologist',
      'psychotherapist',
      'counselor',
      'psychiatric_nurse',
      'psychiatric_social_worker',
      'school_counselor',
      'child_adolescent_specialist',
      'couples_family_therapist',
      'addiction_counselor',
      'occupational_therapist',
      'general_physician',
      'peer_support_worker',
    ]),
    registrationAuthority: z.string().default('PMDC').optional(),
    registrationCountry: z.string().regex(ISO2_COUNTRY_REGEX).default('PK').optional(),
    qualification: z.string().optional(),
    bio: z.string().optional(),
  })
);

export type RegisterPractitionerInput = z.infer<typeof registerPractitionerSchema>;

// ---------------------------------------------------------------------------
// 3. Login Schema
// ---------------------------------------------------------------------------
export const loginSchema = z.object({
  identifier: z.string().min(1, 'Email or phone number is required'),
  password: z.string().min(8, 'Password must be at least 8 characters long'),
  deviceToken: z.string().optional(),
  platform: z.enum(['android', 'ios', 'web']).default('web'),
});

export type LoginInput = z.infer<typeof loginSchema>;

// ---------------------------------------------------------------------------
// 4. Verify OTP Schema
// ---------------------------------------------------------------------------
export const verifyOtpSchema = z.object({
  userId: z.string().uuid('Invalid user UUID format'),
  code: z.string().regex(OTP_REGEX, 'OTP code must be exactly 6 numeric digits'),
  purpose: z.enum(['verify_account', 'reset_password']),
});

export type VerifyOtpInput = z.infer<typeof verifyOtpSchema>;

// ---------------------------------------------------------------------------
// 5. Reset Password Schema
// ---------------------------------------------------------------------------
export const resetPasswordSchema = z
  .object({
    userId: z.string().uuid('Invalid user UUID format'),
    code: z.string().regex(OTP_REGEX, 'OTP code must be exactly 6 numeric digits'),
    newPassword: z.string().regex(STRONG_PASSWORD_REGEX, 'Password does not meet security requirements'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

// ---------------------------------------------------------------------------
// 6. Organization Registration Schema (Hospitals & Clinics)
// ---------------------------------------------------------------------------
export const registerOrganizationSchema = z.object({
  name: z.string().min(2, 'Organization name must be at least 2 characters').max(255),
  type_code: z.enum(['hospital', 'clinic', 'laboratory', 'other'], {
    errorMap: () => ({ message: 'Please select a valid facility type (hospital, clinic, laboratory, other)' }),
  }),
  official_email: z.string().email('Please enter a valid official email address'),
  phone: z.string().regex(PHONE_REGEX, 'Please enter a valid official phone number'),
  address: z.string().max(500).optional(),
  registration_number: z.string().max(100).optional(),
  admin_full_name: z.string().min(2, 'Admin full name must be at least 2 characters').max(100),
  admin_email: z.string().email('Please enter a valid administrator email address'),
  admin_phone: z.string().regex(PHONE_REGEX, 'Please enter a valid mobile number').optional().or(z.literal('')),
  admin_password: z
    .string()
    .regex(
      STRONG_PASSWORD_REGEX,
      'Password must be at least 8 characters long and contain uppercase, lowercase, number, and special character'
    ),
  nationality_code: z.string().length(2, 'Nationality code must be exactly 2 letters (e.g. PK)').toUpperCase(),
});

export type RegisterOrganizationInput = z.infer<typeof registerOrganizationSchema>;

// ---------------------------------------------------------------------------
// 7. Create API Client Schema
// ---------------------------------------------------------------------------
export const createApiClientSchema = z.object({
  name: z.string().min(2, 'API client name must be at least 2 characters').max(100),
  scopes: z.array(z.string()).min(1, 'At least one scope must be provided'),
  organizationId: z.string().uuid('Invalid organization UUID format').optional(),
});

export type CreateApiClientInput = z.infer<typeof createApiClientSchema>;
```

---

## 4. Mobile Implementation: Flutter / Dart Validators

Copy and paste this utility class into your Flutter project at `lib/core/utils/validators.dart`:

```dart
class HealthDastaanValidators {
  static final RegExp _strongPasswordRegex = RegExp(
    r'^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&#^()_+\-=[\]{}|;:,.<>])[A-Za-z\d@$!%*?&#^()_+\-=[\]{}|;:,.<>]{8,}$',
  );

  static final RegExp _phoneRegex = RegExp(r'^(\+?[1-9]\d{7,14}|03\d{9})$');
  static final RegExp _cnicRegex = RegExp(r'^\d{5}-?\d{7}-?\d{1}$');
  static final RegExp _otpRegex = RegExp(r'^\d{6}$');
  static final RegExp _emailRegex = RegExp(
    r'^[a-zA-Z0-9.!#$%&’*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*$',
  );

  /// Validates strong password according to HealthDastaan requirements
  static String? validatePassword(String? value) {
    if (value == null || value.isEmpty) {
      return 'Password is required';
    }
    if (value.length < 8) {
      return 'Password must be at least 8 characters long';
    }
    if (!_strongPasswordRegex.hasMatch(value)) {
      return 'Password must contain uppercase, lowercase, number, and special character';
    }
    return null;
  }

  /// Validates email format
  static String? validateEmail(String? value, {bool required = false}) {
    if (value == null || value.trim().isEmpty) {
      return required ? 'Email is required' : null;
    }
    if (!_emailRegex.hasMatch(value.trim())) {
      return 'Please enter a valid email address';
    }
    return null;
  }

  /// Validates phone format (E.164 or PK 03XXXXXXXXX)
  static String? validatePhone(String? value, {bool required = false}) {
    if (value == null || value.trim().isEmpty) {
      return required ? 'Phone number is required' : null;
    }
    if (!_phoneRegex.hasMatch(value.trim())) {
      return 'Please enter a valid mobile number (e.g. +923001234567)';
    }
    return null;
  }

  /// Validates exactly 6 numeric digits for OTP
  static String? validateOtp(String? value) {
    if (value == null || value.trim().isEmpty) {
      return 'OTP code is required';
    }
    if (!_otpRegex.hasMatch(value.trim())) {
      return 'OTP code must be exactly 6 numeric digits';
    }
    return null;
  }

  /// Validates mandatory name
  static String? validateName(String? value, {String label = 'Name'}) {
    if (value == null || value.trim().isEmpty) {
      return '$label is required';
    }
    if (value.trim().length < 2) {
      return '$label must be at least 2 characters long';
    }
    return null;
  }

  /// Validates Pakistani CNIC format (optional or required)
  static String? validateCnic(String? value, {bool required = false}) {
    if (value == null || value.trim().isEmpty) {
      return required ? 'CNIC number is required' : null;
    }
    if (!_cnicRegex.hasMatch(value.trim())) {
      return 'CNIC must match format: 42101-1234567-1';
    }
    return null;
  }

  /// Validates practitioner registration / license number
  static String? validateRegistrationNumber(String? value) {
    if (value == null || value.trim().isEmpty) {
      return 'Registration number is required';
    }
    if (value.trim().length < 3 || value.trim().length > 50) {
      return 'Registration number must be between 3 and 50 characters';
    }
    return null;
  }
}
```

---

## 5. Backend Error Handling & Field Mapping

When making API calls via Axios (Web) or Dio (Flutter), use this parser to extract and bind error messages to individual form fields:

```typescript
// Web (Next.js): Extract field errors from backend response
export function parseBackendValidationErrors(errorResponse: any): Record<string, string> {
  const fieldErrors: Record<string, string> = {};
  const message = errorResponse?.data?.message;

  if (typeof message === 'string') {
    const errorList = message.split('; ');
    errorList.forEach((err) => {
      const lower = err.toLowerCase();
      if (lower.includes('email') || lower.includes('phone')) fieldErrors['email'] = err;
      if (lower.includes('password')) fieldErrors['password'] = err;
      if (lower.includes('fullname') || lower.includes('name')) fieldErrors['fullName'] = err;
      if (lower.includes('nationality')) fieldErrors['nationality_code'] = err;
      if (lower.includes('terms')) fieldErrors['acceptedTerms'] = err;
      if (lower.includes('otp') || lower.includes('code')) fieldErrors['code'] = err;
      if (lower.includes('registrationnumber')) fieldErrors['registrationNumber'] = err;
    });
  }

  return fieldErrors;
}
```

