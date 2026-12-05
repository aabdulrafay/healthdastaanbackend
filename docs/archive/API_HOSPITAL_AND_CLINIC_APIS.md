> ARCHIVED on 2026-12-05 – replaced by docs/03-api/guides/ORGANIZATIONS.md and docs/03-api/guides/SHARED.md. Kept for history; do not use for development.

# HealthDastaan API Specification — Hospital & Clinic (Organization) Management

> **Version**: 1.0.0  
> **Base URL**: `https://api.healthdastaan.com/v1` (Production) / `http://localhost:3000/v1` (Development)  
> **Interactive Swagger UI**: `/v1/docs`  
> **Standard**: HL7 FHIR R4 Ready, Multi-Tenant Healthcare Monolith Monolith, OAuth2 Machine-to-Machine

---

## 1. Domain Architecture Overview

In HealthDastaan, every clinical encounter, appointment, and observation belongs to an **Organization** (`organizations` table). Healthcare facilities operate as first-class multi-tenant entities categorized into:
- `hospital`: Tertiary, secondary, or general hospitals with multi-department clinical staff.
- `clinic`: Outpatient practices, group practices, or private specialist consultation suites.
- `laboratory`: Diagnostic imaging centers, pathology laboratories, and blood banks.
- `other`: Allied healthcare providers, rehabilitation centers, and specialized clinics.

### 1.1 Key Principles & Access Control
1. **Pending Registration Gate**: Any healthcare facility registered via `POST /v1/organizations/register` starts in `pending` status.
2. **Platform Admin Verification**: A facility cannot provision OAuth2 API clients or engage in clinical transactions until an authorized Platform Administrator (`super_admin` or `verification_admin`) verifies its regulatory credentials and transitions it to `verified`.
3. **Multi-Tenant Memberships**: Users can belong to multiple facilities with distinct administrative roles (`owner`, `admin`, `staff`).
4. **Universal Facility Rule (Independent Doctors)**: Independent practitioners registering on the platform are automatically scaffolded with an individual clinic practice (`isIndividual: true`, `status: 'verified'`) with role `owner`.
5. **OAuth2 System-to-System Integrations**: Verified organizations can provision API clients with client credentials grant (`client_id` + `client_secret`) for machine-to-machine FHIR and EHR interoperability.

---

## 2. API Endpoints Catalog

| Method | Path | Access Control | Description |
|---|---|---|---|
| `POST` | `/organizations/register` | Public (Flag: `organizations.register`) | Register healthcare organization & owner |
| `GET` | `/organizations/me/api-clients` | JWT (`owner`, `admin`, `staff`) | List facility API clients |
| `POST` | `/organizations/me/api-clients` | JWT (`owner`, `admin`) | Provision OAuth2 API Client & Secret |
| `DELETE` | `/organizations/me/api-clients/:id` | JWT (`owner`, `admin`) | Revoke facility API client credential |
| `POST` | `/auth/client-credentials` | Public (Client Credentials) | Exchange credentials for FHIR access token |
| `GET` | `/admin/organizations` | `super_admin`, `verification_admin` | Directory of facilities with status filters |
| `GET` | `/admin/organizations/:id` | `super_admin`, `verification_admin` | Full facility details, members & clients |
| `PATCH` | `/admin/organizations/:id/status` | `super_admin`, `verification_admin` | Approve, reject, or suspend organization |

---

## 3. Detailed Endpoint Specifications

### 3.1 Organization Registration

Creates a new healthcare facility in `pending` status, registers its primary administrative account, links the owner in `organization_members`, dispatches an admin OTP verification email, and sends an organization registration confirmation email (`organization-email.template.ts`).

- **Endpoint**: `POST /v1/organizations/register`
- **Feature Flag Key**: `organizations.register` (returns HTTP 503 if disabled)
- **Rate Limit**: 10 requests / min / IP

#### Request Headers
```http
Content-Type: application/json
```

#### Request Body Schema
```json
{
  "name": "Shifa International Hospital Islamabad",
  "type_code": "hospital",
  "official_email": "info@shifa.pk",
  "phone": "+92518463000",
  "address": "Pitras Bukhari Road, Sector H-8/4, Islamabad",
  "registration_number": "IHRA-2023-8841",
  "admin_full_name": "Dr. Zeeshan Haider",
  "admin_email": "zeeshan.haider@shifa.pk",
  "admin_phone": "+923001234567",
  "admin_password": "HospitalAdminSecret!2026",
  "nationality_code": "PK"
}
```

