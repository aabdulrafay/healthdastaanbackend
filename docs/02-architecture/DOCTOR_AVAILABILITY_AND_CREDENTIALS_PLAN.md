> Status: Proposed · Last updated: 2026-12-23 · Owner: Abdul Rafay · Scope: G1–G7 (Credentials, Doctor Mobile Redesign, Day/Night Fees, Online Availability, Mode Switch, Time Requests, Network Errors)

# Doctor Availability, Credentials & Mobile Redesign Plan

## 0. Environment & Scope Note (Phase 1 Check)
- **Branches:** `rafay` in all four repositories (`healthdastaanbackend`, `healthdastaanweb`, `healthdastaanadmin`, `healthdastaanmobileapp`), synced with `origin/development` and clean prior to planning.
- **Database note:** `healthdastaanbackend/.env` currently points to Neon endpoint `ep-little-band-biqymn02` (the active Neon branch configured in `.env`), Cloudflare R2 (`healthdastaan-docs`), HAPI FHIR (`https://fhir.healthdastaan.com/fhir`), and `NODE_ENV=development` (console OTP). Before running any Phase 2 migration, confirm that `DATABASE_URL` targets the **Neon development branch** (never `main`/production).
- **Phase 1 rule:** Planning only — no source code or schema changes were made in Phase 1.

---

## 1. Current-State Findings (All Four Repositories)

### 1.1 Practitioner Categories, Profile Fields & Credential Upload (G1)
- **Backend (`healthdastaanbackend`):**
  - `practitioner_categories` (`prisma/schema.prisma:1002-1018`) stores `code`, `display`, capability flags (`canPrescribeMedicines`, `canOrderLabTests`, `canRecordDiagnoses`, `canWriteClinicalNotes`), and `active`. Currently active: `psychiatrist`, `clinical_psychologist`, `counselor`.
  - There is **no** per-category metadata defining which credential documents are required/optional, help text, or whether a PMDC/registration number is required.
  - `POST /v1/practitioners/me/credentials` (`src/modules/practitioners/practitioners.controller.ts:91-147`) accepts direct multipart (`file`, `docType`), validates MIME (`application/pdf`, `image/jpeg`, `image/png`), magic bytes, and size (`<= 5 MiB`), and uploads to S3/R2.
  - **Reproduced direct backend behavior:**
    - Pending practitioner (`counselor.pending@healthdastaan.local`): `POST /v1/practitioners/me/credentials` with `applicationToken` → **`201 Created`**.
    - Approved practitioner (`psychiatrist.demo@healthdastaan.local`): `POST /v1/practitioners/me/credentials` with access token → **`400 INVALID_STATUS_TRANSITION`** (`"Approved practitioners cannot upload new application credentials here."`).
- **Web (`healthdastaanweb`):**
  - **Why credential upload fails / breaks on web (reproduced):**
    1. **Approved doctor catch-22 on `/doctor/profile/complete`:** Both `psychiatrist.demo@healthdastaan.local` and `dr.approved@healthdastaan.com` have `credential_documents` in `missingFields` and are redirected by `src/middleware.ts` to `/doctor/profile/complete`. Submitting that form (`src/app/doctor/profile/complete/page.tsx:107-140`) first calls `PATCH /v1/practitioners/me` with `qualification` (which rejects approved doctors with `409 FIELD_LOCKED`) and then calls `POST /v1/practitioners/me/credentials` with hardcoded `docType: "pmdc_license"` (which rejects approved doctors with `400 INVALID_STATUS_TRANSITION`). Meanwhile, clicking **"Continue later"** navigates to `/doctor`, which `middleware.ts` immediately redirects back to `/doctor/profile/complete` (a redirect loop).
    2. **`hd_application_token` cookie `secure: true` (`src/lib/bff-application.ts:8`):** On plain HTTP non-localhost origins (e.g., LAN IP or `127.0.0.1`), browsers drop the `Secure` cookie, causing `/application` to fail with `401 UNAUTHORIZED`.
    3. **Proxy non-JSON error masking (`src/app/api/proxy/[...path]/route.ts:136-138`):** Non-JSON error bodies (e.g., `413` from reverse proxy or empty `500`) cause `JSON.parse(text)` to throw and return `502 BACKEND_UNREACHABLE`.
    4. **Category-blind `/application` UI:** Even for a `counselor`, `/application` defaults the dropdown to **`PMDC certificate`** and shows no category-specific document checklist, explanations, or per-document upload slots.
