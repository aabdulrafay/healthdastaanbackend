# Appointments & Scheduling API Guide

> **Status:** Current · **Last updated:** 2026-12-11 · **Owner:** Abdul Rafay · **Source of truth for:** `/v1/practitioners/me/slots*`, `/v1/practitioners/me/appointments`, `/v1/directory/practitioners/:id/slots`, and `/v1/appointments/*`

Controllers: `src/modules/appointments/appointments.controller.ts` · Guards: `JwtAuthGuard`, `RolesGuard`, `FeatureFlagsGuard` (`appointments`) · OpenAPI contract: [../openapi.json](../openapi.json)

---

## Endpoints (`8` Operations + `PATCH /v1/practitioners/me` `feeNightAmount`)

| Method | Path | Auth / Roles | Feature Flag | Purpose |
|---|---|---|---|---|
| `POST` | `/v1/practitioners/me/slots` | `JWT` (`@Roles('practitioner')`, approved) | `appointments` | Create one or many non-overlapping future availability slots (`online` or `in_person`) |
| `GET` | `/v1/practitioners/me/slots` | `JWT` (`@Roles('practitioner')`, approved) | `appointments` | List practitioner's own slots filtered by optional `from` / `to` ISO dates |
| `DELETE` | `/v1/practitioners/me/slots/:id` | `JWT` (`@Roles('practitioner')`, approved) | `appointments` | Delete an unbooked slot owned by the practitioner |
| `GET` | `/v1/practitioners/me/appointments` | `JWT` (`@Roles('practitioner')`, approved) | `appointments` | List practitioner's assigned appointments filtered by `from`, `to`, and `status` |
| `GET` | `/v1/directory/practitioners/:id/slots` | Public (`FeatureFlagsGuard`) | `appointments` | List free future slots for an approved active practitioner with computed `feeAmount`, `feeCurrency`, and `feeBand` |
| `POST` | `/v1/appointments` | `JWT` (`@Roles('patient')`) | `appointments` | Atomically reserve a free slot and snapshot consultation fee & band onto `appointments` |
| `GET` | `/v1/appointments/me` | `JWT` (`@Roles('patient')`) | `appointments` | List authenticated patient's own appointments filtered by `status`, `from`, `to` |
| `POST` | `/v1/appointments/:id/cancel` | `JWT` (`@Roles('patient', 'practitioner')`) | `appointments` | Cancel an active appointment before `startTime` with a required reason and release the slot |
| `POST` | `/v1/appointments/:id/complete` | `JWT` (`@Roles('practitioner')`, assigned approved) | `appointments` | Complete an appointment after `startTime`, creating a linked finished `Encounter` (`ambulatory` \| `virtual`) and queueing `fhir_sync_outbox` |

---

## Domain Rules (FYP-I Lean Scope)

- **Timezones**: All timestamps are stored and exchanged in UTC ISO 8601; day/night fee bands and UI schedules use `Asia/Karachi`.
- **Day & Night Fee Band**: `computeSlotFee` classifies `startTime` in `Asia/Karachi` within `22:00–05:59` as `night` (reading `practitioner_roles.fee_night_amount`, falling back to `fee_amount`) and `06:00–21:59` as `day` (`practitioner_roles.fee_amount`). The computed `feeAmount`, `feeCurrency`, and `feeBand` are copied onto `appointments` at booking time.
- **Slot Overlaps**: Half-open intervals `[start, end)` may be adjacent (`endA === startB`) but never overlapping (`409 SLOT_OVERLAP`) or in the past (`400 BAD_REQUEST`).
- **Atomic Booking**: `POST /v1/appointments` claims `availability_slots.is_booked` conditionally inside a transaction backed by the partial unique index `appointments_slot_id_active_uidx`. Competing bookings receive `409 SLOT_ALREADY_BOOKED`.
- **Completion & FHIR Outbox**: Completing an appointment (`POST /v1/appointments/:id/complete`) transitions status to `fulfilled`, inserts a finished `Encounter` (`appointment_id`), queues an `Encounter` upsert in `fhir_sync_outbox`, and writes an immutable `APPOINTMENT_COMPLETED` audit row. Booking does **not** grant clinical consent (`BR-M7-07`).

---

## Error Codes

- `409 SLOT_OVERLAP`: Submitted slot overlaps an existing slot or another slot in the batch.
- `409 SLOT_ALREADY_BOOKED`: Slot is already reserved (booking race or attempting to delete a booked slot).
- `400 APPOINTMENT_NOT_CANCELLABLE`: Cancellation attempted at/after `startTime` or on an already closed appointment.
- `400 APPOINTMENT_NOT_COMPLETABLE`: Completion attempted before `startTime` or on an inactive/cancelled/fulfilled appointment.

## Test-mode appointment payments (CR-02-07)

Payment endpoints use the v1 success envelope. Patients can send `paymentMethod` on `POST /v1/appointments`. Omission preserves legacy booking and leaves payment untracked. `pay_at_clinic` keeps the appointment booked and creates a pending clinic payment. `online_test` reserves a slot as `pending_payment` until the hold deadline or the appointment start time, whichever is earlier. It requires a valid PKR fee. An online booking request falls back to the clinic when `payments` is disabled. Payment-specific appointment responses include `paymentStatus` and patient responses during a hold include `paymentHoldUntil`.

| Request | Access | Result |
|---|---|---|
| `POST /v1/payments` | Owning patient | Submit `{ appointmentId, idempotencyKey }` for an active hold. Returns a mock checkout reference and payment summary. Reuse the original 1–128 character letters, digits, underscore or hyphen key to retry. |
| `POST /v1/payments/:id/test-result` | Owning patient | TEST MODE. Submit `{ outcome: 'success' \| 'failure' \| 'cancel' }`. Simulates a signed webhook. Returns `404` for a non-mock provider. |
| `POST /v1/payments/webhook/mock` | Mock provider HMAC | Send the raw JSON `{ reference, outcome }` with the hex HMAC-SHA256 in `X-Payment-Signature`. Returns `{ received: true }` within the success envelope. Invalid signatures or signed events that fail validation return `401 PAYMENT_WEBHOOK_INVALID`. |
| `GET /v1/payments/:id` | Owning patient | Returns id, appointment ID, amount in paisa, currency, method, status, checkout reference and paid time. |
| `GET /v1/payments/appointments/:id/status` | Owning patient, assigned doctor or appointment organization staff | Returns only `{ status }` within the envelope. Status can be null for a legacy appointment. |
| `POST /v1/payments/appointments/:id/paid-at-clinic` | Assigned doctor or appointment organization staff | Records clinic payment and returns status only. Repeating the request does not generate another audit event. |
| `GET /v1/admin/payments` | MFA-verified support, compliance or super admin | Read-only payment summaries with pagination. |

Online checkout and test simulation return `503 FEATURE_DISABLED` with `feature: payments` when disabled. The verified webhook can still settle existing payment attempts. A repeated verified result leaves the stored state unchanged. Cancellation of a recorded clinic payment records a refund pending manual handling. Existing booked and fulfilled appointment flows retain the original completion and encounter behavior.