#### Field Specifications & Validation Rules
| Field | Type | Required | Rules & Constraints |
|---|---|---|---|
| `name` | String | Yes | 2–255 characters, legal entity name |
| `type_code` | Enum | Yes | Exactly one of: `hospital`, `clinic`, `laboratory`, `other` |
| `official_email` | String | Yes | Valid RFC 5322 email, unique across `organizations` |
| `phone` | String | Yes | E.164 phone or Pakistani landline (`+9251...`) |
| `address` | String | No | Max 500 characters, physical street location |
| `registration_number` | String | No | Max 100 characters, regulatory license (IHRA, PHC, etc.) |
| `admin_full_name` | String | Yes | 2–100 characters |
| `admin_email` | String | Yes | Valid email, unique across `users` |
| `admin_phone` | String | No | E.164 phone format (`+923001234567`) |
| `admin_password` | String | Yes | Production policy: 8–128 chars, $\ge 1$ uppercase, $\ge 1$ lowercase, $\ge 1$ digit, $\ge 1$ special character |
| `nationality_code` | String | Yes | ISO 3166-1 alpha-2 uppercase string (`PK`) |

#### Successful Response (`201 Created`)
```json
{
  "organization": {
    "id": "32f6a77c-f791-42a9-a357-71ed30b22ce4",
    "name": "Shifa International Hospital Islamabad",
    "type_code": "hospital",
    "status": "pending",
    "official_email": "info@shifa.pk",
    "phone": "+92518463000"
  },
  "admin": {
    "id": "3ae1ceec-08f3-4d69-a367-1ea5d28cbcfd",
    "email": "zeeshan.haider@shifa.pk",
    "full_name": "Dr. Zeeshan Haider",
    "role": "owner"
  },
  "message": "Organization registered successfully. Please verify your OTP. Platform Admin approval is required before the organization can fully use the system."
}
```

#### Error Responses
- `400 Bad Request`: Validation failure on email, password strength, or missing required fields.
- `409 Conflict`: `An organization with this official email already exists` or `A user with this admin email or phone number already exists`.
- `503 Service Unavailable`: Feature flag `organizations.register` is disabled by admin.

---

### 3.2 Platform Admin Review & Facility Verification

Platform Administrators verify hospital credentials, physical facilities, and licenses before unlocking live system capabilities.

#### List Healthcare Organizations
- **Endpoint**: `GET /v1/admin/organizations`
- **Authorized Roles**: `super_admin`, `verification_admin`
- **Query Parameters**:
  - `page`: Integer (default: 1)
  - `limit`: Integer (default: 20, max: 100)
  - `status`: Optional filter (`pending`, `verified`, `suspended`, `rejected`)
  - `search`: Search across facility name, official email, registration number, or phone.

```http
GET /v1/admin/organizations?status=pending&limit=10 HTTP/1.1
Authorization: Bearer <SUPER_ADMIN_JWT>
```

#### Response (`200 OK`)
```json
{
  "items": [
    {
      "id": "32f6a77c-f791-42a9-a357-71ed30b22ce4",
      "name": "Shifa International Hospital Islamabad",
      "typeCode": "hospital",
      "status": "pending",
      "contactEmail": "info@shifa.pk",
      "contactPhone": "+92518463000",
      "registrationNumber": "IHRA-2023-8841",
      "city": null,
      "address": "Pitras Bukhari Road, Sector H-8/4, Islamabad",
      "country": "PK",
      "createdAt": "2026-10-28T12:42:36.778Z",
      "members": [
        {
          "id": "mem-uuid-1",
          "staffRole": "owner",
          "status": "active",
          "user": {
            "id": "3ae1ceec-08f3-4d69-a367-1ea5d28cbcfd",
            "email": "zeeshan.haider@shifa.pk",
            "role": "org_staff"
          }
        }
      ],
      "_count": {
        "members": 1,
        "apiClients": 0
      }
    }
  ],
  "meta": {
    "page": 1,
    "limit": 10,
    "total": 1,
    "totalPages": 1
  }
}
```

#### Inspect Full Facility Details
- **Endpoint**: `GET /v1/admin/organizations/:id`
- **Authorized Roles**: `super_admin`, `verification_admin`
- Returns complete facility record, all associated staff members, and provisioned API clients.

