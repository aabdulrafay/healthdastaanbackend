> ARCHIVED on 2026-12-05 – replaced by docs/01-requirements/AUTH_FLOWS.md and docs/03-api/guides/AUTH.md. Kept for history; do not use for development.

# HealthDastaan Authentication & Identity Specification

This document provides the complete technical specification of all database models, columns, attributes, DTO schemas, and workflows required to implement **Authentication (Login, Signup, OTP Verification, Password Reset, and Token Refresh)** for the HealthDastaan Backend.

---

## 1. Architecture & Security Standards

1. **Identifiers**: Users log in using either **`email`** or **`phone`** (both are unique; at least one is mandatory via CHECK constraint).
2. **Password Hashing**: Passwords must be hashed using **Argon2id** or **Bcrypt** (salt rounds ≥ 12) before persisting to `users.password_hash`. Raw passwords must **never** be logged or stored.
3. **CNIC Security**: CNIC numbers must **NEVER** be stored in plain text. Compute an HMAC-SHA256 hash using `CNIC_HMAC_SECRET` from `.env` and store exclusively in `patient_identifiers.value`.
4. **JWT Lifecycles**:
   - **Access Token**: Short-lived (15 minutes), signed with `JWT_ACCESS_SECRET`.
   - **Refresh Token**: Long-lived (7 days), signed with `JWT_REFRESH_SECRET`. Stored as a cryptographic hash in `refresh_tokens.token_hash` with `family_id` to detect token theft.
5. **Account Lockout Policy**: 5 consecutive failed login attempts locks the account for 15 minutes (`failed_login_count`, `locked_until`).

---

## 2. Login Workflow & Column Attributes

### 2.1 Login Input Payload
```json
{
  "identifier": "patient@example.com", // Or "+923001234567"
  "password": "SecurePassword123!",
  "deviceToken": "fcm_token_optional",
  "platform": "android" // "android" | "ios" | "web"
}
```

### 2.2 Database Columns Evaluated During Login

| Table | Column | Type | Nullable | Purpose in Login Flow |
|---|---|---|---|---|
| `users` | `id` | `UUID` | No | Primary Key; injected into JWT `sub` claim and RLS `app.user_id`. |
| `users` | `email` | `String` | Yes | Looked up (case-insensitive / lowercase) if identifier is email. |
| `users` | `phone` | `String` | Yes | Looked up if identifier is phone number (E.164 format). |
| `users` | `password_hash` | `String` | No | Compared against incoming plaintext password. |
| `users` | `nationality_code` | `String(2)` | Yes | ISO 3166-1 alpha-2 country code (e.g. `"PK"`, `"AE"`). |
| `users` | `role` | `UserRole` enum | No | Base role (`patient`, `practitioner`, `org_staff`, `admin`). Dynamic multi-role array `roles: string[]` returns user's active profile capabilities. User facility memberships and staff roles are returned in `user.organizations: []`. |
| `users` | `status` | `UserStatus` enum | No | Must be `active`. If `pending` or `pending_verification`, block and prompt for OTP. If `suspended` or `blocked`, reject with 403 Forbidden and return administrative `blockedReason`. |
| `users` | `blocked_reason` | `String` | Yes | Administrative reason when an account is suspended or blocked. |
| `users` | `blocked_at` | `Timestamptz` | Yes | Timestamp of when the account was blocked or suspended. |
| `users` | `blocked_by` | `UUID` | Yes | Administrator ID who initiated the block or suspension action. |
| `users` | `failed_login_count` | `Int` | No | Incremented on bad password. Reset to `0` on successful authentication. |
| `users` | `locked_until` | `Timestamptz` | Yes | If `locked_until > NOW()`, reject request with `ACCOUNT_LOCKED`. |
| `users` | `mfa_enabled` | `Boolean` | No | If `true`, return temporary session token requiring TOTP 2FA code. |
| `users` | `mfa_secret_encrypted` | `String` | Yes | Decrypted to verify TOTP code if MFA is enabled. |
| `users` | `last_login_at` | `Timestamptz` | Yes | Updated to `NOW()` upon successful authentication. |
| `users` | `locale` | `String` | No | User's language preference (default `"en"`). |
| `users` | `timezone` | `String` | No | Timezone for localized scheduling (default `"Asia/Karachi"`). |

### 2.3 Post-Login Token Generation (`refresh_tokens` table)

Upon successful password verification, a refresh token record is created:

| Table | Column | Type | Description |
|---|---|---|---|
| `refresh_tokens` | `id` | `UUID` | Primary Key. |
| `refresh_tokens` | `user_id` | `UUID` | Foreign Key to `users.id` (`onDelete: Cascade`). |
| `refresh_tokens` | `token_hash` | `String` | SHA-256 hash of the generated refresh token. |
| `refresh_tokens` | `family_id` | `UUID` | Identifies the token lineage; used to detect and revoke stolen token reuse. |
| `refresh_tokens` | `user_agent` | `String?` | Device browser / client app telemetry. |
| `refresh_tokens` | `ip_address` | `String?` | Client IP address. |
| `refresh_tokens` | `expires_at` | `Timestamptz` | Expiration timestamp (`NOW() + 7 days`). |
| `refresh_tokens` | `revoked_at` | `Timestamptz?` | Set when logged out or replaced. |
| `refresh_tokens` | `replaced_by_id` | `UUID?` | Pointer to new token upon refresh rotation. |

---

## 3. Signup Workflows, Dual Role Support & Column Attributes

HealthDastaan supports **Dual Role Accounts**: a single `users` record can be linked simultaneously to a `patients` record and a `practitioners` record. If an existing user registers with their credentials for the second role, the system verifies their password and attaches the new profile rather than rejecting with conflict.

Signup workflow:
1. **Account Evaluation**: If new user, insert into `users`. If existing user with missing role, authenticate password and link role.
2. **Profile Creation**: Insert into the role-specific profile table (`patients` or `practitioners`).
3. **Identifier Creation**: E.164 phone and dynamic national ID (HMAC-SHA256 for `PK-CNIC` or `PASSPORT`).
4. **Verification Code Dispatch**: Generate OTP in `verification_codes`.

Signup is a two-step transaction:
1. **Account Creation**: Insert into `users`.
2. **Profile Creation**: Insert into the role-specific profile table (`patients` or `practitioners`).
3. **Verification Code Dispatch**: Generate OTP in `verification_codes`.

---

### 3.1 Patient Signup

#### Step A: `users` Table
| Column | Value / Rule |
|---|---|
| `role` | `'patient'` |
| `nationality_code` | ISO 3166-1 alpha-2 code (e.g. `"PK"`, `"AE"`, `"US"`) |
| `email` | Unique email (lowercase) |
| `phone` | Unique mobile number (`+92...`) |
| `password_hash` | Hash of incoming password |
| `status` | `'pending_verification'` |
| `locale` | `"en"` or `"ur"` |
| `timezone` | `"Asia/Karachi"` |

#### Step B: `patients` Table
| Column | Type | Nullable | Description |
|---|---|---|---|
| `id` | `UUID` | No | Generated Master PHR Patient ID. |
| `user_id` | `UUID` | Yes | FK linking to `users.id` (1:1 relation). |
| `given_name` | `String` | No | First name (FHIR `HumanName.given`). |
| `family_name` | `String` | No | Last name (FHIR `HumanName.family`). |
| `dob` | `Date` | Yes | Date of birth (`YYYY-MM-DD`). |
| `gender` | `Gender` | No | `male`, `female`, `other`, `unknown` (default `unknown`). |
| `blood_type` | `String` | Yes | Blood group (e.g. `"O+"`, `"B-"`). |
| `created_by_organization_id` | `UUID` | Yes | System Org ID (`00000000-0000-4000-8000-000000000001`). |

#### Step C: `patient_identifiers` Table (CNIC Storage)
| Column | Type | Nullable | Value / Rule |
|---|---|---|---|
| `id` | `UUID` | No | Primary Key. |
| `patient_id` | `UUID` | No | FK to `patients.id`. |
| `organization_id` | `UUID` | Yes | System Org ID. |
| `id_type` | `IdentifierType` | No | `'cnic_hash'` |
| `system` | `String` | No | `"urn:healthdastaan:identifier:cnic-hmac"` |
| `value` | `String` | No | `HMAC_SHA256(raw_cnic, CNIC_HMAC_SECRET)` |
| `verified_status` | `VerifiedStatus` | No | `'unverified'` |

---

### 3.2 Practitioner Signup

#### Step A: `users` Table
- `role`: `'practitioner'`
- `status`: `'pending_verification'`

