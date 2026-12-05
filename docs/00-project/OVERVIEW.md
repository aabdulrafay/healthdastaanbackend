# Project Overview

> **Status:** Current · **Last updated:** 2026-12-05 · **Owner:** Abdul Rafay · **Source of truth for:** HealthDastaan problem statement, stakeholders, synthetic scope, module delivery status (`M0–M10`), and system stack

---

## 1. Problem Statement & Objectives

Healthcare records in Pakistan remain fragmented across paper prescriptions, disconnected clinic software, and laboratory PDFs. Patients lack a portable longitudinal record they control, doctors repeat tests because prior history is unavailable, and clinics lack standardized interoperability.

**HealthDastaan** addresses this as a patient-owned Personal Health Record (PHR) platform built on three core pillars:

1. **Patient Data Sovereignty & Consent**: Patients own their longitudinal PHR and grant/withdraw granular, time-bound, purpose-bound `read` or `write` consent to practitioners and clinics, backed by an immutable access log.
2. **HL7 FHIR R4 Interoperability**: Clinical data is stored in FHIR-aligned relational tables and mapped to HL7 FHIR R4 resources (`Patient`, `Encounter`, `Observation`, `Condition`, `MedicationRequest`, `MedicationStatement`, `AllergyIntolerance`, `DocumentReference`) with asynchronous outbox synchronization to a central HAPI FHIR server reachable only by the backend.
3. **Zero-Trust Multi-Tenant Security**: Backend enforces server-derived identity, RBAC, fail-closed PostgreSQL Row-Level Security (RLS), encrypted + HMAC-indexed CNIC storage, magic-byte file upload validation, and BFF `HttpOnly` cookie isolation on web/admin portals.

> **Scope Notice:** All current environments and test fixtures use **synthetic data only**. The platform is pre-release (awaiting Admin MFA and remaining stabilization items before any production launch).

---

## 2. Stakeholders & Repositories

| Stakeholder | Client Surface | Primary Capabilities |
|---|---|---|
| **Patient** | `healthdastaanmobileapp` (Flutter) | OTP-first registration, PHR management (vitals, conditions, allergies, medications, R2 documents, emergency contacts), consent grant/withdraw, access log, FHIR `$everything` export |
| **Practitioner (Doctor)** | `healthdastaanweb` (`/doctor`) & `healthdastaanmobileapp` | Practitioner registration (pending admin approval), dual-role switching, profile/directory listing, viewing received consents, reading/recording clinical entries via `/v1/shared/patients/*` |
| **Clinic / Hospital Staff** | `healthdastaanweb` (`/org`) | Organization registration, facility verification status, OAuth2 `client_credentials` API client provisioning, consented shared patient workflows |
| **Platform Administrator** | `healthdastaanadmin` (Next.js) | Practitioner & organization verification queues, user status control, MPI duplicate detection/merge/undo, feature flag toggles, audit log inspection |
| **External Hospital EHR / LIS** | Backend REST / OAuth2 M2M | Machine-to-machine `client_credentials` authentication and consent-scoped shared/FHIR access |

---

## 3. System Stack

| Layer | Technology | Repository / Runtime |
|---|---|---|
| **Backend API** | NestJS `10.4.15`, TypeScript, Prisma `6.3.0`, Zod `3.24.1`, `class-validator` `0.14.1` | `healthdastaanbackend` |
| **Database** | PostgreSQL `16` (Neon / local Docker `pgvector/pgvector:pg16`), `pgcrypto`, `pgvector`, fail-closed RLS | `healthdastaanbackend/prisma/` |
| **Object Storage** | Cloudflare R2 / MinIO (S3 API) | Clinical documents & credentials |
| **FHIR Server** | HAPI FHIR R4 (`https://fhir.healthdastaan.com`) | Backend-only outbound outbox sync |
| **Email** | Resend REST API (with non-blocking log/simulation fallback) | `MailModule` (`src/modules/mail/`) |
| **AI Microservice** | Python `3.12` FastAPI (`ai-service/`) | Private internal Docker network (`8000`) |
| **Web & Admin Portals** | Next.js `16` (server-side BFF with `HttpOnly` cookies) | `healthdastaanweb`, `healthdastaanadmin` |
| **Mobile App** | Flutter (Clean Architecture, Riverpod, GoRouter, `flutter_secure_storage`) | `healthdastaanmobileapp` |