#### Approve, Reject, or Suspend Facility
- **Endpoint**: `PATCH /v1/admin/organizations/:id/status`
- **Authorized Roles**: `super_admin`, `verification_admin`
- **Request Body**:
  ```json
  {
    "status": "verified",
    "reason": "IHRA healthcare provider license verified via official register."
  }
  ```
  *(Status accepts: `verified`, `rejected`, `suspended`, `pending`, or action aliases `approve`, `reject`, `suspend`)*
  > **Security & Validation Rules (ADR-BE-002)**:
  > - `reason` is **required** and must be at least 5 characters long (max 500 characters).
  > - **Cascade Token Revocation & Kill-Switch**: Setting status to `suspended` or `rejected` automatically invalidates all active OAuth2 client credentials (`status = 'revoked'`, `revokedAt = NOW()`) in `api_clients` for that facility.
  > - **Transactional Status Email**: Dispatches an automated status update notification email to the facility's official email address (`organization-email.template.ts`).
  > - Automatically logged to append-only `audit_log` under event code `ORGANIZATION_STATUS_UPDATED`.

#### Response (`200 OK`)
```json
{
  "id": "32f6a77c-f791-42a9-a357-71ed30b22ce4",
  "name": "Shifa International Hospital Islamabad",
  "status": "verified",
  "previousStatus": "pending",
  "updatedAt": "2026-10-28T12:42:44.706Z"
}
```

---

### 3.3 Organization Members & Profile Synchronization

When any user logs into HealthDastaan (`POST /v1/auth/login`) or fetches their live profile (`GET /v1/auth/me`), their memberships in hospitals and clinics are returned:

```json
{
  "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "refreshToken": "d9b2d63d-a233-4123-8478-f99a987d6e42",
  "user": {
    "id": "3ae1ceec-08f3-4d69-a367-1ea5d28cbcfd",
    "roles": ["org_staff", "org_owner"],
    "role": "org_staff",
    "nationality_code": "PK",
    "status": "active",
    "email": "zeeshan.haider@shifa.pk",
    "fullName": "Dr. Zeeshan Haider",
    "organizations": [
      {
        "id": "32f6a77c-f791-42a9-a357-71ed30b22ce4",
        "name": "Shifa International Hospital Islamabad",
        "typeCode": "hospital",
        "role": "owner",
        "status": "verified"
      }
    ]
  }
}
```

---

### 3.4 OAuth2 API Clients (EHR / FHIR Integration)

Healthcare organizations can generate machine-to-machine API credentials to integrate local Electronic Health Record (EHR) systems, Laboratory Information Systems (LIS), and automated appointment sync workers.

#### Create API Client
- **Endpoint**: `POST /v1/organizations/me/api-clients`
- **Authorized Facility Roles**: `owner`, `admin`
- **Prerequisite**: Facility must be in `verified` status.
- **Request Body**:
  ```json
  {
    "name": "Main Hospital FHIR Connector",
    "scopes": ["fhir:read", "fhir:write", "appointments:read"],
    "organizationId": "32f6a77c-f791-42a9-a357-71ed30b22ce4"
  }
  ```
  *(Note: `organizationId` is optional if the user belongs to only one organization)*

#### Response (`201 Created`)
```json
{
  "id": "30db4abf-3158-4ee0-8806-aa16709f1937",
  "organizationId": "32f6a77c-f791-42a9-a357-71ed30b22ce4",
  "name": "Main Hospital FHIR Connector",
  "clientId": "hd_live_9a7b8c1d2e3f4a5b6c7d8e9f",
  "clientSecret": "hd_sec_4f9a12bc890e71d3e5a7b9c1d2e3f4a5b6c7d8e9f0123456",
  "scopes": [
    "fhir:read",
    "fhir:write",
    "appointments:read"
  ],
  "status": "active",
  "createdAt": "2026-10-28T12:42:46.360Z",
  "warning": "Store this clientSecret securely. It will never be shown again."
}
```

#### List API Clients
- **Endpoint**: `GET /v1/organizations/me/api-clients?organizationId=32f6a77c-f791-42a9-a357-71ed30b22ce4`
- **Authorized Facility Roles**: `owner`, `admin`, `staff`
- Returns all provisioned integration credentials with secrets masked.

#### Revoke API Client
- **Endpoint**: `DELETE /v1/organizations/me/api-clients/:id`
- **Authorized Facility Roles**: `owner`, `admin`
- Transitions status to `revoked` and records `revokedAt`. All future authentication attempts with this client ID are rejected immediately.

---

### 3.5 OAuth2 Client Credentials Grant

External hospital servers exchange provisioned `clientId` and `clientSecret` for a short-lived machine-to-machine JWT access token.

