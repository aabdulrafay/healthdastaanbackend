> ARCHIVED on 2026-12-05 – replaced by docs/03-api/guides/ADMIN.md. Kept for history; do not use for development.

# HealthDastaan Admin, User Control & Feature Flags API Guide

> **Base URL**: `http://localhost:3000/v1` (or production host)  
> **Interactive Swagger Documentation**: `http://localhost:3000/v1/docs`  
> **Authentication**: All endpoints under `/v1/admin/*` require `Authorization: Bearer <accessToken>` carrying appropriate administrative roles.

---

## 1. Administrative Roles & Privilege Hierarchy

| Role Code | Description | Key Permissions |
|---|---|---|
| `super_admin` | **Master Admin** | Full system authority; administrative user CRUD; privilege grant/revoke; feature flag toggle; user status control; audit inspection. |
| `verification_admin` | **Practitioner Verification Admin** | Review, verify, approve, or reject practitioner licenses and categories. |
| `support_admin` | **Support & User Operations Admin** | View registered users; block/suspend/activate accounts; revoke active refresh tokens; trigger password resets. |
| `compliance_admin` | **Compliance & Security Auditor** | View and filter immutable system audit logs. |
| `api_control_admin` | **Feature Flags & API Control Admin** | Enable, disable, and configure system feature flags with maintenance reasons. |

---

## 2. User Status Management Endpoints

### 2.1 List All Users
- **Method / Route**: `GET /v1/admin/users`
- **Guarded By**: `@Roles('super_admin', 'support_admin')`
- **Query Parameters**:
  - `page` (integer, default: `1`)
  - `limit` (integer, default: `20`, max: `100`)
  - `role` (string, optional: `patient`, `practitioner`, `admin`)
  - `status` (string, optional: `active`, `pending`, `suspended`, `blocked`)
  - `search` (string, optional: query against email, phone, patient/practitioner names)

**Response `200 OK`**:
```json
{
  "items": [
    {
      "id": "b9f78748-9338-4f54-bf2c-400c50a87917",
      "email": "patient@example.com",
      "phone": "+923001234567",
      "role": "patient",
      "status": "active",
      "nationalityCode": "PK",
      "blockedReason": null,
      "blockedAt": null,
      "patient": { "id": "uuid", "givenName": "Ahmed", "familyName": "Khan" },
      "practitioner": null
    }
  ],
  "meta": {
    "page": 1,
    "limit": 20,
    "total": 1,
    "totalPages": 1
  }
}
```

### 2.2 Get User Profile by ID
- **Method / Route**: `GET /v1/admin/users/:id`
- **Guarded By**: `@Roles('super_admin', 'support_admin')`
- **Response `200 OK`**: Returns full profile including `patient`, `practitioner`, `adminProfile`, and `blockedByUser` summary.

### 2.3 Update User Status (Block / Suspend / Activate)
- **Method / Route**: `PATCH /v1/admin/users/:id/status`
- **Guarded By**: `@Roles('super_admin', 'support_admin')`
- **Body**:
```json
{
  "status": "blocked",
  "reason": "Suspicious fraudulent activity detected"
}
```
> **Behavior**:
> - Setting `status` to `blocked` or `suspended` automatically revokes all active refresh tokens for the user immediately.
> - Any subsequent login attempt returns `403 Forbidden` with the blocked reason.
> - Setting `status` to `active` clears the block metadata and re-enables login.
> - **Security Alert Email**: Dispatches an automated security notification email to the user (`sendSecurityAlertEmail`) informing them of the status change and reason.
> - Automatically logged to append-only `audit_log`.

### 2.4 Revoke User Sessions (Token Invalidation)
- **Method / Route**: `POST /v1/admin/users/:id/revoke-tokens`
- **Guarded By**: `@Roles('super_admin', 'support_admin')`
- **Response `200 OK`**:
```json
{
  "message": "Successfully revoked 2 active refresh token(s) for user",
  "revokedCount": 2
}
```

---

## 3. Administrative User CRUD (Master Admin Only)

### 3.1 List Administrators
- **Method / Route**: `GET /v1/admin/admins`
- **Guarded By**: `@Roles('super_admin')`

