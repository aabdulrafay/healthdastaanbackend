# Moderated Usability Test Plan

> **Status:** Current · **Last updated:** 2026-12-15 · **Owner:** Abdul Rafay · **Source of truth for:** Formal moderated usability study protocol, 7 core patient/doctor test tasks, System Usability Scale (SUS) scoring, and link to results

Related standards: [Engineering Rules](../../../AGENTS.md) · [Use Cases](../../01-requirements/USE_CASES.md) · [Auth Flows](../../01-requirements/AUTH_FLOWS.md) · [UX Standards](../../01-requirements/UX_STANDARDS.md) · [Results Template](RESULTS_2026-12-16.md)

---

## 1. Goal

This usability test checks whether real, non-technical people can complete HealthDastaan's core patient and doctor tasks on their own, without developer coaching or explanation.

Specifically, the study aims to:
1. Measure **task completion**, **time on task**, **error frequency**, and **points of confusion** across the mobile patient journey and web doctor journey.
2. Catch unclear wording, confusing navigation, validation gaps, or hidden actions before final evaluation.
3. Measure perceived usability using the **System Usability Scale (SUS)**.

---

## 2. Participants

- **Sample size:** **3 to 5 participants** (`P1`–`P5`).
- **Profile:** University students (non-computing disciplines where possible) or family members who use a smartphone and web browser in everyday life, and are **not** software developers or members of the HealthDastaan project team.
- **Language / theme mix:** Include at least one participant who tries **Urdu (RTL)** or **Dark theme** if comfortable, while recording English/Urdu and Light/Dark selections per session.
- **Safety & privacy rule:** **Synthetic data only.** Participants must never enter their real CNIC, real phone number, real email address, personal password, or real medical history.

---

## 3. Environment & Setup

Run the test against either the **isolated deployed test/staging system** or a **clean local isolated stack** (never production). Prepare and verify all equipment **15 minutes before** each session:

| Item | Requirement |
| --- | --- |
| **Android phone** | Running the current release-equivalent build of `healthdastaanmobileapp`, signed out on launch, battery ≥ 60%, Wi-Fi connected, screen brightness comfortable. |
| **Laptop** | Running Chrome or Edge open to a private/incognito window pointed at the Doctor Web Portal (`healthdastaanweb`) sign-in screen (`/login`), keyboard and mouse/trackpad ready. |
| **Synthetic test pack (printed/index card per participant)** | Assigned synthetic **patient** details (fake name, synthetic 13-digit CNIC `35202-000000X-Y`, synthetic Pakistani mobile `0300...`, synthetic email, test password) and pre-approved synthetic **doctor** credentials (account already approved by Admin, with at least one pre-created future `availability_slot` linked to a synthetic appointment or doctor profile so Task 5 and Task 6 work smoothly). |
| **OTP access (console/test inbox)** | If live SMS/email is not active on the test environment, the moderator keeps the server console (`OTP_CONSOLE_ENABLED=true` in test mode) or test mailbox open on a separate device **out of the participant's view** and hands the participant ONLY the arrived 6-digit synthetic OTP code as if it landed on their test phone/inbox—after the participant reaches the OTP screen on their own. |
| **Recording & timing** | Stopwatch/timer app, printed or digital copy of [RESULTS_2026-12-16.md](RESULTS_2026-12-16.md), consent script below, and a pen for quick verbatim notes. |

**Data reset between participants:** Give each participant a fresh synthetic patient identity (`P1`..`P5`) or clean slots/consents beforehand so left-over bookings or consents from an earlier participant do not change what the next person sees.

---

## 4. Consent Script (Read Aloud Before Starting)

Read the script below word for word before starting Task 1, and wait for a clear **"Yes"** before continuing:

> *"Thank you for helping us test HealthDastaan today. We are testing how easy the mobile app and doctor website are to use—we are testing the software, **not** you. There are no right or wrong answers, and if something is hard to find or confusing, that helps us improve the product.*
>
> *Please note three important rules for your privacy:*
> 1. *Do **not** type your real CNIC, real phone number, real email, real passwords, or any real health details. We have given you a completely fake test identity on this card to use for every task.*
> 2. *I will write down how long each task takes, any mistakes the software causes, and short comments you say out loud. No personal information about you will be stored or published.*
> 3. *Taking part is completely voluntary. You may take a break, skip any task, or **stop the session at any time** without giving a reason.*
>
> *Do you understand these points, and are you happy to begin?"*

Only start the session once the participant confirms verbally (record verbal consent in [RESULTS_2026-12-16.md](RESULTS_2026-12-16.md)).

---

## 5. Moderator Rules

1. **Prompt think-aloud:** Ask the participant before Task 1: *"As you go, please think out loud—tell me what you are looking for, what you think a button will do, and anything that surprises or confuses you."* Gently remind them (*"What are you thinking right now?"*) if they go silent for more than 20–30 seconds.
2. **Do NOT help or lead:**
   - Do not point at buttons, name tabs, say "scroll down", or explain medical/app terms while a task is running.
   - If the participant asks *"Did I do this right?"* or *"Should I tap here?"*, reply neutrally: *"What would you try if I weren't here?"*
