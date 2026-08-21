# mySeha API & Full Database Architecture Documentation

Complete technical specification and API documentation for **mySeha**, a Personal Health Record (PHR) application, covering all **35 PostgreSQL tables** (HL7 FHIR R4 aligned) and **all 10 Screen Module APIs**.

---

## 📁 Project Architecture & Folder Layout

```
mySehaBackend/
├── docs/
│   └── API_DOCUMENTATION.md        # Complete API & Architecture Documentation (This File)
├── migrations/                     # node-pg-migrate JavaScript migration files (35 tables)
│   ├── 1700000000000_create_patients.js
│   ├── 1700000000001_create_users.js
│   ├── 1700000000002_create_refresh_tokens.js
│   ├── 1700000000003_create_patient_fhir_links.js
│   ├── 1700000000004_create_core_identity_tables.js
│   ├── 1700000000005_create_providers_and_orgs.js
│   ├── 1700000000006_create_clinical_observations.js
│   ├── 1700000000007_create_medications_and_immunizations.js
│   ├── 1700000000008_create_procedures_and_devices.js
│   ├── 1700000000010_create_privacy_audit_flags.js
│   └── 1700000000011_create_app_features_and_mental_health.js
├── scripts/
│   ├── run_migrations.js           # Database migration runner
│   ├── test_auth.js                # Auth module test runner
│   └── test_all_features.js        # Complete feature integration test suite
├── src/
│   ├── db/
│   │   └── pool.js                 # Unified PostgreSQL pool (pg) reading DATABASE_URL
│   ├── middleware/
│   │   └── auth.js                 # JWT access token authentication middleware
│   ├── services/
│   │   ├── fhirClient.js           # HAPI FHIR R4 CNIC matching service
│   │   ├── authService.js          # Authentication, bcrypt, JWT access/refresh logic
│   │   └── phrService.js           # Business logic for all 10 screen modules & 35 tables
│   ├── controllers/
│   │   ├── authController.js       # Authentication endpoints controller
│   │   └── phrController.js        # PHR features HTTP controller
│   ├── routes/
│   │   ├── auth.js                 # Authentication express router
│   │   └── phr.js                  # PHR screen features express router
│   ├── app.ts                      # Express app routing configuration
│   └── index.ts                    # Application entrypoint & host 0.0.0.0 server launch
└── package.json
```

---

## 🗄️ Database Architecture (35 Tables)

- **A. Core Identity**: `patients`, `patient_identity_links`, `related_persons`, `family_member_history`, `person_accounts`
- **B. Observations**: `observations`, `diagnostic_reports`, `diagnostic_report_observations`
- **C. Conditions**: `conditions`, `allergies`
- **D. Medications**: `medication_requests`, `medication_statements`
- **E. Immunization**: `immunizations`
- **F. Procedures & Devices**: `procedures`, `devices`, `device_use_statements`
- **G. Documents**: `document_references`
- **H. Consent & Audit**: `consents`, `audit_log`, `flags`
- **I. Financial**: `coverage`
- **J. Scheduling**: `encounters`, `appointments`
- **K. Care Providers**: `practitioners`, `organizations`, `practitioner_roles`, `care_teams`, `care_team_members`
- **L. Care Planning**: `care_plans`, `goals`
- **M. App Features**: `users`, `refresh_tokens`, `notifications`, `reminders`, `alerts`
- **N. Mental Health**: `questionnaires`, `questionnaire_responses`, `messages`

---

## 🔑 Authentication Headers & Security Rules

For all protected endpoints (`/api/...`), client apps (Flutter mobile app) must include the JWT access token in the `Authorization` header:

```http
Authorization: Bearer <ACCESS_TOKEN>
Content-Type: application/json
```

---

## 🚀 Complete API Endpoint Reference (All 10 Screen Modules)

---

### Module 1: Authentication & Identity (`/auth/...`)

#### 1.1 User Registration (`POST /auth/register`)
- **HTTP Method**: `POST`
- **Endpoint**: `/auth/register`
- **Authentication**: None
- **Request Body**:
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
- **Success Response (`201 Created`)**:
  ```json
  {
    "userId": "c6782dde-15b4-4184-806e-4b776514b48e",
    "patientId": "258d9d46-7a05-40ba-a119-d01d8d48fe9d",
    "registrationType": "app_only"
  }
  ```
