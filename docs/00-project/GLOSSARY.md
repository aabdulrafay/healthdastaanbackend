# Domain & UI Glossary

> **Status:** Current · **Last updated:** 2026-12-05 · **Owner:** Abdul Rafay · **Source of truth for:** Canonical HealthDastaan terminology across backend APIs, database schema, and client interfaces (English + Urdu)

This glossary establishes **one canonical term per concept** across code, API contracts, and user-facing UIs (aligned with planned `01-requirements/UX_STANDARDS.md`).

---

## 1. Roles & Actors

| Concept | Code / API / DB Term | Patient & Public UI Term (English) | Urdu UI Term | Definition |
|---|---|---|---|---|
| **Patient** | `patient` (`UserRole`), `patients` | **Patient** | مریض | Individual who owns a longitudinal Personal Health Record and controls consent. |
| **Doctor / Clinician** | `practitioner` (`UserRole`), `practitioners` | **Doctor** | ڈاکٹر | Licensed medical practitioner (PMDC/PMC verified) who views or adds consented clinical data. *(Never use "provider" in patient-facing UI.)* |
| **Hospital / Clinic** | `organization` (`organizations`) | **Clinic / Hospital** | کلینک / ہسپتال | Registered healthcare facility or solo practice where care is delivered. |
| **Facility Staff** | `org_staff` (`UserRole`), `organization_members` | **Clinic Staff / Hospital Admin** | کلینک عملہ | User managing an organization's API clients, profile, or staff workflows. *(Legacy doc term `hospital_admin` / `org_owner` is obsolete.)* |
| **Platform Admin** | `admin` (`UserRole`), `admin_profiles` (`AdminRole`) | **Platform Admin** | ایڈمن | Internal HealthDastaan administrator (`super_admin`, `verification_admin`, `support_admin`, `compliance_admin`, `api_control_admin`). |

---

## 2. Clinical & Interoperability Concepts

| Concept | Code / API / DB Term | UI Term (English) | Urdu UI Term | Definition |
|---|---|---|---|---|
| **Personal Health Record** | `phr` (`/v1/phr/*`) | **Health Record** | صحت کا ریکارڈ | Patient-owned longitudinal collection of vitals, conditions, allergies, medications, encounters, and documents. |
| **Clinical Document** | `document_references` | **Medical Document** | طبی دستاویز | Uploaded lab report, prescription scan, or discharge summary stored in R2/MinIO with magic-byte validation. |
| **Emergency Contacts** | `patient_contacts` | **Emergency Contacts** | ہنگامی رابطے | Trusted next-of-kin / emergency contacts managed by a patient (`/v1/phr/me/contacts`). |
| **HL7 FHIR R4** | `fhir` (`/v1/fhir/*`), `fhir_resources` | **Standard Health Format (FHIR)** | معیاری طبی ڈیٹا | HL7 Fast Healthcare Interoperability Resources Release 4 used for `$everything` exports and HAPI synchronization. |
| **FHIR Sync Outbox** | `fhir_sync_outbox` (`FhirSyncStatus`) | *(Internal)* | — | Transactional outbox queue created atomically on clinical writes and flushed asynchronously to HAPI FHIR. |

---

## 3. Consent, Identity & Governance Concepts

| Concept | Code / API / DB Term | UI Term (English) | Urdu UI Term | Definition |
|---|---|---|---|---|
| **Consent** | `consents` (`ConsentStatus`) | **Consent** | اجازت / رضامندی | Explicit, time-bound, purpose-bound patient authorization granting a doctor or clinic access to selected data categories. |
| **Read Access** | `ConsentAccessType.read` | **View Only (Read)** | صرف دیکھنے کی اجازت | Grants read access to patient PHR categories (`vitals`, `consultation`, `diagnostics`, `medications`, `allergies`, `documents`, or `all`). |
| **Write Access** | `ConsentAccessType.write` | **Add Records (Write)** | ریکارڈ شامل کرنے کی اجازت | Grants write access allowing an approved practitioner/organization to record observations or conditions via `/v1/shared/patients/*`. |
| **Shared Patients** | `/v1/shared/patients/*` | **Shared Patients** | مشترکہ مریض | Patients who have granted active consent to the authenticated practitioner or clinic. |
| **Access History** | `audit_log`, `GET /v1/access-log/me` | **Access History** | رسائی کی تاریخ | Append-only record of who viewed or modified a patient's clinical data (both granted and denied attempts). |
| **Master Patient Index (MPI)** | `identity` (`/v1/identity/*`), `identity_review_tasks`, `patient_merge_history` | **Identity Review / Duplicate Records** | شناختی جانچ | Deterministic duplicate patient detection, administrative review, reversible merge, and mislinked record correction. |
| **Pending Registration** | `pending_registrations` | **Verification Pending** | تصدیق زیر التوا | Pre-OTP staging record holding encrypted signup data until the 6-digit OTP is verified. |
| **Approval Status** | `ApprovalStatus` (`pending`, `approved`, `rejected`) | **Pending / Approved / Rejected** | زیر التوا / منظور شدہ / مسترد | Verification lifecycle for practitioners and organizations reviewed by platform admins. |
| **BFF Proxy** | `/api/auth/*`, `/api/proxy/*` (web/admin) | *(Internal)* | — | Server-side Backend-for-Frontend layer storing JWTs exclusively in `HttpOnly`, `Secure`, `SameSite` cookies. |
| **Appointment** | `appointments` *(Planned M7)* | **Appointment** | اپائنٹمنٹ / ملاقات | Scheduled clinic or online consultation between a patient and an approved doctor. |