3. **When to intervene (failure / unblock threshold):**
   - Only step in if the participant hits the **time limit**, asks to give up, or gets trapped in a dead end/system crash for more than 60 seconds with no recovery path.
   - If you help, mark `Completed = No` (if helped past the core step) or record `Help needed` with exact detail of what help was given, and note it in the Issues table.
4. **Keep test-card handover strict:** Hand over synthetic OTP codes **only after** the participant triggers OTP send on screen; do not read ahead for them.
5. **Note-taking:** Capture exact quotes word for word when participants hesitate, frown, sigh, or comment positively.
6. **Task 4 → Task 6 dependency handling:** Because Task 4 asks the participant to grant vitals access and then **withdraw** it, the patient must have **active** vitals consent for the doctor before Task 6 starts. Between Task 4 and Task 6 (or cleanly right after Task 4 succeeds), either ask the participant/moderator to re-grant vitals read access for the synthetic doctor account (without scoring that reset step) or switch to a prepared synthetic patient with active 7-day vitals consent so Task 6 can genuinely display shared vitals.

---

## 6. Test Tasks (7 Core Journeys)

Read each **Participant scenario** aloud (do **not** read the Success criteria or expected screen paths aloud). Start the timer as soon as you finish reading the prompt.

### Task 1 — Register as a patient and verify phone and email (`UC-01`)
- **Device:** Android phone (`healthdastaanmobileapp`)
- **Time limit:** **5 minutes** (`05:00`)
- **Participant scenario:** *"Using the fake patient details on your test card, create a new patient account in the app and verify both your phone number and your email address so your account is ready to use."*
- **Success criteria:**
  1. Submits synthetic registration form (name, phone, email, CNIC/password matching validation hints) without getting blocked permanently by unclear format errors.
  2. Completes **both** phone OTP and email OTP verification steps.
  3. Lands cleanly on the authenticated home screen (or profile completion prompt).

### Task 2 — Complete the profile and view your CNIC (`UC-01`, `UC-05`, `CR-02-11`)
- **Device:** Android phone (`healthdastaanmobileapp`)
- **Time limit:** **4 minutes** (`04:00`)
- **Participant scenario:** *"Finish filling in any required profile details for your patient account. Once saved, find your CNIC number on your profile and make the full CNIC number temporarily visible on screen."*
- **Success criteria:**
  1. Completes/saves required profile fields (`/phr/profile`).
  2. Finds the CNIC field showing a masked value by default.
  3. Uses the reveal/show action, re-confirms password when prompted, and sees the unmasked synthetic CNIC briefly.

### Task 3 — Add a blood pressure reading, then correct it (`UC-05`, `CR-02-12`)
- **Device:** Android phone (`healthdastaanmobileapp`)
- **Time limit:** **4 minutes** (`04:00`)
- **Participant scenario:** *"You just checked your blood pressure and want to save it as `130/85 mmHg`. Add that reading to your health record. Right after saving, imagine you misread the cuff—update that same reading to `120/80 mmHg`."*
- **Success criteria:**
  1. Opens Health Record / Book of Life (`/book-of-life`) and records a synthetic blood pressure vital (`130/85`).
  2. Locates the saved vital reading and edits/corrects it to `120/80` (entering reason if requested).
  3. Updated reading (`120/80`) appears cleanly in the record/timeline.

### Task 4 — Give a doctor read access to vitals for 7 days, then withdraw it (`UC-06`, `UC-07`)
- **Device:** Android phone (`healthdastaanmobileapp`)
- **Time limit:** **4 minutes** (`04:00`)
- **Participant scenario:** *"Give the doctor shown on your card permission to read **only your vitals** for **7 days**. Confirm the permission is active, and then take that permission back (withdraw it)."*
- **Success criteria:**
  1. Navigates to Consent (`/consent` / `/consent/grant`), selects the target synthetic doctor, scopes access to **Vitals** (Read), sets duration to **7 days**, and confirms.
  2. Verifies the granted consent appears in the active consents list.
  3. Opens the consent and **withdraws/revokes** it with confirmation, seeing its status change cleanly.
- *Moderator post-task reset:* After recording Task 4, quickly ensure an active vitals consent exists for the synthetic doctor (using the test card / quick reset) before starting Task 6.

### Task 5 — Book an appointment, pay in test mode, cancel and see the refund (`UC-14`, `UC-15`, `UC-17`, `CR-02-07`)
- **Device:** Android phone (`healthdastaanmobileapp`)
- **Time limit:** **5 minutes** (`05:00`)
- **Participant scenario:** *"Find the doctor listed on your card, pick an open appointment slot, and book it for a routine check-up. Complete the payment using test mode. Once booked, cancel the appointment and check that a refund is shown."*
- **Success criteria:**
  1. Opens Doctors (`/doctors`), selects the synthetic doctor, views PKT slots + fee, picks a slot, enters booking reason, and confirms (`POST /appointments`).
  2. Completes the test-mode payment flow (`paid` / confirmed state shown).
  3. Opens My Appointments (`/appointments`), cancels the booked appointment with a reason, confirms cancellation, and locates the **refunded** status/notice.