- **Error Responses**:
  - `400 Bad Request`: `{"error": "Validation failed", "details": [...]}`
  - `409 Conflict`: `{"error": "Phone number or email is already registered"}`

#### 1.2 Send OTP (`POST /auth/send-otp`)
- **HTTP Method**: `POST`
- **Endpoint**: `/auth/send-otp`
- **Authentication**: None
- **Request Body (phone)**:
  ```json
  {
    "channel": "phone",
    "phone": "+923001234567"
  }
  ```
- **Request Body (email)**:
  ```json
  {
    "channel": "email",
    "email": "jane.doe@example.com"
  }
  ```
- **Success Response (`200 OK`)**:
  ```json
  {
    "message": "OTP sent to email",
    "userId": "c6782dde-15b4-4184-806e-4b776514b48e",
    "channel": "email"
  }
  ```
- `channel` must be `phone` or `email`. Channel matching is case-insensitive.

#### 1.3 Verify OTP (`POST /auth/verify-otp`)
- **HTTP Method**: `POST`
- **Endpoint**: `/auth/verify-otp`
- **Request Body (phone)**:
  ```json
  {
    "userId": "c6782dde-15b4-4184-806e-4b776514b48e",
    "code": "123456",
    "channel": "phone"
  }
  ```
- **Request Body (email)**:
  ```json
  {
    "userId": "c6782dde-15b4-4184-806e-4b776514b48e",
    "code": "123456",
    "channel": "email"
  }
  ```
- **Success Response (`200 OK`)**:
  ```json
  {
    "message": "OTP verified successfully",
    "user": {
      "id": "c6782dde-15b4-4184-806e-4b776514b48e",
      "phone": "+923001234567",
      "phoneVerified": true,
      "phoneVerifiedAt": "2026-08-20T07:30:00.000Z",
      "email": "jane.doe@example.com",
      "emailVerified": true,
      "emailVerifiedAt": "2026-08-20T07:30:00.000Z"
    }
  }
  ```

The response updates only the verification fields for the requested channel:
`phone` sets `phone_verified` and `phone_verified_at`; `email` sets `email_verified` and `email_verified_at`.

#### 1.4 Forgot Password (`POST /auth/forgot-password`)
- **HTTP Method**: `POST`
- **Endpoint**: `/auth/forgot-password`
- **Authentication**: None
- **Request Body**:
  ```json
  {
    "userId": "c6782dde-15b4-4184-806e-4b776514b48e",
    "code": "123456",
    "channel": "email",
    "newPassword": "NewPassword123!"
  }
  ```
- **Request Body (phone number recovery)**:
  ```json
  {
    "phone": "+923001234567",
    "code": "123456",
    "channel": "phone",
    "newPassword": "NewPassword123!"
  }
  ```
- **Success Response (`200 OK`)**:
  ```json
  {
    "message": "Password reset successfully"
  }
  ```
- The password is stored as a bcrypt hash. The OTP must be verified for the selected `phone` or `email` channel.

#### 1.5 User Login (`POST /auth/login`)
- **HTTP Method**: `POST`
- **Endpoint**: `/auth/login`
- **Request Body**:
  ```json
  {
    "phone": "+923001234567",
    "password": "Password123!"
  }
  ```
- **Success Response (`200 OK`)**:
  ```json
  {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "expiresIn": 900,
    "user": {
      "id": "c6782dde-15b4-4184-806e-4b776514b48e",
      "patientId": "258d9d46-7a05-40ba-a119-d01d8d48fe9d",
      "phone": "+923001234567",
      "email": "jane.doe@example.com"
    }
  }
  ```

#### 1.6 Refresh Token (`POST /auth/refresh`)
- **HTTP Method**: `POST`
- **Endpoint**: `/auth/refresh`
- **Request Body**:
  ```json
  {
    "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
  ```
- **Success Response (`200 OK`)**:
  ```json
  {
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "expiresIn": 900
  }
  ```

#### 1.7 Logout (`POST /auth/logout`)
- **HTTP Method**: `POST`
- **Endpoint**: `/auth/logout`
- **Request Body**:
  ```json
  {
    "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
  ```
