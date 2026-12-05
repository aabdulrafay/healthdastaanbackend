# Input Validation Specification

> **Status:** Current · **Last updated:** 2026-12-05 · **Owner:** Abdul Rafay · **Source of truth for:** Backend DTO validation rules, custom validators, and file upload constraints derived from source code

All incoming HTTP payloads pass through the global NestJS `ValidationPipe` (`src/main.ts`):
- `whitelist: true` — identifies properties without `class-validator` decorators for whitelist enforcement.
- `forbidNonWhitelisted: true` — rejects unknown keys with `400 BAD_REQUEST`.
- `transform: true` with `enableImplicitConversion: false` — prevents silent type coercion.

Client validation (Zod in Next.js, Dart validators in Flutter) exists solely for user experience; the backend rules below are authoritative.

---

## 1. Custom Validators (`src/common/validators/`)

| Validator | Source File | Enforced Rules |
|---|---|---|
| **`@IsStrongPassword()`** | `is-strong-password.validator.ts` | Minimum `8` characters; at least 1 uppercase (`A-Z`), 1 lowercase (`a-z`), 1 digit (`0-9`), and 1 special character (`@$!%*?&#^()_+-=[]{}|;:,.<>`) |
| **`@IsPastDate(maxYearsAgo)`** | `is-past-date.validator.ts` | Valid ISO date strictly in the past and within `maxYearsAgo` (used with `125` years for patient/practitioner DOB) |
| **`@RequireAtLeastOne(fields)`** | `require-at-least-one.validator.ts` | Class-level constraint requiring at least one listed property to be non-empty (e.g., `['email', 'phone']` and `['fullName', 'givenName']`) |
| **`FileUploadValidator`** | `file-upload.validator.ts` | Max `5 MB` (`5 * 1024 * 1024` bytes); MIME allowlist `['application/pdf', 'image/jpeg', 'image/png']`; SVG rejected unconditionally; binary magic-byte header verification (`%PDF`, `0xFF 0xD8 0xFF`, `0x89 PNG`) |

---

## 2. Field Validation Matrix (By Domain DTO)

### 2.1 Auth & Identity Registration (`src/modules/auth/dto/`)

| Field | DTO(s) | Validation Rules in Code |
|---|---|---|
| `email` | `RegisterPatientDto`, `RegisterPractitionerDto` | `@IsOptional()`, `@IsEmail()`; required if `phone` omitted (`@RequireAtLeastOne(['email', 'phone'])`) |
| `phone` | `RegisterPatientDto`, `RegisterPractitionerDto` | `@IsOptional()`, `@Matches(/^(\+?[1-9]\d{7,14}|03\d{9})$/)` (E.164 or Pakistani `03XXXXXXXXX` mobile) |
| `password` | `RegisterPatientDto`, `RegisterPractitionerDto` | `@IsNotEmpty()`, `@IsStrongPassword()` |
| `nationality_code` / `nationalityCode` | `RegisterPatientDto`, `RegisterPractitionerDto` | `nationality_code` `@IsNotEmpty()`, `@Length(2, 2)`, `@Matches(/^[A-Za-z]{2}$/)` |
| `fullName` / `givenName` / `familyName` | `RegisterPatientDto`, `RegisterPractitionerDto` | `@RequireAtLeastOne(['fullName', 'givenName'])`; `fullName` `@MinLength(2)`; `givenName` `@MinLength(1)` |
| `dateOfBirth` / `dob` | `RegisterPatientDto`, `RegisterPractitionerDto` | `@IsOptional()`, `@IsDateString()`, `@IsPastDate(125)` (`YYYY-MM-DD`) |
| `gender` | `RegisterPatientDto`, `RegisterPractitionerDto` | `@IsOptional()`, `@IsEnum(['male', 'female', 'other', 'unknown'])` |
| `nationalId` / `cnic` | `RegisterPatientDto`, `RegisterPractitionerDto` | `@IsOptional()`, `@IsString()`, `@Length(4, 30)` *(normalized to 13 digits when Pakistani CNIC)* |
| `acceptedTerms` | `RegisterPatientDto`, `RegisterPractitionerDto` | `@IsOptional()`, `@IsBoolean()`, `@Equals(true)` |
| `registrationNumber` | `RegisterPractitionerDto` | `@IsNotEmpty()`, `@IsString()`, `@Length(3, 50)` |
| `category` | `RegisterPractitionerDto` | `@IsNotEmpty()`, `@IsEnum(PractitionerCategoryDto)` (14 categories) |

### 2.2 Organizations (`RegisterOrganizationDto` — `src/modules/organizations/dto/`)

