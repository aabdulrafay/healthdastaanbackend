<!-- PASTE AS: healthdastaanbackend/docs/contracts/USE_CASES.md (new file) -->

# HealthDastaan – Priority Use Cases (stabilization & M7, 2026-12-07)

> **Status:** Partial update · **Last updated:** 2026-12-12 · **Owner:** Abdul Rafay · **Source of truth for:** Priority stabilization, M7 Appointments, and CR-02 supplemental scenarios

These 18 use cases are the priority workflows for stabilization, M7 Appointments, and the demo. They do NOT replace the complete functional specifications. The full scope is in `docs/01-requirements/UNIFIED_SRS_v6.md` and `docs/01-requirements/M1-M10_TEAM_REVIEW.md`.

Rules for every use case:
- Identity, role, patientId, practitionerId and organizationId always come from the token on the backend, checked against the current account state.
- Every "Must reject" line needs a negative test. Every reject returns a clear errorCode and never leaks data.
- Every clinical read by someone other than the patient writes an audit_log row (granted or denied).

Actors: Patient (role patient, mobile); Doctor (role practitioner, mobile and web /doctor); Clinic staff (role org_staff, web /org); Admin (roles super_admin, verification_admin, admin portal); System (backend jobs only, e.g. FHIR sync to HAPI).

## UC-01 Patient registration with CNIC and OTP
Actor: Patient (mobile). Related: UC-M1-01, UC-M1-02, UC-M1-03, UC-M1-15; FR-001; BR-M1-01.
Main flow:
1. Patient enters name, CNIC or eligible national identifier, E.164 phone, email, date of birth, sex and password.
2. Backend checks duplicate phone, email and national identity before delivery, applies IP and identifier rate limits, and stages independent 10-minute phone and email OTP challenges. No permanent records exist yet.
3. Patient verifies each channel with `POST /v1/auth/verify-otp` and `channel: phone|email`; only after both succeed does the backend resolve MPI and atomically create permanent records.
4. Resend names a channel, replaces only that channel's code, and invalidates its previous code. The response identifies remaining channels but never contains a code.
5. After sign-in, a legacy account verifies missing contact channels through `/v1/auth/me/verify/start` and `/v1/auth/me/verify/confirm`. A later contact change is staged and takes effect only after OTP verification.
Must reject: duplicate phone/email/national identity with field-specific 409 and no account details; registration-check rate-limit excess; wrong, expired, replayed or superseded OTP; one verified channel creating a permanent account; two registrations creating duplicate identity; weak password; login before account activation.
Endpoints: POST `/v1/auth/register/patient`, POST `/v1/auth/verify-otp`, POST `/v1/auth/resend-otp`, POST `/v1/auth/me/verify/start`, POST `/v1/auth/me/verify/confirm`.
Fixed by: P2, P3, P6.

## UC-02 Login, session refresh and logout
Actors: all (mobile, web, admin). Related: UC-M1-04, UC-M1-09, UC-M1-13, UC-M1-16, UC-M1-17, UC-M1-19; FR-097.
Main flow:
1. User logs in with phone/CNIC/email and password.
2. Backend returns access + refresh tokens. Mobile stores them in flutter_secure_storage. Web and admin never see tokens in the browser: their server (BFF) keeps them in HttpOnly cookies.
3. When the access token expires, the client refreshes once; the old refresh token stops working (rotation).
4. Logout revokes the refresh token and clears all cached data on the device and in the BFF.
5. Admin login requires MFA (UC-M1-19, FR-097). If MFA is missing or incomplete, this is a Critical security and acceptance blocker; a warning banner does not satisfy it.
Must reject: wrong password (generic message); suspended or otherwise ineligible account (also on refresh and on protected requests); reused refresh token (revoke the whole session family); pending practitioner (see UC-03); org_staff opening /doctor, or practitioner opening /org; non-admin opening the admin portal.
Endpoints: POST /v1/auth/login, POST /v1/auth/refresh, POST /v1/auth/logout, GET /v1/auth/me.
Fixed by: P2, P6, P7, P8.