- **Mobile (`healthdastaanmobileapp`):**
  - `AwaitingApprovalScreen` (`lib/features/auth/presentation/awaiting_approval_screen.dart`) uses `PractitionerApplicationClient` (`lib/features/auth/data/practitioner_application_client.dart`) to call `POST /v1/practitioners/me/credentials`.
  - **Mobile upload bugs found:**
    1. `CompleteProfileScreen._uploadCredentialDocument()` (`lib/features/auth/presentation/complete_profile_screen.dart:222-246`) posts to the **wrong endpoint** (`/phr/documents` instead of `/v1/practitioners/me/credentials`) with hardcoded `docType: 'pmdc_license'`.
    2. `PractitionerApplicationClient` (`lines 72-82`) rejects any dev HTTP host other than `10.0.2.2:3000` or `localhost:3000` with `StateError('Invalid application API origin.')` (breaking physical-device LAN testing) and throws `ForbiddenException` on `kIsWeb`.
    3. `RegisterPractitionerScreen` hardcodes `_selectedGender = 'male'` (`line 49`), renders a free-text `registrationAuthority` defaulting to `'PMDC'` even for Psychologists/Counselors, and `AwaitingApprovalScreen` shows no category-specific document requirements or help text (only generic `invalidClinicalFile` on error).
- **Admin (`healthdastaanadmin`):**
  - `app/verification/page.tsx` always requires checking `id="check-pmdc-register"` (`"PMDC number checked on the public register"`) before enabling **Approve**, even for `clinical_psychologist` and `counselor` who do not require PMDC registration.

### 1.2 Day & Night Fees (G3)
- `PractitionerRole` stores `feeAmount` (day), `feeNightAmount` (night), and `feeCurrency` (`"PKR"`, validated as whole PKR `0..50,000`).
- `AppointmentsService.computeSlotFee` (`src/modules/appointments/appointments.service.ts:76-98`) hardcodes **night = `22:00–06:00 Asia/Karachi`** (`hour >= 22 || hour < 6`), falling back to `feeAmount` if `feeNightAmount` is null.
- **Mismatch found:** `healthdastaanweb` labels say `Day Consultation Fee (6:00 AM–10:00 PM PKT)` / `Night Consultation Fee (10:00 PM–6:00 AM PKT)`, there is **no `system_settings` table** in the backend, and G3 specifies **day `08:00–20:00`, night `20:00–08:00` `Asia/Karachi`** configurable by a super admin.
- Mobile `CompleteProfileScreen` only shows a single day fee input (no night fee), while `DoctorFeesScreen`, `DoctorsTabScreen`, `DoctorDetailScreen`, and `MyAppointmentsScreen` already show day/night badges.

### 1.3 Slots & Appointments (G4, G6)
- `AvailabilitySlot` (`availability_slots`) and `Appointment` (`appointments`) support single/bulk slot creation (`pg_advisory_xact_lock`, overlap check), atomic slot claiming (`updateMany` where `isBooked: false`), `online_test` payment holds (max 3 per patient), `pay_at_clinic`, cancellation before `startTime`, and completion at/after `startTime` (creating `Encounter` + queuing HAPI FHIR sync).
- There is currently **no** online/offline/busy availability state, **no** instant consultation request flow, and **no** slotless appointment time request flow.

### 1.4 Dual Roles & Role Switching (G5)
- Backend `POST /v1/auth/switch-role` (`src/modules/auth/auth.controller.ts:436-457`) already issues a scoped JWT with `activeRole` and `JwtStrategy.validate` enforces it. `GET /v1/auth/me` returns `roles`, `role`, and `profilesByRole`.
- **Mobile:** Makes **0 calls** to `/v1/auth/switch-role`. `HomeShellScreen` always shows the 5 patient tabs, and for dual-role users mixes doctor tools (`Doctor Tools` in drawer, `Practitioner Clinical Portal` card in Profile, `Schedule`/`Doctor Appointments`/`Shared Patients` buttons on `DoctorsTabScreen`, `Received Consent` on `HomeTabScreen`) directly into the patient app. Also `home_tab_screen.dart:124` links to non-existent `/doctor/awaiting-approval`, and `app_drawer.dart:252` checks non-existent `/doctor/credentials`.
- **Web:** `bff-allowlist.ts` allowlists `POST /v1/auth/switch-role`, but **no UI or service calls it**; `getPortalRole()` always picks `roles[0]`.

### 1.5 Network & Server Error Handling (G7)
- `error-codes.json` already defines `NETWORK_UNAVAILABLE`, `REQUEST_TIMEOUT`, and `SERVER_UNREACHABLE` in English and Urdu.
- **Mobile:** `OfflineBanner` (`lib/core/utils/offline_banner.dart`) watches `isOfflineProvider`, **which is never updated anywhere** (dead placeholder; no connectivity listener).
- **Web & Admin:** `apiClient` checks `navigator.onLine === false` only inside `catch` blocks when a request fails. Neither has `window` `online`/`offline` listeners or a persistent offline banner in the layout.