---

## 4. Module Delivery Status (`M0–M10`)

Status reflects verified code and [Requirements Traceability Matrix](../05-quality/REQUIREMENTS_TRACEABILITY_MATRIX.md) (`146` `UC-Mx-yy` module UCs tracked):

| Module | Scope | Backend Code Status | Notes |
|---|---|---|---|
| **M0 — Platform Foundation** | Health probes (`/v1/health`, `/v1/health/ready`), Pino logging, Zod env validation, `GlobalExceptionFilter`, Helmet, Throttler | **Implemented** | Fail-fast env & DB readiness checks active |
| **M1 — Auth & Role Management** | OTP-first patient/practitioner registration (`pending_registrations`), dual-role linking, login (email/phone/CNIC), refresh family rotation, logout | **Partial (Core live; blockers open)** | **Open blockers**: Admin MFA TOTP (`S2-01`), practitioner credential upload endpoint (`S2-05`), OTP-first org registration (`S2-06`) |
| **M2 — Consent & Audit** | Granular `read`/`write` consents (`ConsentService`), polymorphic grantee, automated expiry task, `GET /v1/access-log/me`, immutable `audit_log` | **Implemented (Stabilized)** | All external clinical reads/writes enforce consent & audit |
| **M3 — Master Patient Index (MPI)** | Deterministic duplicate scoring (`+50` CNIC / `+30` passport / `+25` phone / `+25` demographics / `-50` CNIC conflict), review tasks, transactional merge, undo, record move | **Implemented** | Append-only `patient_merge_history` + `app.identity_correction` RLS context |
| **M4 — PHR Clinical Core** | Patient profile, identifiers, emergency contacts, encounters, observations, conditions, allergies, medication requests/statements | **Partial (Core live)** | Patient self-writes via `/v1/phr/*`; practitioner/org writes via `/v1/shared/patients/*`. Open: `S2-02` `organizationId` ignore, `S2-07` allergy/observation fields |
| **M5 — FHIR Repository & API** | 8 FHIR R4 mappers, `$everything` export (`me/$everything`, `patients/:id/$everything`), single resource read, `fhir_sync_outbox` auto-queue & HAPI push | **Partial (Outbound live)** | Inbound external FHIR ingestion (`M5-01..09`) is **Planned (not implemented)** |
| **M6 — Clinical Documents** | R2/MinIO storage integration, magic-byte upload validation, document metadata CRUD | **Partial** | OCR/AI extraction pipeline (`extraction_queue`) is **Planned (not implemented)** |
| **M7 — Appointments** | `availability_slots`, `appointments`, `ratings` schema models exist; `AppointmentsController` currently has **0 routes** | **Planned (not implemented)** | Lean FYP-I scheduling scheduled for `M7-1` |
| **M8 — Organization Integration** | Org registration, admin approval, OAuth2 `client_credentials` API clients, practitioner profile & public directory | **Partial** | OTP-first org registration scheduled for `S2-06` |
| **M9 — Admin & Control Plane** | Multi-admin RBAC, user status controls, practitioner/org approvals, 9 seeded feature flags, audit log queries | **Partial (Blocked on MFA)** | Admin MFA (`S2-01`) required before acceptance gate G3; `PATCH .../verification` deprecation (`S2-04`) |
| **M10 — Mental Health, Notifications & AI** | `mood_entries`, `assessments`, `ai_conversations`, `care_plans`, `goals`, `recommendations`, `device_tokens` models in schema; controllers have **0 routes**; `ai-service` exposes `/health` only | **Planned (not implemented)** | Scheduled for FYP-II / AMTRA roadmap |