## UC-03 Practitioner registration and waiting for approval
Actor: Doctor (mobile or web). Related: UC-M1-06 to UC-M1-12, UC-M1-14.
Main flow:
1. Doctor registers with PMDC registration number, qualification, specialty and credential documents (or, with an existing verified patient account, requests the practitioner role).
2. Verify both phone and email OTP channels before creating permanent practitioner registration records. For an existing verified patient account, use the authorized role-addition workflow.
3. Create the pending practitioner application and applicable inactive independent organization. Professional login and access remain blocked until admin approval. Logging in as practitioner returns 403 PRACTITIONER_NOT_APPROVED and no professional tokens; the app shows an "awaiting approval" screen.
4. A dual-role user can still log in, but only the patient role is active until approval. After approval, the user can switch the active role through the approved role-switch workflow.
5. After approval, the doctor can edit the profile (bio, languages, service mode, fee) through /v1/practitioners/me.
Must reject: duplicate PMDC registration; login as practitioner before approval; switching to the practitioner role before approval; editing fields that need re-verification (registration number, name).
Endpoints: POST `/v1/auth/register/practitioner`, role-addition endpoint (existing), GET/PATCH `/v1/practitioners/me`.
Fixed by: P2, P3, P4, P6, P7.

## UC-04 Admin verifies a practitioner
Actor: Admin (admin portal). Related: M9 verification use cases.
Main flow:
1. Admin opens the verification queue (pending first) and opens one application.
2. Admin sees the real submitted data and documents (through the backend or a short-lived signed URL). Missing data shows "Not provided".
3. Admin approves, or rejects with a required reason, after a confirmation dialog.
4. Backend, in one transaction, stores verifiedBy and verifiedAt from the token, activates the doctor's organization on approval, and writes PRACTITIONER_APPROVED or PRACTITIONER_REJECTED to the audit log.
5. Admin lists, admin details, and admin audit events show the actor's stored full name; historical records without a name display “Name not set”.
5. Approved doctors appear in the directory; rejected doctors see the reason in the app.
Must reject: approving an account whose OTP is not verified; reject without reason; approving or rejecting twice at the same time; any non-admin role; invented default values in the admin UI.
Endpoints: GET /v1/admin/practitioners, GET /v1/admin/practitioners/:id, POST /v1/admin/practitioners/:id/approve, POST /v1/admin/practitioners/:id/reject, GET /v1/directory/practitioners.
Fixed by: P2, P4, P8.