### 1.6 Doctor Screens Inventory & Nielsen Heuristic Audit (Severity 0–4)
Screenshots captured in `scratch/phase1-screenshots/` (`web_application_loaded.png`, `web_doctor_home.png`, `web_dr_home.png`, `mobile_initial.png`).

#### Mobile App Doctor Screens (`healthdastaanmobileapp`)
| Screen | Route | Key Issues (Nielsen Heuristic & Severity 0–4) |
| --- | --- | --- |
| `RegisterPractitionerScreen` | `/auth/register-practitioner` | **H5 Error Prevention (3):** Hardcodes `_selectedGender = 'male'` with no selector. **H2 Match Real World (3):** Shows free-text PMDC authority for Psychologists/Counselors. |
| `AwaitingApprovalScreen` | `/auth/awaiting-approval` | **H10 Help & Docs (3):** No per-category document list, no explanation of what each document must show, generic `invalidClinicalFile` error. |
| `CompleteProfileScreen` | `/profile/complete` | **H5 Error Prevention (4):** Uploads credentials to wrong endpoint (`/phr/documents`); no night fee field; approved doctors can get stuck if missing fields remain. |
| `HomeShellScreen` / `HomeTabScreen` | `/` | **H4 Consistency / H8 Minimalist (4):** No Doctor/Patient mode separation; doctor tools scattered across drawer, Home card, Doctors tab, and Profile card; broken `/doctor/awaiting-approval` route. |
| `DoctorScheduleScreen` | `/doctor/schedule` | **H1 Visibility of Status (3):** No Online/Offline/Busy status or incoming requests; slot creation only, no time-request management. |
| `DoctorAppointmentsScreen` | `/doctor/appointments` | **H1 Visibility (2):** Mixed list without clear Today / Upcoming / Past grouping; no instant vs scheduled distinction. |
| `DoctorFeesScreen` | `/doctor/fees` | **H6 Recognition (2):** Shows hardcoded hours or omits dynamic system day/night window explanation. |
| `SharedPatientsScreen` & `ReceivedConsentsScreen` | `/shared/patients`, `/consent/received` | **H8 Minimalist (2):** Buried inside `DoctorsTabScreen` and `HomeTabScreen` rather than a clean Doctor `Patients` tab. |

#### Web Portal Doctor Screens (`healthdastaanweb`)
| Screen | Route | Key Issues (Nielsen Heuristic & Severity 0–4) |
| --- | --- | --- |
| `ApplicationPage` | `/application` | **H2 Match Real World / H10 Help (3):** Shows `PMDC certificate` for counselors; no per-document checklist/help text; `Secure` cookie breaks non-localhost HTTP. |
| `DoctorProfileCompletePage` | `/doctor/profile/complete` | **H9 Recover from Errors (4):** Catch-22 upload failure for approved doctors (`409 FIELD_LOCKED` / `400 INVALID_STATUS_TRANSITION`); **"Continue later"** causes infinite middleware redirect loop. |
| `DashboardCounts` | `/doctor` | **H1 Visibility (3):** Only shows 2 basic counts; no Online/Offline toggle, no incoming consultation requests, no pending time requests. |
| `DoctorSchedulePage` | `/doctor/schedule` | **H4 Consistency (2):** Clean 7-day PKT grid, but lacks slotless time-request confirmation tab. |
| `DoctorSettingsPage` | `/doctor/settings` | **H4 Consistency (2):** Fee labels hardcode `(6:00 AM–10:00 PM PKT)` instead of system setting `(08:00–20:00 / 20:00–08:00)`. |
| `DoctorPatientsPage` & `DoctorRecordsPage` | `/doctor/patients`, `/doctor/records` | **H1 Visibility (1):** Functional; needs offline banner support (G7). |
| `DoctorMentalHealthPage` | `/doctor/mental-health` | **H1 (0):** Honest `PlannedState` placeholder (keep as-is). |

---

