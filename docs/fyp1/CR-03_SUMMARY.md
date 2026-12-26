# CR-03 Summary — Final FYP-I Closure (R1–R7 & Security Hardening)

- **Date:** 2026-12-26
- **Migration:** `20261226000000_fyp1_final_r1_r7_fields` (additive only)

---

## Scope & Changes

1. **R1 (`FR-007` BMI):** Server-side BMI (`weight_kg / height_m^2`) and WHO category computed in `PhrService.getLatestVitals` and displayed on mobile `AddObservationScreen` (with `"Add height"` / `"Add weight"` prompt if incomplete).
2. **R2 (`FR-014` Emergency ICE Card):** `GET/PATCH /v1/phr/me/ice-card` backed by `patients.ice_card_config` and mobile offline-cached `EmergencyIceCardScreen`.
3. **R3 (`FR-044` Practitioner Affiliation Requests):** Practitioner affiliation request (`POST /v1/practitioners/me/affiliations`), org admin accept/decline (`POST /v1/organizations/me/affiliations/:id/accept|decline`), and practitioner leave (`DELETE /v1/practitioners/me/affiliations/:id`) with audit logging and web UI (`/doctor/settings`, `/org/staff`).
4. **R4 (`FR-061` Organization Clinical Document Upload):** Consent-gated `POST /v1/shared/patients/:patientId/documents` storing to private R2, attributing organization source, blocking `front_desk`, and queuing HAPI `DocumentReference` outbox events; exposed on web `/org/audits`.
5. **R5 (`FR-067` Front-Desk Clinic Slots):** `POST /v1/organizations/me/slots` and `DELETE /v1/organizations/me/slots/:id` enforcing clinic membership, no overlaps, no past times, and booked-slot protection on `/org/schedule`.
6. **R6 (`FR-069` Appointment Arrival & Completion):** `POST /v1/appointments/:id/arrive`, `POST /v1/appointments/:id/no-show`, and `arrived -> completed` support in `AppointmentsService`, Web (`/org/schedule`, `/doctor/schedule`), and Mobile (`DoctorAppointmentsScreen`).
7. **R7 (`FR-080` Platform Admin API Client Control):** `PATCH /v1/admin/api-clients/:id/suspend` and `restore`, immediate token rejection (`403 API_CLIENT_SUSPENDED`) in `JwtStrategy`, Admin UI controls (`/organizations`), and Web status indicator (`"Suspended by platform"` on `/org/nodes`).
8. **S1/S2 Security Review:** Audited all `withContext({ systemContext: true })` usages and added cross-clinic isolation E2E coverage in `test/fyp1-r1-r7-security.e2e-spec.ts`.