## UC-05 Patient manages their own health record
Actor: Patient (mobile). Related: M4 use cases.
Main flow:
1. Patient adds or edits vitals (code + unit), allergies (category, type, criticality), conditions, medicine statements and documents.
2. Records entered by the patient are marked self-reported and "unconfirmed"; records from a clinic show the source organization and recorder.
3. Patient sees one timeline built by the backend, with the source of each record.
4. Each successful write queues a FHIR sync to HAPI automatically (no client call).
Must reject: patient creating medication requests (prescriptions) or encounters (403); any request carrying another patient's ID; invalid units or codes.
Endpoints: /v1/phr/me/* (observations, conditions, allergies, medication-statements, documents, timeline).
Fixed by: P2, P3, P4, P6.

## UC-06 Patient grants consent
Actor: Patient (mobile). Related: M2 use cases.
Main flow:
1. Patient picks a doctor (from the directory) or an organization.
2. Patient chooses data types (vitals, allergies, conditions, medicines, documents), purpose (treatment), access type (read and/or write; write only for organizations) and expiry date.
3. Backend creates the consent and writes CONSENT_GRANTED to the audit log. Read and write permissions are independent.
4. The grantee sees the patient in "Shared patients".
Must reject: expiry in the past; an unapproved or inactive practitioner or organization as grantee; a second active consent for the same grantee, purpose and access type (update instead).
Endpoints: POST /v1/consents, GET /v1/consents/me, GET /v1/consents/received.
Fixed by: P2, P3, P6.

## UC-07 Patient withdraws consent
Actor: Patient (mobile). Related: M2 use cases.
Main flow:
1. Patient opens active consents and withdraws one after a confirmation dialog.
2. Backend sets status withdrawn with the time, writes CONSENT_WITHDRAWN and invalidates any cached authorization.
3. The very next request from that grantee is denied and logged as denied.
Must reject: withdrawing someone else's consent; any access after withdrawal or after expiry; a request already in progress must not disclose data after the withdrawal is committed.
Endpoints: the existing consent withdraw endpoint, GET /v1/consents/me.
Fixed by: P3, P4, P6.

## UC-08 Doctor views a shared patient
Actor: Doctor (web /doctor and mobile).
Main flow:
1. Doctor opens "Shared patients": patients with an active consent for this doctor, with granted data types, access type and expiry.
2. With read consent, doctor opens a patient summary: allergies, active conditions, current medicines, latest vitals – only the consented types.
3. Every view writes an audit row the patient can see.
Must reject: a patient without consent (403 + denied audit row); a data type not in the consent; expired or withdrawn consent; a pending or suspended practitioner.
Endpoints: GET /v1/shared/patients, GET /v1/shared/patients/:patientId/summary, GET /v1/shared/patients/:patientId/{type}.
Fixed by: P4, P6, P7.

## UC-09 Clinic views and adds a record with consent
Actor: Clinic staff (web /org). Related: M8 use cases, FR-035.
Main flow:
1. Staff sees patients who gave the organization a consent. The list shows only minimal identity (name, age, gender, patient reference) and the consent scope (data types, access types, expiry).
2. With read consent: staff sees the consented summary (as in UC-08).
3. With write consent: staff submits a record (lab result or diagnosis) of a consented data type. Before every submission the backend checks current staff membership, clinical permission, organization eligibility and consent. Source organization and recorder come from the token; the record is marked confirmed by the clinic.
4. With write-only consent: staff can submit records but cannot read any clinical data (no summary, no lists, no FHIR read).
5. The record appears in the patient's timeline with the clinic's name and is synced to HAPI automatically.
Must reject: writing without write consent; writing a data type not in the consent; reading clinical data with write-only consent; a forged organizationId in the body; staff who left the organization; staff of another organization.
Endpoints: GET /v1/shared/patients, GET /v1/shared/patients/:patientId/summary, POST /v1/shared/patients/:patientId/{observations|conditions}.
Fixed by: P3, P4, P7.

## UC-10 Patient views who accessed their record
Actor: Patient (mobile). Related: M2 audit use cases.
Main flow:
1. Patient opens the access log and sees who viewed or added which data, when, and whether it was granted or denied.
Must reject: seeing another patient's log; any client editing or deleting log rows (append-only).
Endpoints: GET /v1/access-log/me (the duplicate /v1/consents/access-log/me is removed after client dependencies are checked).
Fixed by: P3, P4, P6.

## UC-11 Patient exports their record as FHIR
Actor: Patient (mobile). Related: M5 use cases.
Main flow:
1. Patient taps "Export" and receives a FHIR R4 Bundle of their own record (Patient + clinical resources, validated codes, identifier URIs, emergency contacts).
Must reject: a patient using /fhir/patients/:id/$everything with another ID; any client calling HAPI directly or triggering a manual sync.
Endpoints: GET /v1/fhir/me/$everything.
Fixed by: P3, P4, P6.

## UC-12 Patient manages emergency contacts
Actor: Patient (mobile). Related: M4 ICE use cases.
Main flow:
1. Patient adds, edits or removes an emergency contact (name, relationship, phone).
2. Contacts are included in the FHIR export as Patient.contact.
Must reject: another patient's contacts; invalid phone format.
Endpoints: GET/POST /v1/phr/me/contacts, PATCH/DELETE /v1/phr/me/contacts/:id.
Fixed by: P3, P4, P6.

## UC-13 Doctor manages availability slots
Actor: Doctor (role `practitioner`, mobile and web `/doctor/schedule`). Related: UC-M7-03, UC-M7-04; FR-070; BR-M7-01, BR-M7-02, BR-M7-05.
Main flow:
1. An approved, active doctor sets optional day (`feeAmount`) and night (`feeNightAmount`) consultation fees on their profile.
2. Doctor creates one or many future availability slots (`startTime`, `endTime`, `slotType`: `online` | `in_person`, optional `meetingLink` for online), stored in UTC. Adjacent slots (`endTime === next.startTime`) are allowed.
3. Doctor lists their slots in a date range (`from`, `to`) and can delete any unbooked slot.
4. Backend writes `SLOTS_CREATED` / `SLOT_DELETED` to `audit_log`.
Must reject: pending/rejected/suspended practitioner or unverified organization (403); limited `applicationToken` (403); slot in the past or `endTime <= startTime` (400); overlapping slot with an existing slot or within the same batch (409 `SLOT_OVERLAP`); deleting a booked slot (409 `SLOT_ALREADY_BOOKED`) or another doctor's slot (403).
Endpoints: PATCH /v1/practitioners/me, POST /v1/practitioners/me/slots, GET /v1/practitioners/me/slots, DELETE /v1/practitioners/me/slots/:id.

## UC-14 Patient views a doctor's free slots with fee
Actor: Patient (mobile). Related: UC-M7-01, UC-M7-02, UC-M7-05; FR-054, FR-055, FR-056, FR-070; BR-M7-01.
Main flow:
1. Patient opens an approved, active doctor's profile and requests free future availability slots within optional `from`/`to` bounds.
2. Backend filters strictly to unbooked (`isBooked = false`) future slots for active roles in verified organizations.
3. For each slot, the backend computes `feeBand` (`night` if `startTime` in `Asia/Karachi` is `22:00`–`05:59`, `day` for `06:00`–`21:59`) and `feeAmount` / `feeCurrency` from `practitioner_roles`.
Must reject: unapproved, rejected, or suspended practitioner (404); past or already-booked slots never appear.
Endpoints: GET /v1/directory/practitioners/:id/slots.

## UC-15 Patient books an appointment slot
Actor: Patient (mobile). Related: UC-M7-06, UC-M7-14, UC-M7-15; FR-056; BR-M7-01, BR-M7-03, BR-M7-04, BR-M7-05, BR-M7-07.
Main flow:
1. Patient selects a free future slot and submits `{ slotId, reason }`.
2. Backend resolves `patientId` strictly from the token, rechecks practitioner/role/organization eligibility, and atomically claims `availability_slots` (`isBooked = false -> true`) inside a transaction guarded by the partial unique index `appointments_slot_id_active_uidx`.
3. Backend computes and snapshots `feeAmount`, `feeCurrency`, and `feeBand` onto `appointments`, copies `meetingLink` (`jitsiLink`) if `online`, sets status `booked`, and writes `APPOINTMENT_BOOKED` to `audit_log`.
4. Booking does not grant clinical consent automatically (`BR-M7-07`).
Must reject: concurrent or duplicate booking of the same slot (409 `SLOT_ALREADY_BOOKED`); non-patient role or limited `applicationToken` (403); past slot or missing reason (400); unapproved/inactive doctor or organization (403/400).
Endpoints: POST /v1/appointments.

## UC-16 Patient and doctor view appointments
Actors: Patient (mobile), Doctor (mobile and web `/doctor/schedule`). Related: UC-M7-07, UC-M7-08; FR-056, FR-072, FR-116.
Main flow:
1. Patient lists their own appointments (optional `status`, `from`, `to`), seeing doctor details, clinic/type, time, computed fee/band, and status (`booked`, `fulfilled`, `cancelled`, etc.).
2. Approved doctor lists their own assigned appointments (optional `from`, `to`, `status`), seeing minimal patient identity (name, gender) and booking details.
Must reject: patient seeing another patient's appointments (RLS + token `patientId`); doctor seeing another doctor's appointments; non-patient on `/me` or pending/non-practitioner on `/practitioners/me/appointments` (403); limited `applicationToken` (403).
Endpoints: GET /v1/appointments/me, GET /v1/practitioners/me/appointments.

## UC-17 Cancel an appointment
Actors: Patient (mobile), Assigned Doctor (mobile and web `/doctor/schedule`). Related: UC-M7-09, UC-M7-10; FR-116, FR-171; BR-M7-04, BR-M7-06.
Main flow:
1. Patient or assigned doctor submits `{ reason }` before `appointment.startTime`.
2. Backend verifies caller ownership/assignment from the token, confirms status is cancellable (`booked` / `pending` / `arrived`) and `now < startTime`.
3. Inside one transaction, backend sets `status = cancelled`, `cancelledByUserId`, `cancelReason`, `cancelledAt`, frees the linked slot (`isBooked = false`), and writes `APPOINTMENT_CANCELLED` to `audit_log`.
Must reject: cancelling after `startTime` or cancelling an already `cancelled` / `fulfilled` appointment (400 `APPOINTMENT_NOT_CANCELLABLE`); cancelling another patient's or another doctor's appointment (403); missing/blank reason (400); limited `applicationToken` (403).
Endpoints: POST /v1/appointments/:id/cancel.

## UC-18 Doctor completes an appointment
Actor: Assigned Doctor (mobile and web `/doctor/schedule`). Related: UC-M7-12, UC-M7-13, UC-M7-16; FR-117; BR-M7-07.
Main flow:
1. After `appointment.startTime`, the assigned approved doctor submits optional `{ notes }`.
2. Backend verifies doctor assignment, active status (`booked` / `arrived`), and `now >= startTime`.
3. Inside one transaction, backend transitions `appointments.status` to `fulfilled` (`completedAt = now`), creates a linked `Encounter` (`appointmentId`, `status: finished`, `encounterClass: virtual` for `online` or `ambulatory` for `in_person`, `periodStart: startTime`, `periodEnd: now`), queues `Encounter` in `fhir_sync_outbox`, and writes `APPOINTMENT_COMPLETED` to `audit_log`.
Must reject: completing before `startTime` or completing a `cancelled` / already `fulfilled` appointment (400 `APPOINTMENT_NOT_COMPLETABLE`); completing by another doctor or non-practitioner (403); pending practitioner or limited `applicationToken` (403).
Endpoints: POST /v1/appointments/:id/complete.

## CR-02-09..13 supplemental acceptance scenarios

These scenarios supplement the approved requirements in [CR-02_REFINEMENT_RULES.md](CR-02_REFINEMENT_RULES.md). The backend paths are implemented; clinical reference mappings remain proposals and database-dependent E2E verification is blocked locally.

### CR-02-09 Shared validation
Main flow: normalize supported Pakistani phone inputs, trimmed lowercase email, names, national IDs, PMDC numbers, PKR fees, and recognized vital measurements on the backend; return field-specific error codes. Publish the machine-readable contract for client parity.
Must reject: unsupported foreign phone input, malformed or oversized email, names with digits, invalid CNIC length, malformed PMDC number, non-ISO issuing country, fractional/out-of-range fees, impossible vital values, invalid measurement time, and invalid blood-pressure pairs. Do not invent a CNIC checksum or clinical warning bands.

### CR-02-10 Practitioner capabilities
Main flow: resolve the approved practitioner category from server-side reference data and authorize each clinical write by capability; audit super-admin capability changes with a reason.
Must reject: client-supplied capability claims, unapproved practitioners, missing reference mapping, and categories without the required capability. Proposed category and qualification mappings remain unseeded until review.

### CR-02-11 Own identity reveal
Main flow: show masked identity (including passport and foreign national ID) by default; require current-password re-confirmation for a rate-limited, audited one-time reveal with `Cache-Control: no-store`. Password OR a fresh OTP satisfies the requirement; only the password path is implemented.
Must reject: another user's identity, a non-patient/non-practitioner role, stale or missing re-confirmation, requests over the rate limit, and a reveal when auditing is unavailable.

### CR-02-12 Record correction and history
Main flow: permit owner edits to self-entered records during the configured window; afterward require a reason and preserve the previous version; soft-remove with `entered-in-error`; permit history reads only to the owner or a clinician with category consent.
Main flow for provider records: the patient submits a correction request with a reason; it reaches the recorded author's inbox; the author amends with validated changes or declines with a note, both audited and consent-checked, with version history and a transactional FHIR upsert.
Must reject: patient edits to practitioner/organization records (`403 RECORD_NOT_EDITABLE_BY_PATIENT`), hard deletion, history access without ownership or active consent, post-window amendments without a reason, review by anyone other than the author with active treatment write consent, and changes that include identity or ownership fields.

### CR-02-13 Locked profile fields
Main flow: lock patient identity after the first consent, appointment, verification, or record link; lock approved professional/organization registration fields; process permitted updates through an audited, reviewed change request. Keep recorded years for retained qualifications unless the request supplies a valid replacement year.
Main flow: the user creates a request with a reason and optional supporting document, lists or cancels their own pending requests, and a verification/super administrator approves or rejects with a note. Approval revalidates the new value, applies it atomically, reruns MPI duplicate checks and queues the FHIR Patient update. Professional changes set `pending_review` (suspending prescribing) without touching existing appointments.
Must reject: direct updates to locked fields (`409 FIELD_LOCKED` with the field name), requests for fields not eligible for the role, documents not owned by the profile, review by a non-admin, review without a note, identity values appearing in list/search/log output, and approval of an identity already verified for another patient.

## Demo flow (all 12 use cases joined)
1. Patient registers and verifies OTP (UC-01).
2. Patient adds vitals, an allergy, a condition, a medicine and an emergency contact (UC-05, UC-12).
3. Doctor registers and sees "awaiting approval"; practitioner login is blocked (UC-03).
4. Admin approves the doctor (UC-04).
5. Patient grants the doctor read consent (vitals, allergies, conditions; treatment; 7 days) and grants the clinic write consent (UC-06).
6. Doctor opens the shared patient and sees only consented data (UC-08).
7. Clinic adds a lab result under write consent (UC-09).
8. Patient sees the new clinic record and the access log (UC-05, UC-10).
9. Patient withdraws the doctor's consent; the doctor's next request is denied and logged (UC-07).
10. Patient exports the full record as FHIR (UC-11).

## CR-02-07 test-mode appointment payment (UC-14 through UC-18)

**Main flow.** The patient selects a payment method for an available slot. The server snapshots the Karachi day or night fee, converts it to PKR paisa and atomically claims the slot. Pay-at-clinic keeps the existing booked flow and creates a pending clinic payment. For online test payment the patient starts checkout with an idempotency key. A verified mock success books the appointment and a failed, cancelled or expired hold releases the slot. Before-start cancellation of a paid mock appointment refunds it. A clinician may record a clinic payment and read status for an assigned appointment.

**Must reject.** Client-supplied prices, replay that would apply a second transition, forged webhooks, competing holds for one slot, another patient's payment, unassigned clinician access and administrative access without the required role and MFA. A disabled online checkout returns `FEATURE_DISABLED` and a new booking requesting it falls back to the clinic. The system accepts no card fields or real payment transactions.

### Abuse controls for implemented flows

A patient can hold up to three unexpired mock payment slots. A user can submit up to five profile change requests in a rolling 24-hour period. Overlapping duplicate active consents are rejected before a new grant is written.