## 2. Design for G1 – Category-Driven Credential Rules & Upload Fixes
1. **Data Model (`practitioner_categories`):**
   - Add `requires_registration_number BOOLEAN NOT NULL DEFAULT true` (true for `psychiatrist`, false for `clinical_psychologist` and `counselor`).
   - Add `credential_requirements JSONB NOT NULL DEFAULT '[]'` storing an ordered array of `{ docType, labelEn, labelUr, helpTextEn, helpTextUr, required }`:
     - **Psychiatrist:** `requires_registration_number = true` (`12345-P`). Required: `pmdc_license` ("PMDC registration certificate – showing your full name, registration number and validity date"), `mbbs_degree` ("MBBS degree – final degree certificate showing your name, university and year"), `postgrad_degree` ("Psychiatry qualification – FCPS, MD, MCPS, or MRCPsych certificate"). Optional: `cnic_copy`, `experience_letter`.
     - **Clinical Psychologist:** `requires_registration_number = false` (hide PMDC field). Required: `degree` ("Clinical psychology degree – MS, MPhil, PhD, or ADCP final certificate showing your name, university and year"). Optional: `membership_certificate` (with optional membership/licence number field), `experience_letter`.
     - **Counselor:** `requires_registration_number = false` (hide PMDC field). Required: `degree` ("Psychology or counseling degree or diploma showing your name, institution and year"). Optional: `training_certificate`, `experience_letter`.
   - Expand `ALLOWED_PRACTITIONER_CREDENTIAL_DOC_TYPES` in `practitioner-application.dto.ts` to include `mbbs_degree`, `postgrad_degree`, `membership_certificate`, `training_certificate`, `cnic_copy` alongside existing values.
2. **Backend Rules & Endpoints:**
   - `GET /v1/reference/practitioner-categories` returns `requiresRegistrationNumber` and `credentialRequirements`.
   - Registration & `missingFields` computation: skip PMDC number check when `requiresRegistrationNumber === false`.
   - Credential upload: allow `pending`, `rejected`, **and** `approved` practitioners whose `missingFields` includes `credential_documents` (or via dedicated `POST /v1/practitioners/me/credentials` when profile requires documents) — or ensure approved doctors with existing credentials aren't flagged missing, and if `credential_documents` is missing, allow uploading without `INVALID_STATUS_TRANSITION`.
   - Admin verification (`GET /v1/admin/practitioners/:id` & `POST .../approve`): return category `requiresRegistrationNumber` + `credentialRequirements`; when `requiresRegistrationNumber === false`, do **not** require `pmdcRegisterCheckedAt` (`POST .../pmdc-register-check` stays skipped), and instead require `"Degree verified"` (+ `"Membership checked"` if optional membership doc/number is provided).
3. **Upload Fixes (Web & Mobile):**
   - **Web:** Fix `setApplicationCookie` (`secure: process.env.NODE_ENV === "production" && isHttps`), fix `/api/proxy/[...path]` non-JSON error parsing so real `4xx`/`413` codes pass through, remove locked `qualification` from `DoctorProfileCompletePage` for approved doctors, fix **"Continue later"** redirect loop, and build the per-document checklist UI (`"Documents we need from you"`, help text, accepted types `PDF, JPEG, PNG`, max `5 MiB`, progress bar, preview, replace, remove before submit) on `/application` and `/doctor/profile/complete`.
   - **Mobile:** Fix `CompleteProfileScreen._uploadCredentialDocument()` to call `POST /v1/practitioners/me/credentials` with the selected `docType`, relax `PractitionerApplicationClient` dev-mode check to allow LAN IPs in `dev` flavor, add gender selector on `RegisterPractitionerScreen`, hide PMDC field for Psychologist/Counselor, and build the same per-document checklist UI on `AwaitingApprovalScreen` / `CompleteProfileScreen`.

---