### 3.2 Create Administrator
- **Method / Route**: `POST /v1/admin/admins`
- **Guarded By**: `@Roles('super_admin')`
- **Body**:
```json
{
  "email": "support.lead@healthdastaan.com",
  "password": "StrongPassword123!",
  "fullName": "Zainab Ahmed",
  "roles": ["support_admin", "verification_admin"],
  "isSuperAdmin": false,
  "department": "User Operations",
  "phone": "+923001234567"
}
```
> **Validation Rules (ADR-BE-001)**:
> - `password`: Must be 8+ characters and contain at least one uppercase letter, one lowercase letter, one digit, and one special character (`@$!%*?&`).
> - `phone` (optional): Must be a valid E.164 or Pakistani local format (e.g. `+923001234567` or `03001234567`).
> - `email` & `fullName`: Automatically trimmed and normalized.

### 3.3 Update Administrator Privileges
- **Method / Route**: `PATCH /v1/admin/admins/:id`
- **Guarded By**: `@Roles('super_admin')`
- **Body**:
```json
{
  "roles": ["support_admin", "api_control_admin"],
  "department": "Platform Security"
}
```
> **Protection**: The system strictly prevents demoting the last active Super Admin.

### 3.4 Delete Administrator
- **Method / Route**: `DELETE /v1/admin/admins/:id`
- **Guarded By**: `@Roles('super_admin')`
> **Protections**:
> - Administrators cannot delete their own account.
> - The system strictly prohibits deleting the last active Super Admin.

---

## 4. Feature Flags / API Control System

### 4.1 List Feature Flags
- **Method / Route**: `GET /v1/admin/feature-flags`
- **Guarded By**: `@Roles('super_admin', 'api_control_admin')`
- **Response `200 OK`**:
```json
[
  {
    "id": "uuid",
    "key": "auth.forgot_password",
    "isEnabled": true,
    "disabledReason": null,
    "disabledAt": null
  },
  {
    "id": "uuid",
    "key": "phr.document_upload",
    "isEnabled": false,
    "disabledReason": "Storage maintenance until 14:00 PKT",
    "disabledAt": "2026-10-28T08:00:00Z"
  }
]
```

### 4.2 Toggle Feature Flag
- **Method / Route**: `PATCH /v1/admin/feature-flags/:key`
- **Guarded By**: `@Roles('super_admin', 'api_control_admin')`
- **Body**:
```json
{
  "isEnabled": false,
  "reason": "Emergency gateway maintenance in progress"
}
```

### 4.3 Endpoint Interception Behavior
When an endpoint protected by `@RequireFeatureFlag('<flag.key>')` is invoked while disabled:
- **HTTP Status**: `503 Service Unavailable`
- **Payload**:
```json
{
  "statusCode": 503,
  "errorCode": "SERVICE_UNAVAILABLE",
  "message": "Feature 'auth.forgot_password' is temporarily disabled: Emergency gateway maintenance in progress",
  "timestamp": "2026-10-28T08:30:00.000Z",
  "path": "/v1/auth/forgot-password"
}
```

---

## 5. Audit Log Inspection

### 5.1 Query Audit Logs
- **Method / Route**: `GET /v1/admin/audit-logs`
- **Guarded By**: `@Roles('super_admin', 'compliance_admin')`
- **Query Parameters**:
  - `page` (default: 1)
  - `limit` (default: 20)
  - `actorUserId` (UUID)
  - `actionCode` (e.g. `USER_BLOCKED`, `ADMIN_CREATED`, `FEATURE_FLAG_DISABLED`)
  - `resourceType` (e.g. `users`, `system_feature_flags`)
  - `startDate` (ISO 8601 date)
  - `endDate` (ISO 8601 date)

---

## 6. Healthcare Organization Review & Approval Endpoints

Platform administrators review, inspect, and approve registered healthcare facilities (Hospitals, Clinics, Laboratories). Full details are maintained in the **[Hospital and Clinic APIs Guide](API_HOSPITAL_AND_CLINIC_APIS.md)**.

### 6.1 Endpoints Summary
| Method | Route | Authorized Roles | Description |
|---|---|---|---|
| `GET` | `/v1/admin/organizations` | `super_admin`, `verification_admin` | List facilities with pagination, status (`pending`, `verified`, `suspended`, `rejected`), and keyword search |
| `GET` | `/v1/admin/organizations/:id` | `super_admin`, `verification_admin` | Inspect full facility record, staff members, and active API clients |
| `PATCH` | `/v1/admin/organizations/:id/status` | `super_admin`, `verification_admin` | Approve (`verified`), `reject`, or `suspend` healthcare facility |