| Field | Validation Rules in Code |
|---|---|
| `name` | `@IsNotEmpty()`, `@MinLength(2)`, `@MaxLength(255)` |
| `type_code` | `@IsNotEmpty()`, `@IsIn(['hospital', 'clinic', 'laboratory', 'other'])` |
| `official_email` | `@IsNotEmpty()`, `@IsEmail()`, `@MaxLength(255)` |
| `phone` | `@IsNotEmpty()`, `@Matches(/^(\+?[1-9]\d{7,14}|03\d{9})$/)` |
| `address` | `@IsOptional()`, `@MaxLength(500)` |
| `registration_number` | `@IsOptional()`, `@MaxLength(100)` |
| `admin_full_name` | `@IsNotEmpty()`, `@MinLength(2)`, `@MaxLength(100)` |
| `admin_email` | `@IsNotEmpty()`, `@IsEmail()`, `@MaxLength(255)` |
| `admin_phone` | `@IsOptional()`, `@Matches(/^(\+?[1-9]\d{7,14}|03\d{9})$/)` |
| `admin_password` | `@IsNotEmpty()`, `@IsStrongPassword()` |
| `nationality_code` | `@IsNotEmpty()`, `@Length(2, 2)` |

### 2.3 PHR Contacts, Identifiers & Consents

| DTO | Field | Validation Rules in Code |
|---|---|---|
| `CreateContactDto` / `UpdateContactDto` | `name` | `@MaxLength(120)` |
| `CreateContactDto` / `UpdateContactDto` | `relationship` | `@MaxLength(60)` |
| `CreateContactDto` / `UpdateContactDto` | `phone` | `@Matches(/^\+?[1-9]\d{6,14}$/)` (7–15 digits, optional `+`) |
| `CreateIdentifierDto` | `idType` | `@IsEnum(IdentifierType)` |
| `CreateIdentifierDto` | `system`, `value` | `@IsNotEmpty()`, `@MaxLength(255)` (trimmed) |
| `GrantConsentDto` | `granteeType` | `@IsEnum(ConsentGranteeType)` (`organization`, `practitioner`) |
| `GrantConsentDto` | `granteeId` | `@IsUUID('4')` |
| `GrantConsentDto` | `dataType` | `@IsEnum(ConsentDataType)` |
| `GrantConsentDto` | `purpose` | `@IsEnum(ConsentPurpose)` |
| `GrantConsentDto` | `accessType` | `@IsOptional()`, `@IsEnum(ConsentAccessType)` (`read`, `write`) |
| `GrantConsentDto` | `periodStart`, `periodEnd` | `@IsISO8601({ strict: false })` (`periodEnd` required) |
| `GrantConsentDto` | `notes` | `@IsOptional()`, `@MaxLength(500)` |

---

## 3. Known Validation Gaps (Tracked in `DEFECTS.md`)

- **`S2-07`**: `CreateAllergyDto` lacks `category`, `type`, `criticality`, `verificationStatus`; `CreateObservationDto` lacks LOINC `codeSystem` allowlist and UCUM `unitCode` enforcement.
- **Cross-App Alignment (`S2-1` / `U1`)**: Standardized Pakistani CNIC (`13` digits, `XXXXX-XXXXXXX-X`) and phone (`+923XXXXXXXXX`) normalization rules across Mobile, Web, and Admin will be codified in `01-requirements/AUTH_FLOWS.md`.

## 4. Sign-in, verification and recovery payloads

| Operation | Client input and service checks |
| --- | --- |
| Login | Required non-empty string `identifier` and string `password` with at least eight characters. Optional string `deviceToken` and platform `android`, `ios` or `web`. |
| Verify OTP | `code` must be a six-digit string and `purpose` must be `verify_account` or `reset_password`. Supply a UUID v4 `challengeId` or `userId`, or an `identifier`, according to the flow. Auth logic checks expiry and caps failed attempts. |
| Resend or request recovery OTP | Required string `identifier`. Resend also accepts `purpose` and defaults to `verify_account`. |
| Reset password | Identify the account by `identifier` or legacy UUID v4 `userId`. Supply the six-digit string `code` and `newPassword` satisfying `IsStrongPassword`. |
| Refresh | Required non-empty string `refreshToken`. The service validates the stored credential and rotates it. |

For inline validation, trim ordinary text inputs and omit absent optional fields where the DTO permits omission. Preserve passwords and OTP strings as entered. Use a safe localized fallback when a server error cannot be attributed to an input, and retain the request ID for support without logging sensitive values.