- **Success Response (`200 OK`)**:
  ```json
  {
    "message": "Logged out successfully"
  }
  ```

#### 1.8 Current User Profile (`GET /auth/me`)
- **HTTP Method**: `GET`
- **Endpoint**: `/auth/me`
- **Authentication**: Required (`Bearer <accessToken>`)
- **Success Response (`200 OK`)**:
  ```json
  {
    "user": {
      "id": "c6782dde-15b4-4184-806e-4b776514b48e",
      "patientId": "258d9d46-7a05-40ba-a119-d01d8d48fe9d",
      "phone": "+923001234567",
      "email": "jane.doe@example.com",
      "phoneVerified": true
    }
  }
  ```

---

### Module 2: Dashboard & Home (`GET /api/dashboard`)

#### 2.1 Get Home Dashboard Summary (`GET /api/dashboard`)
- **HTTP Method**: `GET`
- **Endpoint**: `/api/dashboard`
- **Authentication**: Required
- **Success Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": {
      "patient": {
        "firstName": "Ahmed",
        "lastName": "Al-Rashid",
        "appPatientId": "258d9d46-7a05-40ba-a119-d01d8d48fe9d"
      },
      "nextAppointment": {
        "id": "a1b2c3d4-...",
        "slot_start": "2026-07-07T10:30:00Z",
        "practitioner_first": "Fatima",
        "practitioner_last": "Siddiqui",
        "specialty": "Cardiology",
        "org_name": "City Medical Centre"
      },
      "activeMedsCount": 3,
      "medicationsToday": [
        { "id": "m1", "medication_display": "Amlodipine 5mg", "today_status": "taken" }
      ],
      "vitals": [
        { "code": "8480-6", "display_name": "Blood Pressure", "value_string": "138/88" }
      ],
      "moodToday": { "value_quantity": 4, "value_string": "Calm" }
    }
  }
  ```

---

### Module 3: Health Vault (`/api/vault/...`)

#### 3.1 Vault Counts Summary (`GET /api/vault/summary`)
- **HTTP Method**: `GET`
- **Endpoint**: `/api/vault/summary`
- **Success Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": {
      "activeConditionsCount": 3,
      "activeMedsCount": 3,
      "allergiesCount": 2,
      "vaccinationsCount": 8,
      "proceduresCount": 1,
      "documentsCount": 4
    }
  }
  ```

#### 3.2 Emergency Profile / ICE Card (`GET /api/vault/emergency`)
- **HTTP Method**: `GET`
- **Endpoint**: `/api/vault/emergency`
- **Success Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": {
      "patient": { "first_name": "Ahmed", "last_name": "Al-Rashid" },
      "allergies": [{ "substance_display": "Penicillin", "criticality": "high" }],
      "conditions": [{ "display_name": "Hypertension" }],
      "emergencyContacts": [{ "name": "Sara Al-Rashid", "phone": "+923001112223", "relationship_code": "spouse" }]
    }
  }
  ```

#### 3.3 Medical History / Diagnoses (`GET /api/vault/medical-history`)
- **HTTP Method**: `GET`
- **Endpoint**: `/api/vault/medical-history`
- **Success Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": [
      { "id": "c1", "display_name": "Type 2 Diabetes Mellitus", "clinical_status": "active" }
    ]
  }
  ```

#### 3.4 Allergies List (`GET /api/vault/allergies`)
- **HTTP Method**: `GET`
- **Endpoint**: `/api/vault/allergies`
- **Success Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": [
      { "id": "a1", "substance_display": "Penicillin", "category": "medication", "criticality": "high" }
    ]
  }
  ```

#### 3.5 Vaccinations List (`GET /api/vault/vaccinations`)
- **HTTP Method**: `GET`
- **Endpoint**: `/api/vault/vaccinations`
- **Success Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": [
      { "id": "v1", "vaccine_display": "Hepatitis B", "occurrence_date": "2025-01-10", "dose_number": 1 }
    ]
  }
  ```