## 3. Design for G3 – Day & Night Fees + System Fee Schedule
- **New table `system_settings`:** `key TEXT PRIMARY KEY`, `value_json JSONB NOT NULL`, `updated_by_user_id UUID`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`.
- **Seeded `fee_schedule` setting:** `{ "dayStartHour": 8, "nightStartHour": 20, "timezone": "Asia/Karachi" }` (Day `08:00–20:00`, Night `20:00–08:00`).
- **Endpoints:**
  - `GET /v1/reference/fee-schedule` (public, cached 60s) so web, mobile, and admin display the active day/night hours dynamically.
  - `GET /v1/admin/settings` & `PATCH /v1/admin/settings/:key` (`super_admin` only, requires `reason`, audited in `audit_log`).
- **Server Fee Calculation:** `AppointmentsService.computeSlotFee(startTime, dayFee, nightFee)` reads the `fee_schedule` setting, converts `startTime` to `Asia/Karachi` hour, applies `night` if `hour >= nightStartHour || hour < dayStartHour`, else `day`. Applied identically to **slots**, **instant consultation requests**, and **time requests**. Clients never compute or send fees.
- **UI:** Doctors set Day & Night fees (whole PKR `0..50,000`) in Mobile `DoctorFeesScreen`, Mobile `CompleteProfileScreen`, and Web `/doctor/settings`. Patients see both fees on `DoctorDetailScreen` and the applicable fee + `"Night rate"` badge on every slot, `"Available now"` card, and time request.

---

## 4. Design for G4 – Online Availability & Instant Consultations (inDrive-style)

### 4.1 Real-Time Transport Comparison
| Option | Reliability on Stack (NestJS + Next.js BFF + Flutter) | Complexity | Decision |
| --- | --- | --- | --- |
| **Short Polling (5s active / 20s heartbeat)** | **High:** Works over standard HTTP/REST, Next.js BFF proxy, Cloudflare, and mobile background transitions without sticky sessions or WS upgrade issues. | **Low:** Reuses `JwtAuthGuard`, `RolesGuard`, rate limits, and `ErrorMapper`. | **Recommended (Phase 2)** |
| **Server-Sent Events (SSE)** | **Medium:** Next.js App Router BFF buffering and mobile reconnects on cellular switches add fragility. | **Medium:** Requires streaming proxy handling & reconnect state. | Future enhancement |
| **WebSockets (Socket.IO)** | **Medium-Low:** Requires sticky sessions / Redis adapter on multi-instance backend and cannot pass cleanly through Next.js serverless BFF. | **High:** Duplicate auth/heartbeat & connection lifecycle. | Deferred (with push notifications in FYP-II) |

### 4.2 Doctor Availability & Automatic Offline
- **Columns on `practitioners`:**
  - `availability_status` (`offline | online | busy`, default `offline`)
  - `last_heartbeat_at` (`TIMESTAMPTZ?`)
  - `availability_changed_at` (`TIMESTAMPTZ?`)
  - `offline_reason` (`TEXT?`, e.g., `signed_out`, `switched_to_patient_mode`, `inactivity_timeout`, `network_lost`, `manual`)
- **Rules:**
  - Only `verificationStatus === 'approved'` doctors can go `online` (`PRACTITIONER_NOT_APPROVED` 403 otherwise).
  - After sign-in in Doctor mode, mobile shows a prompt `"Go online now?"` (`Yes, go online` / `Stay offline`).
  - **Heartbeat:** Doctor app sends `POST /v1/practitioners/me/availability/heartbeat` every 30s while `online`.
  - **Automatic Offline (10 minutes):** Any query for online doctors (`GET /v1/directory/practitioners/available-now`) and a lightweight periodic sweep mark doctors with `availability_status = 'online'` and `last_heartbeat_at < now() - 10 minutes` as `offline` with `offline_reason = 'inactivity_timeout'`.
  - **Explicit triggers:** Signing out (`POST /v1/auth/logout`) sets `offline_reason = 'signed_out'`; switching to Patient mode (`POST /v1/auth/switch-role` to `patient`) sets `offline_reason = 'switched_to_patient_mode'`.
  - **Booked slot overlap:** When a booked slot's `[startTime, endTime)` is active, the doctor's effective status is `busy` (and instant requests are blocked during `[startTime - 5m, endTime)`).
  - **Clear banner:** When a doctor opens Doctor Home while `offline` with a non-manual `offline_reason`, show an alert banner with the exact reason (e.g., `"You are offline – you were inactive for 10 minutes"`) and a `"Go online"` button.

### 4.3 Instant Consultation Request Flow
- **New table `consultation_requests`:** `id`, `patient_id`, `practitioner_id`, `practitioner_role_id`, `consultation_type` (`online | in_person`), `reason` (optional short text), `fee_amount`, `fee_currency`, `fee_band`, `status` (`requested | accepted | declined | expired | cancelled`), `decline_reason`, `expires_at` (`createdAt + 60s`), `appointment_id` (nullable FK), `created_at`, `responded_at`.
- **Patient Side:**
  - `"Available now"` section on patient Home / Doctors tab (`GET /v1/directory/practitioners/available-now`, filterable by category, language, service mode). Shows photo/avatar, name, category, specialization, languages, current fee + Day/Night badge, and `"Online now"` badge.
  - `"Request consultation now"` sheet: optional short reason, consultation type (`online` default; `in_person` only if doctor's `serviceMode` allows it). **Crisis check:** if crisis keyword/rule triggers, show emergency helpline guidance and block request.
  - **One open request per patient** at a time (`CONSULTATION_REQUEST_ACTIVE` 409). Patient polls every 3–5s showing `"Waiting for the doctor to confirm"` + 60s countdown + `"Cancel request"`. On expiry, shows `"Doctor didn't respond in time"` with `"Choose another doctor"`.
- **Doctor Side:**
  - Polls `GET /v1/practitioners/me/consultation-requests?status=requested` every 5s. Shows incoming card with patient name, reason, fee, and 60s countdown + **Accept** / **Decline**.
  - **Atomic Accept (`POST /v1/practitioners/me/consultation-requests/:id/accept`):** Runs inside a DB transaction with `pg_advisory_xact_lock(hashtext(practitioner.id))`. Verifies request is `requested` and `expires_at > now()`, doctor is `online` and not `busy` / in an active slot, creates `Appointment` (`status: 'booked'`, server-computed fee, unique Jitsi room link `https://meet.jit.si/healthdastaan-<uuid>` if `online`), sets `practitioner.availability_status = 'busy'`, and marks request `accepted`. A doctor cannot accept two requests concurrently (`409`).
  - **Completion & Consent:** After acceptance, patient sees `"Appointment confirmed"` + optional `"Share your health record with Dr. X"` button (opens consent form pre-selected with that doctor). When doctor marks appointment completed, doctor chooses **Go Online** or **Stay Offline**.
