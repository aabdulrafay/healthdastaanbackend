# Project Roadmap

> **Status:** Current · **Last updated:** 2026-12-05 · **Owner:** Abdul Rafay · **Source of truth for:** FYP-I delivered vs pending scope, FYP-II 10-week plan, and future AMTRA roadmap

---

## 1. FYP-I Scope (Current Stabilization & Delivery)

### Delivered in P0–P8 Stabilization (Completed through 2026-12-05)

- **P2 (Auth & RBAC)**: `pending_registrations` OTP-first patient/practitioner signup, advisory lock race protection, dual-role linking (`POST /v1/auth/roles/practitioner`), token family invalidation (`fid` in `JwtStrategy`), explicit `approve`/`reject` practitioner endpoints.
- **P3 (Database Hardening)**: Fail-closed PostgreSQL RLS across clinical/consent/audit/patient tables, `healthdastaan_app` (`NOBYPASSRLS`) role script, canonical identifier URIs, `ConsentAccessType` (`read`/`write`), `patient_contacts`, clinical terminology enums.
- **P4 (Shared APIs & Outbox)**: `SharedController` (`/v1/shared/patients/*`), `PractitionersController` (`/v1/practitioners/me`, `/v1/directory/practitioners`), `fhir_sync_outbox` transactional queue + HAPI push, removal of manual `POST /v1/fhir/patients/:id/sync`, OpenAPI export (`scripts/export-openapi.ts`).
- **P5–P8 (Parity & Client Hardening)**: `zero-trust.e2e-spec.ts` contract parity suite, `UC-01..UC-12` E2E coverage, `/v1/health/ready`, Web & Admin BFF `HttpOnly` cookie migration, Mobile router guard & model alignment.

### Remaining FYP-I Milestones (5–10 December 2026)

| Milestone | Scope | Status |
|---|---|---|
| **D2–D4 (Docs Hub & Gate G1)** | Restructure backend hub & client docs, add update matrix, PR templates, and CI link checks | **In Progress** |
| **S2-1 & U1 (Standards & Gate G2)** | Author `AUTH_FLOWS.md`, `UX_STANDARDS.md`, `DESIGN_SYSTEM.md` + `design-tokens.json`, `ERROR_CATALOGUE.md` + `error-codes.json` | Planned |
| **S2-2 to S2-6 (Security & Parity Fixes → Gate G3)** | Admin TOTP MFA (`S2-01`), ignore patient `dto.organizationId` (`S2-02`), concurrent CNIC `409` (`S2-03`), remove deprecated `PATCH .../verification` (`S2-04`), practitioner credential upload (`S2-05`), OTP-first org registration (`S2-06`), allergy/observation fields (`S2-07`), fail-closed `NODE_ENV=production` `DATABASE_URL_APP` check (`S2-08`), plus web/admin/mobile parity fixes | Planned |
| **M7-1 to M7-4 (Lean Appointments → Gate G4)** | Doctor availability slots, patient booking/cancel/reschedule, doctor appointment status updates, `UC-13..UC-18` | Planned (not implemented) |
| **F1–F4 (Release & Demo → Gates G5, G6)** | Production backup, migration deploy, smoke checks, FYP report map, 12–15 min demo rehearsal | Planned |

---

## 2. FYP-II Plan (10-Week Post-FYP-I Roadmap)

> **Status:** Planned (not implemented)

1. **Inbound FHIR R4 Ingestion (`M5-01..09`)**: External hospital/lab EHR push and pull ingestion into PHR tables with provenance, deduplication, and consent checks.
2. **Instant Doctor Consultations & Ratings**: Real-time availability matching, consultation ratings (`ratings` table), and automated appointment reminders (`reminders` table).
3. **AI Clinical Ranking & RAG**: Ranked doctor/care recommendations powered by `ai-service` and `pgvector` embeddings (`knowledge_chunks`, `patient_embeddings`, `recommendations`, `recommendation_feedback`).
4. **Mental Health Persistence (`M10`)**: Mood logging (`mood_entries`), PHQ-9 / GAD-7 assessments (`assessments`), care plans (`care_plans`), goals (`goals`), and crisis escalation workflows.
5. **Document OCR / Extraction & Push Notifications**: Asynchronous clinical document parsing (`extraction_queue`) and multi-device push delivery (`device_tokens`).

---

## 3. AMTRA Long-Term Vision (Post-FYP-II)

> **Status:** Planned (not implemented)

- **AMTRA (Governed Clinical AI)**: Longitudinal patient-consented AI decision support, explainable evidence citations (`KnowledgeChunk`), clinician-in-the-loop safety guardrails, and full auditability of AI-generated suggestions (`AiConversation`, `RecommendationFeedback`).