#### 3.6 Procedures List (`GET /api/vault/procedures`)
- **HTTP Method**: `GET`
- **Endpoint**: `/api/vault/procedures`
- **Success Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": [
      { "id": "p1", "display_name": "Appendectomy", "performed_date": "2024-03-12" }
    ]
  }
  ```

---

### Module 4: Vitals & Biometrics (`/api/vitals`)

#### 4.1 Get Time-Series Vitals (`GET /api/vitals`)
- **HTTP Method**: `GET`
- **Endpoint**: `/api/vitals?period=7d` (Query param options: `7d`, `30d`, `3m`)
- **Success Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "period": "7d",
    "data": [
      {
        "id": "obs-1",
        "code": "8480-6",
        "display_name": "Blood Pressure",
        "value_quantity": 138,
        "value_unit": "mmHg",
        "value_string": "138/88",
        "effective_datetime": "2026-08-20T07:00:00Z"
      }
    ]
  }
  ```

#### 4.2 Log New Vital Reading (`POST /api/vitals`)
- **HTTP Method**: `POST`
- **Endpoint**: `/api/vitals`
- **Request Body**:
  ```json
  {
    "category": "vital-signs",
    "code": "8867-4",
    "displayName": "Heart Rate",
    "valueQuantity": 74,
    "valueUnit": "bpm",
    "source": "manual_entry"
  }
  ```
- **Success Response (`201 Created`)**:
  ```json
  {
    "status": "success",
    "data": {
      "id": "obs-102",
      "patient_id": "258d9d46-7a05-40ba-a119-d01d8d48fe9d",
      "code": "8867-4",
      "display_name": "Heart Rate",
      "value_quantity": "74",
      "value_unit": "bpm"
    }
  }
  ```

---

### Module 5: Scan & Upload Documents (`/api/documents/...`)

#### 5.1 Upload Document Metadata (`POST /api/documents/upload`)
- **HTTP Method**: `POST`
- **Endpoint**: `/api/documents/upload`
- **Request Body**:
  ```json
  {
    "docType": "prescription",
    "title": "Prescription · Dr. Siddiqui",
    "contentUrl": "https://storage.myseha.pk/docs/rx_102.pdf",
    "mimeType": "application/pdf",
    "ocrExtractedData": {
      "medication": "Amlodipine 5mg",
      "frequency": "Once daily"
    }
  }
  ```
- **Success Response (`201 Created`)**:
  ```json
  {
    "status": "success",
    "data": {
      "id": "doc-501",
      "doc_type": "prescription",
      "title": "Prescription · Dr. Siddiqui",
      "ocr_status": "extracted"
    }
  }
  ```

#### 5.2 Get Saved Documents (`GET /api/documents`)
- **HTTP Method**: `GET`
- **Endpoint**: `/api/documents`
- **Success Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": [
      { "id": "doc-501", "title": "Prescription · Dr. Siddiqui", "ocr_status": "extracted" }
    ]
  }
  ```

#### 5.3 Review & Confirm OCR Data (`POST /api/documents/ocr/review`)
- **HTTP Method**: `POST`
- **Endpoint**: `/api/documents/ocr/review`
- **Request Body**:
  ```json
  {
    "documentId": "doc-501",
    "status": "confirmed",
    "updatedExtractedData": {
      "medication": "Amlodipine 5mg",
      "frequency": "Once daily",
      "durationDays": 30
    }
  }
  ```
- **Success Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": {
      "id": "doc-501",
      "ocr_status": "confirmed"
    }
  }
  ```

---

### Module 6: Medications & Adherence (`/api/medications/...`)