- **Feature Flag & Admin:** Feature flag `instant_consultation` (default `true` in dev). Rate-limited (`10 requests / 10 min` per patient). Audit events logged (`PRACTITIONER_AVAILABILITY_CHANGED`, `CONSULTATION_REQUEST_CREATED`, `CONSULTATION_REQUEST_ACCEPTED`, `CONSULTATION_REQUEST_DECLINED`). Admin can view online doctors count & status in `/verification` or `/users`.

---

## 5. Design for G6 – Appointments Without Slots (Time Requests)
- **New table `appointment_requests`:** `id`, `patient_id`, `practitioner_id`, `practitioner_role_id`, `requested_start_time`, `requested_end_time` (default +30m), `proposed_start_time`, `proposed_end_time`, `consultation_type` (`online | in_person`), `reason`, `fee_amount`, `fee_currency`, `fee_band`, `status` (`pending_doctor | doctor_proposed | confirmed | declined | cancelled | expired`), `doctor_note`, `expires_at` (`min(createdAt + 24h, requestedStart - 1h)`), `appointment_id`, `created_at`, `updated_at`.
- **Flow:**
  1. On `DoctorDetailScreen` (when no suitable slot fits), patient taps `"Request an appointment"`, picks date, preferred time, consultation type, and short reason → `POST /v1/appointment-requests`. Server checks future time, no overlap with doctor's booked slots/appointments, and computes fee for that time (day/night).
  2. Status shows `"Pending – waiting for doctor confirmation"`.
  3. Doctor sees it in **Requests → Time Requests**: can **Confirm** (`POST .../confirm` → atomically verifies no overlap, creates `Appointment` with server fee + Jitsi link if online, sets `confirmed`), **Decline** (optional reason), or **Propose another time** (`POST .../propose` → sets `doctor_proposed`, patient can **Accept** or **Decline**).
  4. Expired requests (`expires_at <= now()`) transition lazily / via sweep to `expired` with notification. Nothing is booked until confirmed.

---

## 6. Design for G5 – Doctor Mode / Patient Mode Switch
- **Mobile (`healthdastaanmobileapp`):**
  - Add `activeModeProvider` synced with `user.activeRole` from `/v1/auth/me` and persisted in `SharedPreferences` as last-selected mode preference.
  - For dual-role users (`user.isDualRole`), show a prominent mode pill in the home header and Profile/Settings menu: **`Doctor mode` / `Patient mode`**.
  - Switching calls `POST /v1/auth/switch-role` (`targetRole: 'practitioner' | 'patient'`), updates the stored access token, sets the doctor **Offline** on the server if switching from Doctor → Patient while Online (`offlineReason: 'switched_to_patient_mode'`), and displays `"You are now offline because you switched to Patient mode"`.
  - **Mode isolation:**
    - **Doctor Mode:** Shows only Doctor Home, Requests, Appointments, Schedule, Patients, Profile, Settings. Zero patient PHR/vitals/AI tabs.
    - **Patient Mode:** Shows only Patient Home, Book of Life, Mental Health, Doctors, Profile. Zero doctor tools in drawer/tabs.
  - If an approved doctor without a `patient` profile switches to Patient mode, guide them to `/profile/complete?role=patient` to complete patient demographics. Server always enforces `activeRole` from the verified JWT.
- **Web (`healthdastaanweb`):**
  - Web blocks `patient`-only accounts (`WRONG_PORTAL`). For users with **both** `doctor` and `org` roles, add a `"Switch to Organization / Doctor Portal"` switcher in `PortalLayout` calling `POST /v1/auth/switch-role` and updating the `portal_role` cookie.

---

## 7. Design for G7 – Network & Server Error Messages (All 3 Client Apps)
- **Mobile (`healthdastaanmobileapp`):**
  - Wire `connectivity_plus` (plus periodic/on-resume reachability check) into `isOfflineProvider` so `OfflineBanner` appears automatically across all routes when offline and disappears when connectivity returns.
  - Keep form inputs intact on network/timeout failure; show `"The server is not responding. Please try again."` (`SERVER_UNREACHABLE` / `REQUEST_TIMEOUT`) with a **Retry** action.
  - If a doctor is `Online` and loses internet, `OfflineBanner` warns them immediately; after 10 minutes without heartbeat, the server sets them `Offline` (`network_lost` / `inactivity_timeout`).