- **Endpoint**: `POST /v1/auth/client-credentials`
- **Auth Type**: Public (Client Credentials)
- **Rate Limit**: 60 requests / min / IP

#### Request Body
```json
{
  "clientId": "hd_live_9a7b8c1d2e3f4a5b6c7d8e9f",
  "clientSecret": "hd_sec_4f9a12bc890e71d3e5a7b9c1d2e3f4a5b6c7d8e9f0123456"
}
```

#### Response (`200 OK`)
```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "token_type": "Bearer",
  "expires_in": 3600,
  "scope": "fhir:read fhir:write appointments:read"
}
```

#### Token Payload Decoded
```json
{
  "sub": "30db4abf-3158-4ee0-8806-aa16709f1937",
  "organizationId": "32f6a77c-f791-42a9-a357-71ed30b22ce4",
  "role": "api_client",
  "roles": ["api_client"],
  "scopes": ["fhir:read", "fhir:write", "appointments:read"],
  "type": "client_credentials",
  "iat": 1793191368,
  "exp": 1793194968
}
```

#### Error Handling
- `401 Unauthorized`: Invalid client secret or unrecognized client ID (`Invalid client credentials`).
- `403 Forbidden`: Client credential belongs to an organization whose status is not `verified` (`Organization is not active or verified`).

---

### 3.6 Independent Doctor Automatic Practice Scaffolding

To maintain universal compliance with the architectural law:
> **"Every clinical record belongs to an organization."**

When a doctor registers independently via `POST /v1/auth/register/practitioner`:
1. The backend automatically creates an individual practice organization:
   - `name`: `Dr. <GivenName> <FamilyName> Practice`
   - `typeCode`: `clinic`
   - `isIndividual`: `true`
   - `status`: `verified`
2. Creates an `organization_members` entry binding the doctor as `staffRole: 'owner'`, `status: 'active'`.
3. Creates a `practitioner_roles` entry binding the doctor's clinical specialty code (`specialtyCode`) to their personal practice.

---

## 4. Audit Log Events Matrix

Every lifecycle event in the organization module is written to the immutable `audit_log` table:

| Action Code | Resource Type | Actor | Metadata Captured |
|---|---|---|---|
| `ORGANIZATION_REGISTERED` | `organizations` | Admin User UUID | Org name, type code, official email, admin email |
| `ORGANIZATION_STATUS_UPDATED` | `organizations` | Platform Admin UUID | Previous status, new status, admin reason |
| `API_CLIENT_CREATED` | `api_clients` | Facility Owner/Admin UUID | Org UUID, client ID, client name, granted scopes |
| `API_CLIENT_REVOKED` | `api_clients` | Facility Owner/Admin UUID | Org UUID, revoked client ID |
| `CLIENT_CREDENTIALS_AUTH` | `api_clients` | API Client UUID | Org UUID, client ID, scopes requested |

---

## 5. cURL Testing Guide

### 1. Register New Hospital
```bash
curl -X POST http://localhost:3000/v1/organizations/register \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Quaid-e-Azam International Hospital",
    "type_code": "hospital",
    "official_email": "contact@qih.com.pk",
    "phone": "+92518449100",
    "address": "Near Golra Mor, Peshawar Road, Islamabad",
    "registration_number": "IHRA-2022-4100",
    "admin_full_name": "Dr. Tariq Niazi",
    "admin_email": "tariq.niazi@qih.com.pk",
    "admin_phone": "+923005551234",
    "admin_password": "HospitalAdminSecret!2026",
    "nationality_code": "PK"
  }'
```

### 2. Super Admin Approves Hospital
```bash
curl -X PATCH http://localhost:3000/v1/admin/organizations/<ORGANIZATION_UUID>/status \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <SUPER_ADMIN_JWT>" \
  -d '{
    "status": "verified",
    "reason": "Facility inspected and regulatory license verified"
  }'
```

### 3. Facility Admin Provisions API Client
```bash
curl -X POST http://localhost:3000/v1/organizations/me/api-clients \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <FACILITY_ADMIN_JWT>" \
  -d '{
    "name": "Hospital EHR FHIR Connector",
    "scopes": ["fhir:read", "fhir:write"]
  }'
```

### 4. Exchange Client Credentials for Token
```bash
curl -X POST http://localhost:3000/v1/auth/client-credentials \
  -H "Content-Type: application/json" \
  -d '{
    "clientId": "<GENERATED_CLIENT_ID>",
    "clientSecret": "<GENERATED_CLIENT_SECRET>"
  }'
```