#### 6.1 Get Active Medications & Adherence (`GET /api/medications`)
- **HTTP Method**: `GET`
- **Endpoint**: `/api/medications`
- **Success Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": {
      "medications": [
        {
          "id": "mr-101",
          "medication_display": "Amlodipine 5mg",
          "dosage_text": "5mg once daily",
          "status": "active"
        }
      ],
      "recentDoses": [
        { "id": "ms-201", "medication_request_id": "mr-101", "status": "taken", "taken_at": "2026-08-20T08:00:00Z" }
      ],
      "compliancePercentage": 86
    }
  }
  ```

#### 6.2 Add Medication Prescription (`POST /api/medications`)
- **HTTP Method**: `POST`
- **Endpoint**: `/api/medications`
- **Request Body**:
  ```json
  {
    "medicationCode": "197361",
    "medicationDisplay": "Metformin 500mg",
    "dosageText": "500mg twice daily with meals",
    "frequency": "twice daily",
    "route": "oral"
  }
  ```
- **Success Response (`201 Created`)**:
  ```json
  {
    "status": "success",
    "data": {
      "id": "mr-102",
      "medication_display": "Metformin 500mg",
      "status": "active"
    }
  }
  ```

#### 6.3 Log Dose Taken / Missed (`POST /api/medications/log`)
- **HTTP Method**: `POST`
- **Endpoint**: `/api/medications/log`
- **Request Body**:
  ```json
  {
    "medicationRequestId": "mr-102",
    "status": "taken",
    "doseGiven": "500mg",
    "note": "Taken with breakfast"
  }
  ```
- **Success Response (`201 Created`)**:
  ```json
  {
    "status": "success",
    "data": {
      "id": "ms-202",
      "medication_request_id": "mr-102",
      "status": "taken"
    }
  }
  ```

---

### Module 7: Mood & Mental Health (`/api/mood` & `/api/mental-health/...`)

#### 7.1 Log Daily Mood (`POST /api/mood`)
- **HTTP Method**: `POST`
- **Endpoint**: `/api/mood`
- **Request Body**:
  ```json
  {
    "rating": 4,
    "moodTag": "Calm",
    "note": "Had a productive day"
  }
  ```
- **Success Response (`201 Created`)**:
  ```json
  {
    "status": "success",
    "data": {
      "id": "obs-mood-1",
      "category": "survey",
      "code": "MOOD_CHECKIN",
      "value_quantity": "4",
      "value_string": "Calm"
    }
  }
  ```

#### 7.2 Get Mood History (`GET /api/mood/history`)
- **HTTP Method**: `GET`
- **Endpoint**: `/api/mood/history`
- **Success Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": [
      { "id": "obs-mood-1", "value_quantity": "4", "value_string": "Calm", "effective_datetime": "2026-08-20T07:30:00Z" }
    ]
  }
  ```

#### 7.3 Get Mental Health Screenings (`GET /api/mental-health/screenings`)
- **HTTP Method**: `GET`
- **Endpoint**: `/api/mental-health/screenings`
- **Success Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": {
      "questionnaires": [
        { "code": "PHQ-9", "title": "Patient Health Questionnaire (PHQ-9)", "version": "1.0" },
        { "code": "GAD-7", "title": "General Anxiety Disorder (GAD-7)", "version": "1.0" }
      ],
      "pastResponses": [
        { "questionnaire_code": "PHQ-9", "total_score": 4, "authored_at": "2026-06-15T10:00:00Z" }
      ]
    }
  }
  ```

#### 7.4 Submit Screening Answers (`POST /api/mental-health/screenings`)
- **HTTP Method**: `POST`
- **Endpoint**: `/api/mental-health/screenings`
- **Request Body**:
  ```json
  {
    "questionnaireCode": "PHQ-9",
    "answers": {
      "q1": 1,
      "q2": 0,
      "q3": 1,
      "q4": 1,
      "q5": 0,
      "q6": 0,
      "q7": 0,
      "q8": 0,
      "q9": 0
    }
  }
  ```
- **Success Response (`201 Created`)**:
  ```json
  {
    "status": "success",
    "data": {
      "id": "qr-301",
      "total_score": 3,
      "status": "completed",
      "next_due_at": "2026-09-03T07:30:00Z"
    }
  }
  ```

---

### Module 8: Reminders & Alerts (`/api/reminders/...`)

#### 8.1 Get Reminders & Active Alerts (`GET /api/reminders`)
- **HTTP Method**: `GET`
- **Endpoint**: `/api/reminders`
- **Success Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": {
      "reminders": [
        { "id": "rem-1", "type": "medication", "scheduled_time": "2026-08-20T13:00:00Z", "status": "pending" }
      ],
      "alerts": [
        { "id": "alt-1", "category": "salt_intake_nudge", "severity": "moderate", "message": "BP trending high for 4 days." }
      ]
    }
  }
  ```

#### 8.2 Create Custom Reminder (`POST /api/reminders`)
- **HTTP Method**: `POST`
- **Endpoint**: `/api/reminders`
- **Request Body**:
  ```json
  {
    "type": "medication",
    "scheduledTime": "2026-08-20T13:00:00.000Z",
    "repeatRule": "daily @ 13:00",
    "relatedResourceId": "mr-101"
  }
  ```