- **Web (`healthdastaanweb`) & Admin (`healthdastaanadmin`):**
  - Add a `useOnlineStatus()` hook listening to `window` `online` and `offline` events, rendering a persistent `OfflineBanner` at the top of `PortalLayout` (web) and `AppShell` (admin) using `error-codes.json` (`NETWORK_UNAVAILABLE`, `REQUEST_TIMEOUT`, `SERVER_UNREACHABLE`) in English and Urdu.
  - Ensure all forms preserve state on failed submission and `ErrorState` provides a working Retry callback.

---

## 8. Design for G2 – Doctor Mobile App Redesign & Web Portal Updates

### 8.1 Mobile Bottom Navigation (Doctor Mode)
Clean 5-tab `NavigationBar` (48 dp+ targets, WCAG AA contrast, English & Urdu RTL, Light & Dark):
1. **Home** (`/doctor/home`)
2. **Requests** (`/doctor/requests` — Instant & Time Requests tabs)
3. **Appointments** (`/doctor/appointments` — Today, Upcoming, Past)
4. **Schedule** (`/doctor/schedule` — Weekly Slots)
5. **Profile** (`/doctor/profile` — Profile, Fees, Documents, Patients shortcut, Settings)

*(Shared Patients is accessible directly from Home quick actions and Profile → "Shared Patients", keeping bottom nav uncluttered at 5 tabs.)*

### 8.2 Wireframes (Doctor Mobile App)
```text
+-----------------------------------+   +-----------------------------------+
| [Doctor Mode v]   Dr. Ayesha  [O] |   | Requests                          |
+-----------------------------------+   | [ Instant (1) ]  [ Time Req (2) ] |
| ! Offline: inactive for 10 mins   |   +-----------------------------------+
|   [ Go online ]                   |   | INCOMING INSTANT REQUEST    [42s] |
+-----------------------------------+   | Ali Raza · Online · PKR 2,500     |
| (*) Availability: OFFLINE   [SW]  |   | "Need follow-up for anxiety"      |
+-----------------------------------+   | [ Decline ]         [ Accept ]    |
| INCOMING REQUEST            [48s] |   +-----------------------------------+
| Ali Raza · Online · PKR 2,500     |   | TIME REQUEST (Pending)            |
| [ Decline ]         [ Accept ]    |   | Sara · Thu 24 Dec, 8:30 PM (Night)|
+-----------------------------------+   | PKR 3,500 · In-person             |
| TODAY'S APPOINTMENTS              |   | [Decline] [Propose] [Confirm]     |
| > Next: 4:00 PM · Hamza (Online)  |   +-----------------------------------+
|   [ Start / Join ]  [ Complete ]  |
+-----------------------------------+
| Pending Time Requests (2)  [View] |
| Quick Stats: 3 Today | 12 Patients|
+-----------------------------------+
| [Home] [Req] [Appt] [Sched] [Prof]|
+-----------------------------------+

+-----------------------------------+   +-----------------------------------+
| Appointments                      |   | Profile & Settings                |
| [ Today ]  [ Upcoming ]  [ Past ] |   | Dr. Ayesha · Psychiatrist         |
+-----------------------------------+   | Mode: [Doctor] <-> [Patient]      |
| 4:00 PM · Hamza Khan              |   +-----------------------------------+
| Online · PKR 2,500 (Day) · Paid   |   | Consultation Fees                 |
| [ Join Link ]      [ Complete ]   |   | Day (08:00-20:00): PKR 2,500      |
+-----------------------------------+   | Night (20:00-08:00): PKR 3,500    |
                                        | [ Edit Fees ]                     |
                                        +-----------------------------------+
                                        | Credentials & Verification        |
                                        | [View/Upload Documents]           |
                                        | [Shared Patients (Consent)]       |
                                        | [Language: EN/UR] [Theme] [Logout]|
                                        +-----------------------------------+
```

### 8.3 Web Doctor Portal Updates (`healthdastaanweb`)
- `/doctor` Dashboard: Add **Online / Offline / Busy** toggle + heartbeat + offline reason banner, **Incoming Instant Requests** live card, and **Pending Time Requests** summary card.
- `/doctor/schedule`: Add **Time Requests** tab alongside Slots & Scheduled Appointments (`Confirm`, `Decline`, `Propose another time`).
- `/doctor/settings`: Update Day/Night fee labels dynamically from `GET /v1/reference/fee-schedule` (showing `08:00–20:00` / `20:00–08:00 PKT`).
- `/application` & `/doctor/profile/complete`: Category-driven document checklist with help text, preview, replace, remove, and fixed upload bugs.