#### Step B: `practitioners` Table
| Column | Type | Nullable | Description |
|---|---|---|---|
| `id` | `UUID` | No | Practitioner Profile ID. |
| `user_id` | `UUID` | No | FK linking to `users.id` (unique). |
| `given_name` | `String` | No | Practitioner first name. |
| `family_name` | `String` | No | Practitioner last name. |
| `gender` | `Gender` | No | `male`, `female`, `other`, `unknown`. |
| `registration_number` | `String` | No | Medical license number (e.g., PMDC license). |
| `registration_authority`| `String` | Yes | Licensing body (default `"PMDC"`). |
| `category` | `PractitionerCategory` | No | Specialty: `psychiatrist`, `clinical_psychologist`, `general_physician`, etc. |
| `qualification` | `String` | Yes | Degree qualifications (e.g., `"MBBS, FCPS"`). |
| `bio` | `String` | Yes | Professional biography. |
| `registration_country` | `String(2)` | Yes | ISO 3166-1 alpha-2 country of licensing (default `"PK"`). |
| `verified` | `Boolean` | No | Direct verification flag (default `false`). |
| `verification_status` | `ApprovalStatus` | No | `'pending'` (requires administrative credential review). |

#### Step C: `practitioner_credentials` Table (License Upload)
| Column | Type | Description |
|---|---|---|
| `practitioner_id` | `UUID` | FK to `practitioners.id`. |
| `doc_type` | `String` | E.g. `"pmdc_license"`, `"degree"`. |
| `file_key` | `String` | Cloudflare R2 object storage key. |
| `file_name` | `String` | Uploaded filename. |
| `content_type` | `String` | E.g. `"application/pdf"`, `"image/jpeg"`. |
| `size_bytes` | `Int` | File size in bytes. |
| `status` | `ApprovalStatus` | `'pending'`. |

---

### 3.3 Organization Staff Onboarding (`organization_members` table)

Created when an organization owner/admin invites staff:

| Column | Type | Description |
|---|---|---|
| `user_id` | `UUID` | FK to `users.id`. |
| `organization_id` | `UUID` | FK to `organizations.id`. |
| `staff_role` | `OrgStaffRole` | `'owner'`, `'admin'`, or `'staff'`. |
| `status` | `MemberStatus` | `'invited'` ➔ updated to `'active'` after first login. |

---

## 4. Verification & OTP Workflow (`verification_codes` table)

Used for **Account Activation** (`verify_account`) and **Forgot Password** (`reset_password`).

| Column | Type | Nullable | Description |
|---|---|---|---|
| `id` | `UUID` | No | Primary Key. |
| `user_id` | `UUID` | No | FK to `users.id` (`onDelete: Cascade`). |
| `channel` | `VerificationChannel` | No | `'email'` or `'phone'`. |
| `purpose` | `VerificationPurpose` | No | `'verify_account'` or `'reset_password'`. |
| `code_hash` | `String` | No | SHA-256 hash of the 6-digit OTP (never plain text). |
| `attempts` | `Int` | No | Failed verification attempts (max 5 before invalidation). |
| `expires_at` | `Timestamptz` | No | Expiration timestamp (typically `NOW() + 10 minutes`). |
| `consumed_at` | `Timestamptz` | Yes | Timestamp when successfully used (single-use OTP). |

### Verification Rule:
When verified:
1. `verification_codes.consumed_at` is set to `NOW()`.
2. In `users`:
   - Set `email_verified_at = NOW()` (or `phone_verified_at`).
   - If status was `pending_verification`, update `status = 'active'`.

---

## 5. Token Rotation & Stolen Token Replay Detection

```text
Client Request                Backend                           Database (refresh_tokens)
     │                           │                                         │
     │── Refresh (token_A) ─────▶│                                         │
     │                           │── SELECT by token_hash ────────────────▶│
     │                           │◀─ Record found (family_id, revoked_at) ─│
     │                           │                                         │
     │                           │ [If revoked_at IS NOT NULL]             │
     │                           │ ──> TOKEN REUSE DETECTED!               │
     │                           │ ──> Revoke ALL tokens in family_id! ───▶│
     │                           │ ◀── Reject with 401 Unauthorized        │
     │                           │                                         │
     │                           │ [If valid & unexpired]                  │
     │                           │ ──> Mark token_A revoked_at = NOW() ───▶│
     │                           │ ──> Insert token_B (same family_id) ───▶│
     │◀─ Return (new tokens) ────│                                         │
```

---

## 6. Ready-to-Use TypeScript DTOs (NestJS / Class-Validator)

Save these into `src/modules/auth/dto/` when implementing the auth module:

### 6.1 `login.dto.ts`
```typescript
import { IsNotEmpty, IsString, IsOptional, IsEnum, MinLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class LoginDto {
  @ApiProperty({ example: 'patient@example.com', description: 'User email or phone number' })
  @IsNotEmpty()
  @IsString()
  identifier: string;

  @ApiProperty({ example: 'SecurePassword123!', description: 'Plaintext password' })
  @IsNotEmpty()
  @IsString()
  @MinLength(8)
  password: string;

  @ApiPropertyOptional({ example: 'fcm_device_token_abc' })
  @IsOptional()
  @IsString()
  deviceToken?: string;

  @ApiPropertyOptional({ enum: ['android', 'ios', 'web'], example: 'android' })
  @IsOptional()
  @IsEnum(['android', 'ios', 'web'])
  platform?: 'android' | 'ios' | 'web';
}
```

### 6.2 `register-patient.dto.ts`
```typescript
import { IsEmail, IsNotEmpty, IsOptional, IsString, MinLength, Matches, IsEnum, IsDateString } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class RegisterPatientDto {
  @ApiPropertyOptional({ example: 'patient@example.com' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: '+923001234567' })
  @IsOptional()
  @Matches(/^\+92[0-9]{10}$/, { message: 'Phone must be a valid Pakistani number (+923XXXXXXXXX)' })
  phone?: string;

  @ApiProperty({ example: 'SecurePassword123!', minLength: 8 })
  @IsNotEmpty()
  @IsString()
  @MinLength(8)
  password: string;

  @ApiProperty({ example: 'Fatima' })
  @IsNotEmpty()
  @IsString()
  givenName: string;

  @ApiProperty({ example: 'Khan' })
  @IsNotEmpty()
  @IsString()
  familyName: string;

  @ApiPropertyOptional({ example: '1995-08-14' })
  @IsOptional()
  @IsDateString()
  dob?: string;

  @ApiPropertyOptional({ enum: ['male', 'female', 'other', 'unknown'], default: 'unknown' })
  @IsOptional()
  @IsEnum(['male', 'female', 'other', 'unknown'])
  gender?: 'male' | 'female' | 'other' | 'unknown';

  @ApiPropertyOptional({ example: '42101-1234567-1', description: 'Raw CNIC (hashed before storage)' })
  @IsOptional()
  @Matches(/^[0-9]{5}-[0-9]{7}-[0-9]$/, { message: 'CNIC must match XXXXX-XXXXXXX-X format' })
  cnic?: string;
}
```

### 6.3 `verify-otp.dto.ts`
```typescript
import { IsNotEmpty, IsString, IsEnum, Length } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class VerifyOtpDto {
  @ApiProperty({ example: 'c0000000-0000-4000-8000-000000000001' })
  @IsNotEmpty()
  @IsString()
  userId: string;

  @ApiProperty({ example: '123456', minLength: 6, maxLength: 6 })
  @IsNotEmpty()
  @IsString()
  @Length(6, 6)
  code: string;

  @ApiProperty({ enum: ['verify_account', 'reset_password'] })
  @IsEnum(['verify_account', 'reset_password'])
  purpose: 'verify_account' | 'reset_password';
}
```

---

## 7. Summary Checklist for Implementation

- [x] Check `users.email` and `users.phone` uniqueness before insert.
- [x] Ensure at least one contact method (`email` or `phone`) is provided.
- [x] Hash password with `argon2` or `bcrypt` before storing in `users.password_hash`.
- [x] Check if `users.locked_until > NOW()` before validating password.
- [x] Increment `failed_login_count` on incorrect password; lock if `failed_login_count >= 5`.
- [x] Reject login and JWT access if user status is `suspended` or `blocked` with explicit administrative reason.
- [x] Automatically revoke all active refresh tokens upon account suspension or blocking.
- [x] Multi-admin RBAC with `admin_profiles` supporting `super_admin`, `verification_admin`, `support_admin`, `compliance_admin`, and `api_control_admin`.
- [x] Dynamic feature flags (`system_feature_flags`) with in-memory caching and 503 guard interception.
- [x] Hash CNIC with `crypto.createHmac('sha256', CNIC_HMAC_SECRET)` before storing in `patient_identifiers`.
- [x] Create `refresh_tokens` record with random UUID `family_id` upon login.
- [x] Set `users.last_login_at = new Date()` upon login.
- [x] All security state transitions and admin actions audited to append-only `audit_log`.