- **Success Response (`201 Created`)**:
  ```json
  {
    "status": "success",
    "data": {
      "id": "rem-105",
      "type": "medication",
      "status": "pending"
    }
  }
  ```

#### 8.3 Update Reminder Status (`POST /api/reminders/:id/status`)
- **HTTP Method**: `POST`
- **Endpoint**: `/api/reminders/rem-105/status`
- **Request Body**:
  ```json
  {
    "status": "completed"
  }
  ```
- **Success Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": {
      "id": "rem-105",
      "status": "completed"
    }
  }
  ```

---

### Module 9: Lifestyle & Activity (`/api/lifestyle/...`)

#### 9.1 Get Lifestyle Summary (`GET /api/lifestyle`)
- **HTTP Method**: `GET`
- **Endpoint**: `/api/lifestyle`
- **Success Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": {
      "todayObservations": [
        { "code": "STEPS", "display_name": "Daily Steps", "value_quantity": 7432, "value_unit": "steps" },
        { "code": "WATER", "display_name": "Water Intake", "value_quantity": 1.8, "value_unit": "L" }
      ]
    }
  }
  ```

#### 9.2 Log Lifestyle Item (`POST /api/lifestyle/log`)
- **HTTP Method**: `POST`
- **Endpoint**: `/api/lifestyle/log`
- **Request Body**:
  ```json
  {
    "category": "vital-signs",
    "code": "STEPS",
    "displayName": "Daily Steps",
    "valueQuantity": 7432,
    "valueUnit": "steps"
  }
  ```
- **Success Response (`201 Created`)**:
  ```json
  {
    "status": "success",
    "data": {
      "id": "obs-steps-1",
      "code": "STEPS",
      "value_quantity": "7432"
    }
  }
  ```

---

### Module 10: Profile, Consents & Audit Log (`/api/profile/...`)

#### 10.1 Get Full Profile (`GET /api/profile`)
- **HTTP Method**: `GET`
- **Endpoint**: `/api/profile`
- **Success Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": {
      "patient": { "first_name": "Ahmed", "last_name": "Al-Rashid", "national_id": "35202-1234567-1" },
      "emergencyContacts": [{ "name": "Sara Al-Rashid", "phone": "+923001112223" }],
      "insurance": [{ "plan_name": "Jubilee Health", "member_id": "POLICY-4471" }],
      "activeConsents": [{ "scope": "data-sharing", "grantee_org_name": "City Medical Centre" }]
    }
  }
  ```

#### 10.2 Grant Data Sharing Consent (`POST /api/profile/consents`)
- **HTTP Method**: `POST`
- **Endpoint**: `/api/profile/consents`
- **Request Body**:
  ```json
  {
    "scope": "data-sharing",
    "granteeOrgId": "org-uuid-here",
    "dataCategories": ["vitals", "medications", "history"],
    "endDate": "2027-08-20"
  }
  ```
- **Success Response (`201 Created`)**:
  ```json
  {
    "status": "success",
    "data": {
      "id": "con-801",
      "scope": "data-sharing",
      "status": "active"
    }
  }
  ```

#### 10.3 Revoke Consent (`POST /api/profile/consents/:id/revoke`)
- **HTTP Method**: `POST`
- **Endpoint**: `/api/profile/consents/con-801/revoke`
- **Success Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": {
      "id": "con-801",
      "status": "revoked"
    }
  }
  ```

#### 10.4 Get Security Audit Log (`GET /api/profile/audit-log`)
- **HTTP Method**: `GET`
- **Endpoint**: `/api/profile/audit-log`
- **Success Response (`200 OK`)**:
  ```json
  {
    "status": "success",
    "data": [
      {
        "id": "audit-1",
        "actor_type": "doctor",
        "action": "read",
        "resource_type": "observations",
        "occurred_at": "2026-08-20T07:15:00Z"
      }
    ]
  }
  ```

---

## 🧪 Comprehensive Integration Testing

Run both integration test suites to test all routes:

```bash
# Test Auth module (CNIC FHIR matching, OTP, JWT login/refresh, revocation)
node scripts/test_auth.js

# Test All 10 Screen Module Feature APIs
node scripts/test_all_features.js
```