---

## 9. Edge Cases, Test Plan & Estimates

### 9.1 Edge Cases Covered
1. **Network loss while Online:** Mobile/web shows offline banner immediately; after 10 min without heartbeat, server marks doctor `offline` (`inactivity_timeout` / `network_lost`).
2. **Instant request expiry (60s):** Patient sees expiry message and can pick another doctor; late `Accept` from doctor returns `409 REQUEST_EXPIRED`.
3. **Two patients request same doctor at once:** Both requests can be created if doctor is `online`, **or** first accepted atomically sets doctor `busy` and declines/blocks concurrent accepts with `409`.
4. **Doctor goes offline / switches to Patient mode during an open request:** Active `requested` instant requests for that doctor are marked `declined`/`cancelled` (`doctor_went_offline`) and the patient is notified on next poll.
5. **App killed while Online:** Heartbeat stops → server auto-offlines after 10 minutes.
6. **Slot overlap:** Instant requests blocked during active booked slots; time-request `Confirm` checks overlap against `AvailabilitySlot` and `Appointment` under advisory lock.

### 9.2 Test Plan
- **Backend:** Unit + E2E tests for category credential rules (Psychiatrist requires PMDC, Psychologist/Counselor do not), upload type/size, fee calculation at `07:59`, `08:00`, `19:59`, `20:00` `Asia/Karachi`, availability state machine + heartbeat + 10-min auto-offline + mode-switch/logout offline, atomic instant request accept (concurrency + expiry + slot overlap), time requests (confirm, decline, propose, expiry), role switch enforcement, feature flag `instant_consultation`, and zero-trust negative tests (wrong role, unapproved doctor, other doctor's request).
- **Mobile:** Widget tests for Doctor Home (switch, offline reason banner, incoming request countdown), mode switch, day/night fees, per-category document upload with help text, patient `"Available now"` + request flow, time request flow, `OfflineBanner` + retry, and Urdu RTL.
- **Web & Admin:** Unit + Playwright tests for document upload (`/application` & `/doctor/profile/complete`), day/night fees, online switch & requests, admin category-aware verification checklist, and offline banner + retry.
- **Two-device manual verification:** Emulator + Flutter Web (Doctor + Patient) covering go online → request → accept → complete → Wi-Fi off → mode switch → time request → slot overlap, with screenshots saved to `healthdastaanbackend/docs/05-quality/reports/ui-review/doctor-availability-<date>/`.

### 9.3 Size Estimates
| Work Package | Scope | Estimate |
| --- | --- | --- |
| **G1** | Upload bug fixes + category credential rules + checklist UI (BE, Web, Mobile, Admin) | **M** |
| **G7** | Network/offline banner & retry across Mobile, Web, Admin | **S** |
| **G3** | `system_settings` fee schedule + day/night fees across BE, Web, Mobile, Admin | **S** |
| **G5** | Doctor/Patient mode switch on Mobile + Web `doctor`/`org` switcher | **M** |
| **G4** | Availability status, heartbeat, auto-offline, `"Available now"`, instant requests | **L** |
| **G6** | Slotless appointment time requests + propose/confirm flow | **M** |
| **G2** | Doctor mobile app redesign (5-tab UI) + Web doctor dashboard/schedule updates | **L** |

---

## 10. Short ADR Draft (for `docs/07-decisions/DECISIONS.md`)

> ### ADR-BE-011: Short-Polling Availability & Category-Driven Practitioner Credentials
> - **Status:** Proposed (2026-12-23)
> - **Context:** Doctors need inDrive-style online availability, instant consultation requests, slotless time requests, configurable day/night fee windows, and category-specific credential checklists across NestJS, Next.js BFF, and Flutter.
> - **Decision:**
>   1. Use **REST short polling** (5s active request polling, 30s heartbeat, 10-minute server-side inactivity auto-offline) instead of WebSockets/SSE so all traffic passes reliably through standard JWT guards, rate limiters, and the Next.js BFF without sticky sessions.
>   2. Store per-category credential requirements (`requiresRegistrationNumber`, `credentialRequirements`) in `practitioner_categories` and the day/night fee schedule (`08:00–20:00` / `20:00–08:00 Asia/Karachi`) in `system_settings` so super admins can adjust them without code deploys.
>   3. Keep `Appointment` creation atomic on doctor confirmation (for both instant and time requests) under `pg_advisory_xact_lock`, preventing double-booking and slot overlap.
> - **Consequences:** Simple, zero-trust server-enforced state machine with predictable failure modes; real-time push notifications and WebSocket upgrades remain deferred to FYP-II.
