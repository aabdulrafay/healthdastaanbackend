# Appointments & Scheduling API Guide

> **Status:** Current · **Last updated:** 2026-12-07 · **Owner:** Abdul Rafay · **Source of truth for:** `/v1/practitioners/me/slots*`, `/v1/practitioners/me/appointments`, `/v1/directory/practitioners/:id/slots`, and `/v1/appointments/*`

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