### Task 6 — As a doctor on the web, open the shared patient and view the vitals (`UC-08`)
- **Device:** Laptop browser (`healthdastaanweb`)
- **Time limit:** **3 minutes** (`03:00`)
- **Participant scenario:** *"Switch to the laptop and sign in with the **doctor** account on your test card. Find the patient who shared their health record with you and view their saved vitals."*
- **Success criteria:**
  1. Signs in to the Web Portal (`/login`) with synthetic doctor credentials.
  2. Navigates to **Shared patients** (`/doctor/patients` or `/doctor/records`).
  3. Selects the synthetic patient and locates the vitals section showing the recorded blood pressure reading (`120/80 mmHg`).

### Task 7 — As a doctor, request a change to your PMDC number (`CR-02-13`)
- **Device:** Laptop browser (`healthdastaanweb`)
- **Time limit:** **4 minutes** (`04:00`)
- **Participant scenario:** *"Stay logged in as the doctor. Suppose your registration record has a typo and you need to update your **PMDC number** to the new number shown on your card. Find where your PMDC number is listed and submit an official change request."*
- **Success criteria:**
  1. Navigates to Doctor Settings (`/doctor/settings`).
  2. Recognizes that the PMDC field is locked against direct editing and selects **Request change**.
  3. Enters the synthetic new PMDC number, reason (and test supporting reference/document if required), submits, and sees the pending change request listed along with any review warning notice.

---

## 7. Data Collected Per Task

For **every task** and **every participant**, the moderator records the following five metrics in [RESULTS_2026-12-16.md](RESULTS_2026-12-16.md):

| Metric | How to record |
| --- | --- |
| **Completed** | `Yes` (all success criteria met within time limit with no substantive moderator help) or `No` (timed out, gave up, blocked by system bug, or needed moderator rescue). |
| **Time** | Elapsed time in `mm:ss` from finishing task read-aloud to final criterion completed (or time limit reached). |
| **Errors** | Integer count + brief description of wrong navigation taps, misunderstood labels, form validation errors, or system error banners encountered. |
| **Help needed** | `None`, `Minor nudge` (neutral prompt that did not name the control), or `Help given` (moderator pointed out a step/control; record exact help given and mark `Completed = No`). |
| **Quotes** | Verbatim think-aloud quotes from the participant capturing expectation mismatches, confusion, or positive reactions. |

---

## 8. System Usability Scale (SUS)

Immediately after Task 7 finishes (before any group debrief), ask each participant to complete the **10-item System Usability Scale (SUS)** privately on a `1–5` scale (`1 = Strongly disagree`, `5 = Strongly agree`).

### SUS Questionnaire (10 Items)

| # | Statement | Scale (`1` Strongly disagree … `5` Strongly agree) |
| --- | --- | --- |
| **1** | I think that I would like to use this system frequently. | `1   2   3   4   5` |
| **2** | I found the system unnecessarily complex. | `1   2   3   4   5` |
| **3** | I thought the system was easy to use. | `1   2   3   4   5` |
| **4** | I think that I would need the support of a technical person to be able to use this system. | `1   2   3   4   5` |
| **5** | I found the various functions in this system were well integrated. | `1   2   3   4   5` |
| **6** | I thought there was too much inconsistency in this system. | `1   2   3   4   5` |
| **7** | I would imagine that most people would learn to use this system very quickly. | `1   2   3   4   5` |
| **8** | I found the system very cumbersome to use. | `1   2   3   4   5` |
| **9** | I felt very confident using the system. | `1   2   3   4   5` |
| **10** | I needed to learn a lot of things before I could get going with this system. | `1   2   3   4   5` |

### SUS Scoring Rule

Calculate each participant's SUS score out of **100** as follows:

1. **Odd items (`1, 3, 5, 7, 9` — positively worded):**
   $$\text{Contribution}_{\text{odd}} = x_i - 1$$
2. **Even items (`2, 4, 6, 8, 10` — negatively worded):**
   $$\text{Contribution}_{\text{even}} = 5 - x_i$$
3. **Sum all 10 item contributions** (range `0` to `40`), then **multiply by `2.5`**:
   $$\text{SUS Score} = 2.5 \times \left(\sum_{i \in \{1,3,5,7,9\}} (x_i - 1) + \sum_{i \in \{2,4,6,8,10\}} (5 - x_i)\right)$$
4. **Report:** Record each participant's individual `0–100` SUS score and compute the **mean** and **min–max range** across all participants in [RESULTS_2026-12-16.md](RESULTS_2026-12-16.md). As a general usability benchmark, a mean SUS score of **68 or higher** is considered above average; scores below **68** highlight workflows requiring follow-up fixes logged in [DEFECTS.md](../DEFECTS.md).
