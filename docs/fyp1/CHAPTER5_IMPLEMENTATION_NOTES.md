# Chapter 5 — Implementation Notes (FYP-I)

- **Date:** 2026-12-26
- **Repositories:** `healthdastaanbackend` (NestJS + Prisma + PostgreSQL/Neon), `healthdastaanweb` (Next.js 16 App Router), `healthdastaanadmin` (Next.js 16 App Router), `healthdastaanmobileapp` (Flutter + Riverpod + GoRouter)

---

## 1. Architecture & Multi-Tenancy

1. **PostgreSQL Row-Level Security (RLS) + Application Context:** `PrismaService.withContext` sets session-local transaction variables (`app.user_id`, `app.organization_id`, `app.authorized_patient_ids`, `app.is_admin`, `app.system_context`) so clinical and organizational tables remain isolated at the database layer.
2. **Backend-for-Frontend (BFF) Proxy Pattern:** Both `healthdastaanweb` and `healthdastaanadmin` enforce strict allowlists (`src/lib/bff-allowlist.ts`, `lib/bff-allowlist.ts`) mapping permitted HTTP methods and path regexes, keeping JWT credentials inside `HttpOnly`, `SameSite=Strict` cookies and injecting `Cache-Control: no-store`.
3. **FHIR R4 Interoperability & Outbox:** Clinical writes (PHR observations, conditions, allergies, medications, and documents, including R4 org clinical uploads) enqueue idempotent `FhirSyncOutbox` events synced asynchronously to HAPI FHIR R4.

## 2. Key FYP-I Enhancements

- **Dual-Channel Registration & Profile Completion:** Staged phone + email OTP verification (`PendingRegistration`), `/v1/auth/me` `missingFields` source of truth, and locked-field change requests.
- **Category-Driven Practitioner Onboarding:** Three active mental-health categories (`psychiatrist`, `clinical_psychologist`, `counselor`) with per-category credential requirements, day/night PKR fee schedules, online/busy availability, instant consultations, and slotless time requests.
- **Patient PHR & Emergency Readiness:** Grid-based vital logging (`Observation`), automatic server-side BMI calculation (`R1`), and configurable offline-cached Emergency ICE Card (`R2`).
- **Organization & Clinic Workflows:** Org staff roles (`owner`, `admin`, `front_desk`, `practitioner`, `staff`), departments/services, practitioner affiliation requests (`R3`), consent-gated org clinical document upload (`R4`), front-desk clinic slot management (`R5`), arrival/completion/no-show tracking (`R6`), and platform admin API client suspend/restore (`R7`).
