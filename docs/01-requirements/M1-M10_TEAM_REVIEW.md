<!-- PASTE AS: healthdastaanbackend/docs/contracts/M1-M10_TEAM_REVIEW.md (new file, do not edit) -->

**FYP-I  
Functional Design &  
Quality Assurance Review**

Modules M1–M10 | Consolidated team review edition

27 November 2026 • Version 1.0 review draft

Last updated: 2026-12-05 (navigation links)

Purpose: provide one shareable, editable review reference for the requirements, use cases, business rules, workflow risks, scenario coverage and release verification of FYP-I.

| **Document control** | **Details**                                                                                                               |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Status               | Proposed review specification; not approved or verified against code.                                                     |
| Basis                | Unified SRS V6.0 draft; Project Document V5; Architecture V2; module plans; prior M1–M10 reviews and user clarifications. |
| Audience             | Development team and FYP supervisor; applicable clinical/technical reviewers.                                             |
| Scope                | M1–M9 functional specifications; M10 technical QA. M0 dependency only; M11 and P2/P3 implementation excluded.             |
| Evidence             | Synthetic data only. No tests executed in this consolidation.                                                             |
| Review action        | Approve, amend or defer requirements and policy gaps before implementation acceptance.                                    |

Prepared as a consolidated revision, not a verbatim export of the chat. Use-case and scenario IDs are local to this document; several earlier scenario matrices are condensed into grouped test variants. Earlier exact M1–M4 response text was not available in full. The original SRS requirements are reproduced from the supplied V6 draft and retain their identifiers.

# Review guide and contents

Use the Word Navigation pane to jump to each module and its numbered sections. Each chapter contains the nine-part specification structure, with M10 presented as a technical QA plan. Use the scenario matrix alongside the shared test families to expand individual fixtures for every field and role.

| **Module** | **Chapter**                                                                                                    | **Use cases**          |
| ---------- | -------------------------------------------------------------------------------------------------------------- | ---------------------- |
| M1         | [<span class="underline">Authentication and Role Management</span>](#m1--authentication-and-role-management)    | 20                     |
| M2         | [<span class="underline">Consent and Audit</span>](#m2--consent-and-audit)                                      | 13                     |
| M3         | [<span class="underline">Master Patient Index (MPI)</span>](#m3--master-patient-index-mpi)                      | 10                     |
| M4         | [<span class="underline">PHR Clinical</span>](#m4--phr-clinical)                                                | 20                     |
| M5         | [<span class="underline">FHIR Repository and API</span>](#m5--fhir-repository-and-api)                          | 14                     |
| M6         | [<span class="underline">Clinical Documents</span>](#m6--clinical-documents)                                    | 11                     |
| M7         | [<span class="underline">Appointments</span>](#m7--appointments)                                                | 16                     |
| M8         | [<span class="underline">Organization Integration</span>](#m8--organization-integration)                        | 21                     |
| M9         | [<span class="underline">Admin Tools and Control Plane</span>](#m9--admin-tools-and-control-plane)              | 21                     |
| M10        | [<span class="underline">Application Polish and Technical QA</span>](#m10--application-polish-and-technical-qa) | 40 integrated journeys |

## Review conventions

| **Label**      | **Meaning**                                                                                                |
| -------------- | ---------------------------------------------------------------------------------------------------------- |
| Baseline       | Exact requirement from V6 draft, subject to formal approval.                                               |
| Clarified      | User-stated workflow rule: OTP before permanent registration and admin approval before professional login. |
| Proposed / TBD | Suggested safeguard or unresolved policy; requires team decision.                                          |
| Not run        | Scenario is designed, not executed. Never infer pass from coverage.                                        |
| Blocked        | Acceptance criterion depends on an unresolved decision.                                                    |
| Cross-module   | Supporting requirement; primary ownership stays with its assigned module.                                  |

FYP-I draft baseline: 78 applicable functional requirements (including shared FR-127) and 19 applicable non-functional requirements. P2 clinical routing, mental health, AI and ratings, P3 reminders/video/OCR and future ETL remain outside mandatory P1 scope. Counts must be updated after approval of new requirements.

## Source register

  - HealthDastaan\_Unified\_SRS\_v6\_Review.docx — 26 Nov 2026, draft; Sections 3–8.

  - HealthDastaan Project Document V5.docx — original functional baseline and scope.

  - HealthDastaan Architecture Document v2.docx — data dictionary, workflows, decisions and APIs.

  - HealthDastaan Modules, Features and Work Division.docx — M0–M21 scope, slices and gates.

  - HealthDastaan FYP Modules Features Checklist.docx; FYP1 Completion Plan 30Nov.docx; Final Project Plan and Roles & Responsibility Matrix.docx — delivery plans and status snapshots.

  - M1–M10 prior review conversation — proposed scenarios, safeguards and user corrections.

# Shared test contract

Execute each applicable test family independently for every field, endpoint and actor. These families complement, not replace, the specific scenario tables. Inapplicable families require a documented reason. Every scenario uses synthetic fixtures and begins with known data state.

| **ID** | **Category**  | **Input / condition**                                                            | **Expected result**                                              |
| ------ | ------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| U01    | Negative      | Wrong type, missing, null, empty or whitespace input                             | Reject or apply approved optional-field rule; no mutation.       |
| U02    | Boundary      | Minimum, maximum, just outside bounds; zero; precision                           | Approved field-specific constraints; blocked if not defined.     |
| U03    | Data          | Unicode/Urdu/English; punctuation, dates, zones; large lists                     | Preserve meaning and use approved bounds/ordering.               |
| U04    | Permission    | Authorized actor, unrelated role, wrong owner/tenant, expired or revoked session | Only currently authorized actors and scopes allowed.             |
| U05    | Security      | Manipulated IDs, protected fields, direct API access, injection fixtures         | No unauthorized access, mutation or unsafe execution.            |
| U06    | State         | Every allowed and disallowed transition; stale screen                            | Valid transition only; unresolved policy blocks test.            |
| U07    | Concurrency   | Double-click, two users, duplicate submit, simultaneous edit                     | One intended effect; valid consistent state.                     |
| U08    | Failure       | Network drop before/during/after operation; service, database or storage timeout | No false success; no authorization bypass.                       |
| U09    | Recovery      | Failure at each persistence step; response lost; restart; safe retry             | Rollback or documented recovery; actual result recovered.        |
| U10    | Privacy/audit | Inspect response, log, cache, metadata and protected audit events                | No unnecessary secrets/PHI; accurate attributable evidence.      |
| U11    | Integration   | Change identity, consent, role, tenant or eligibility concurrently               | Current authorization and correct associations maintained.       |
| U12    | Usability     | Loading, empty, validation, success, failure and retry states                    | Accurate feedback; no fabricated data or false empty.            |
| U13    | Compatibility | Supported mobile/web, language, RTL and device/browser variants                  | Consistent backend behavior and usable UI.                       |
| U14    | Performance   | Large supported input and concurrent workloads                                   | Integrity preserved; targets require approval where unspecified. |

## Cross-cutting authorization and test evidence

Each protected operation requires trusted actor context, current account/role/membership, ownership or approved patient authorization, tenant isolation and permitted operation. Never infer clinical access from an appointment or admin title. Record test ID, FR, commit/build, environment, synthetic fixture, expected/actual result, status, defect and evidence. All tests in this document start Not Run.

# M1 — Authentication and Role Management

FYP-I | 14 direct baseline requirements | 20 use cases | Team review / Not run

## 1\. Module summary

**Purpose and scope:** Individual accounts, patient and practitioner registration, organization staff authentication, active role selection and admin MFA.

**Actors:** Patient; practitioner; staff member; admin; authentication service; MPI

**Dependencies:** M0 configuration; M2 authorization; M3 patient identity; M8 affiliations; M9 approval

**Inputs / outputs:** Inputs are the authenticated actor, approved request fields and applicable existing records; outputs are the committed domain result, permitted view, or explicit denial/error. Specific data and outcomes are defined in the use cases and field checks.

**Out of scope:** Later-phase functionality and unapproved business-policy changes. This chapter does not establish clinical, retention or operational policies that the source has not approved.

### Baseline requirements

| **Requirement** | **Exact V6 draft requirement**                                                                                                           | **Acceptance criterion**                                                                     |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| FR-001          | The system shall register a patient account after validating the required registration fields and verifying the phone number by OTP.     | Valid registration creates one account; invalid or unverified submission creates none.       |
| FR-002          | The system shall authenticate a patient using valid credentials.                                                                         | Valid credentials create a session; invalid credentials do not.                              |
| FR-003          | The system shall allow a patient to update permitted profile fields.                                                                     | Saved valid changes persist; another patient's profile cannot be edited.                     |
| FR-063          | The system shall allow a health professional to register as an independent practitioner.                                                 | Pending practitioner created with individual organization affiliation.                       |
| FR-064          | The system shall allow a health professional to request affiliation with a registered hospital or clinic.                                | Affiliation pending until authorized organization approval.                                  |
| FR-065          | The system shall authenticate a health professional using valid credentials.                                                             | Valid login opens authorized role; invalid login denied.                                     |
| FR-066          | The system shall allow a health professional to submit credential evidence for verification.                                             | Evidence accessible to authorized verifier only; pending review created.                     |
| FR-067          | The system shall allow a health professional to create a professional profile.                                                           | Required profile fields persist; unpublished until approved.                                 |
| FR-068          | The system shall allow a health professional to update permitted professional profile fields.                                            | Updated fields persist; credential changes trigger applicable re-verification.               |
| FR-069          | The system shall publish a professional in the directory only while their verification status is approved and active.                    | Unverified, rejected and suspended professionals excluded.                                   |
| FR-080          | The system shall authenticate organization staff through individually attributable accounts.                                             | Individual staff session scoped to membership; shared organization credentials not required. |
| FR-097          | The system shall authenticate platform administrators in a separate restricted admin portal using MFA.                                   | Non-admin and incomplete MFA denied.                                                         |
| FR-114          | The system shall allow a user holding both patient and practitioner roles to select their active role without creating a second account. | Role switch changes permissions; stale or invalid role denied.                               |
| FR-115          | The system shall validate the identity identifier type against the user's selected nationality or country policy.                        | Pakistan and foreign fixtures accept configured identifiers; unsupported types rejected.     |

### Core business rules

**BR-M1-01** No permanent account before OTP.

**BR-M1-02** No professional login before approval.

**BR-M1-03** One individual account can hold multiple roles.

**BR-M1-04** No shared hospital login.

**BR-M1-05** Approval, account status and role membership are independent.

**BR-M1-06** Identifiers follow country policy.

**BR-M1-07** Use secure sessions and current authorization..

## 2\. Use case list

| **UC ID** | **Use case**                                  | **Primary actor**    | **Priority** |
| --------- | --------------------------------------------- | -------------------- | ------------ |
| UC-M1-01  | Patient registration                          | Patient              | High         |
| UC-M1-02  | Request and resend OTP                        | Patient/practitioner | High         |
| UC-M1-03  | Verify OTP                                    | Patient/practitioner | High         |
| UC-M1-04  | Patient login                                 | Patient              | High         |
| UC-M1-05  | Update patient profile                        | Patient              | High         |
| UC-M1-06  | Register independent practitioner             | Practitioner         | High         |
| UC-M1-07  | Request affiliated practitioner registration  | Practitioner         | High         |
| UC-M1-08  | Submit professional credentials               | Practitioner         | High         |
| UC-M1-09  | Practitioner login                            | Practitioner         | High         |
| UC-M1-10  | Create professional profile                   | Practitioner         | High         |
| UC-M1-11  | Update professional profile                   | Practitioner         | High         |
| UC-M1-12  | Enforce professional eligibility              | System               | High         |
| UC-M1-13  | Authenticate organization staff               | Staff member         | High         |
| UC-M1-14  | Switch active role                            | Dual-role user       | High         |
| UC-M1-15  | Validate nationality and identifiers          | Patient/practitioner | High         |
| UC-M1-16  | Refresh session                               | User                 | High         |
| UC-M1-17  | Logout and session revocation                 | User                 | High         |
| UC-M1-18  | Recover account / reset credential (proposed) | User                 | High         |
| UC-M1-19  | Admin login and MFA                           | Platform admin       | High         |
| UC-M1-20  | API client authentication                     | Hospital system      | High         |

## 3\. Detailed use cases

### UC-M1-01 — Patient registration

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Patient registration when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Valid registration context.

**Main flow:** 1. Enter details. 2. validate country/identifier and contact. 3. create temporary verification challenge. 4. verify OTP. 5. resolve MPI and persist one account only after verification. 6. return outcome.

**Alternate flows (branch on stated condition):** Existing eligible account: direct to approved sign-in/recovery; imported patient: secure identity claim, not automatic ownership.

**Exception / error flows:** Missing field, invalid identifier, failed OTP, conflicting identity or persistence failure: no permanent unverified account.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Missing field, invalid identifier, failed OTP, conflicting identity or persistence failure: no permanent unverified account.

**Business rules:** M1 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-001, FR-115 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M1-02 — Request and resend OTP

**Primary actor:** Patient/practitioner. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Request and resend OTP when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Temporary registration context.

**Main flow:** 1. Validate contact. 2. issue scoped challenge. 3. deliver OTP. 4. apply expiry and rate limits. 5. replace or reuse challenge under policy.

**Alternate flows (branch on stated condition):** Delivery fails: allow controlled retry; change phone: invalidate old challenge under policy.

**Exception / error flows:** Incorrect destination, rate limit, provider timeout: no false verification.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Incorrect destination, rate limit, provider timeout: no false verification.

**Business rules:** M1 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-001, FR-063, FR-065 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M1-03 — Verify OTP

**Primary actor:** Patient/practitioner. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Verify OTP when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Valid outstanding challenge.

**Main flow:** 1. Submit code. 2. match challenge and contact. 3. check expiry/attempt limits. 4. atomically consume successful challenge. 5. continue registration.

**Alternate flows (branch on stated condition):** Incorrect code: controlled retry; expired code: request new challenge.

**Exception / error flows:** Replay, wrong contact, excessive attempts: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Replay, wrong contact, excessive attempts: deny.

**Business rules:** M1 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-001, FR-063 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M1-04 — Patient login

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Patient login when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Verified eligible account.

**Main flow:** 1. Validate credentials. 2. check current account status. 3. issue secure access/refresh session. 4. resolve patient role.

**Alternate flows (branch on stated condition):** Existing dual-role account: select eligible patient role; invalid password: safe generic error.

**Exception / error flows:** Unknown user, suspended account, database failure: no session.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unknown user, suspended account, database failure: no session.

**Business rules:** M1 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-002 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M1-05 — Update patient profile

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Update patient profile when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authorized own profile.

**Main flow:** 1. Retrieve own profile. 2. edit allowed fields. 3. validate. 4. persist permitted changes. 5. refresh profile.

**Alternate flows (branch on stated condition):** Contact or identifier change requires approved verification; unchanged values: no unintended update.

**Exception / error flows:** Other patient's ID, protected role/status fields, conflicts: reject.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Other patient's ID, protected role/status fields, conflicts: reject.

**Business rules:** M1 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-003, FR-115 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M1-06 — Register independent practitioner

**Primary actor:** Practitioner. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Register independent practitioner when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Verified registration challenge.

**Main flow:** 1. Submit personal/professional details. 2. validate. 3. create pending professional application and applicable independent affiliation. 4. submit evidence. 5. await review.

**Alternate flows (branch on stated condition):** Existing patient account: approved role-add path, not second account; affiliation activation after prerequisites.

**Exception / error flows:** Missing credential, failed OTP, duplicate professional identity: no active practice.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Missing credential, failed OTP, duplicate professional identity: no active practice.

**Business rules:** M1 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-063, FR-066 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M1-07 — Request affiliated practitioner registration

**Primary actor:** Practitioner. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Request affiliated practitioner registration when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Verified registration/onboarding context.

**Main flow:** 1. Select eligible organization. 2. submit credential evidence and affiliation request. 3. record pending relationship. 4. await organization and platform review.

**Alternate flows (branch on stated condition):** Independent practitioner requests additional affiliation; organization declines request.

**Exception / error flows:** Unknown/suspended organization, wrong identity or duplicate relationship: no active affiliation.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unknown/suspended organization, wrong identity or duplicate relationship: no active affiliation.

**Business rules:** M1 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-064, FR-066 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M1-08 — Submit professional credentials

**Primary actor:** Practitioner. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Submit professional credentials when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Secure onboarding or approved credential context.

**Main flow:** 1. Select required evidence. 2. validate file. 3. securely persist references. 4. associate with application. 5. submit for review.

**Alternate flows (branch on stated condition):** Replace evidence under approved correction policy; missing evidence: remain incomplete.

**Exception / error flows:** Malicious file, unauthorized application, storage failure: no unsafe evidence publication.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Malicious file, unauthorized application, storage failure: no unsafe evidence publication.

**Business rules:** M1 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-066 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M1-09 — Practitioner login

**Primary actor:** Practitioner. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Practitioner login when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Approved and eligible practitioner.

**Main flow:** 1. Validate credentials. 2. check verified application, account and role eligibility. 3. issue permitted session.

**Alternate flows (branch on stated condition):** Pending/rejected: show safe status via approved channel, not portal; dual role: patient access evaluated separately.

**Exception / error flows:** Unapproved, suspended or invalid credentials: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unapproved, suspended or invalid credentials: deny.

**Business rules:** M1 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-065, FR-069 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M1-10 — Create professional profile

**Primary actor:** Practitioner. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Create professional profile when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Eligible practitioner and role.

**Main flow:** 1. Enter approved profile fields. 2. validate professional and organization context. 3. save profile. 4. evaluate publication.

**Alternate flows (branch on stated condition):** Multiple affiliations: role-specific details; missing optional information: display accurately.

**Exception / error flows:** Unapproved role, unauthorized organization, invalid fields: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unapproved role, unauthorized organization, invalid fields: deny.

**Business rules:** M1 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-067 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M1-11 — Update professional profile

**Primary actor:** Practitioner. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Update professional profile when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authorized professional profile.

**Main flow:** 1. Retrieve profile. 2. validate allowed changes. 3. reassess credential-sensitive fields. 4. save. 5. refresh publication eligibility.

**Alternate flows (branch on stated condition):** New affiliation or changed credential: approved review policy; optional values cleared as permitted.

**Exception / error flows:** Forged approved status, cross-role edit or failed write: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Forged approved status, cross-role edit or failed write: deny.

**Business rules:** M1 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-068, FR-069 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M1-12 — Enforce professional eligibility

**Primary actor:** System. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Enforce professional eligibility when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Current account and professional state.

**Main flow:** 1. Check approval, active account and applicable role. 2. expose directory/booking only if eligible. 3. recheck on requests.

**Alternate flows (branch on stated condition):** One affiliation revoked, others active: keep unrelated eligibility; reactivation: reassess prerequisites.

**Exception / error flows:** Stale state, dependency failure: fail closed.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Stale state, dependency failure: fail closed.

**Business rules:** M1 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-069 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M1-13 — Authenticate organization staff

**Primary actor:** Staff member. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Authenticate organization staff when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Active account and eligible membership.

**Main flow:** 1. Validate credentials. 2. resolve membership and role. 3. establish trusted organization scope. 4. return permitted workspace.

**Alternate flows (branch on stated condition):** Multiple organizations: select authorized context; pending member: no access.

**Exception / error flows:** Shared credential, invalid scope, suspended organization: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Shared credential, invalid scope, suspended organization: deny.

**Business rules:** M1 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-080 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M1-14 — Switch active role

**Primary actor:** Dual-role user. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Switch active role when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authenticated user holding eligible roles.

**Main flow:** 1. List eligible roles. 2. select role. 3. verify current eligibility. 4. establish new authorization context. 5. refresh navigation and cached data.

**Alternate flows (branch on stated condition):** Pending professional role: unavailable; patient role remains subject to independent policy.

**Exception / error flows:** Invalid role, stale session, unauthorized role injection: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Invalid role, stale session, unauthorized role injection: deny.

**Business rules:** M1 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-114 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M1-15 — Validate nationality and identifiers

**Primary actor:** Patient/practitioner. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Validate nationality and identifiers when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Registration/profile context.

**Main flow:** 1. Resolve configured nationality policy. 2. validate identifier type/format and issuer. 3. normalize. 4. protect sensitive identity data. 5. pass to MPI.

**Alternate flows (branch on stated condition):** Foreign nationality: configured passport/other identifier; unsupported policy: explicit response.

**Exception / error flows:** Wrong country/type, malformed input or conflicting identity: reject or review.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Wrong country/type, malformed input or conflicting identity: reject or review.

**Business rules:** M1 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-115 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M1-16 — Refresh session

**Primary actor:** User. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Refresh session when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Valid refresh context.

**Main flow:** 1. Validate token and account/role. 2. apply approved rotation. 3. issue fresh session. 4. invalidate old token as required.

**Alternate flows (branch on stated condition):** Expired refresh: require login; role removed: deny affected scope.

**Exception / error flows:** Replay/tampered token or database failure: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Replay/tampered token or database failure: deny.

**Business rules:** M1 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-002, FR-065, FR-080, FR-097 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M1-17 — Logout and session revocation

**Primary actor:** User. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Logout and session revocation when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Existing session.

**Main flow:** 1. Invalidate applicable session. 2. clear protected client state and tokens. 3. return signed-out state.

**Alternate flows (branch on stated condition):** All-device logout if approved; already logged out: safe result.

**Exception / error flows:** Network failure: no false server revocation assertion.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Network failure: no false server revocation assertion.

**Business rules:** M1 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-002, FR-065, FR-080, FR-097 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M1-18 — Recover account / reset credential (proposed)

**Primary actor:** User. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Recover account / reset credential (proposed) when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Approved recovery channel.

**Main flow:** 1. Identify account safely. 2. verify recovery evidence. 3. change credential. 4. revoke affected sessions. 5. confirm outcome.

**Alternate flows (branch on stated condition):** Lost contact: approved recovery review; invalid evidence: no reset.

**Exception / error flows:** Enumeration, expired challenge, replay: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Enumeration, expired challenge, replay: deny.

**Business rules:** M1 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-002, FR-065, FR-080 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M1-19 — Admin login and MFA

**Primary actor:** Platform admin. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Admin login and MFA when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Provisioned admin and MFA.

**Main flow:** 1. Validate primary credentials. 2. issue/verify MFA challenge. 3. establish restricted admin session.

**Alternate flows (branch on stated condition):** Expired MFA: approved retry; invalid factor: deny.

**Exception / error flows:** Non-admin, skipped MFA, suspended account: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Non-admin, skipped MFA, suspended account: deny.

**Business rules:** M1 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-097 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M1-20 — API client authentication

**Primary actor:** Hospital system. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** API client authentication when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Issued scoped client (M5/M8).

**Main flow:** 1. Validate credential hash, organization eligibility and scope. 2. issue service token. 3. enforce current authorization.

**Alternate flows (branch on stated condition):** Subset scope: allow if approved; revoked client: deny.

**Exception / error flows:** Wrong secret, excessive scope or cross-tenant context: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Wrong secret, excessive scope or cross-tenant context: deny.

**Business rules:** M1 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-089, FR-172, FR-162 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

## 4\. Scenario matrix

IDs Rxxx are consolidation-specific. Grouped conditions should be executed as separate fixtures; shared test families U01–U14 apply independently. Any expected result dependent on an undefined policy is Blocked until approved.

| **Scenario ID** | **UC** | **Category**          | **Input / condition**                                                                                                             | **Expected result**                                                |
| --------------- | ------ | --------------------- | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| M1-R001         | 01     | Happy                 | Valid registration context; valid input                                                                                           | Execute main flow; confirm actual authorized outcome.              |
| M1-R002         | 01     | Alternate             | Existing eligible account: direct to approved sign-in/recovery; imported patient: secure identity claim, not automatic ownership. | Apply alternate branch; no unintended effect.                      |
| M1-R003         | 01     | Negative / failure    | Missing field, invalid identifier, failed OTP, conflicting identity or persistence failure: no permanent unverified account.      | Reject or recover without unauthorized or false successful result. |
| M1-R004         | 01     | Data / state          | Abandon OTP and retry same contact                                                                                                | Retry permitted without permanent identifier blockage              |
| M1-R005         | 01     | Concurrency           | Concurrent verified submissions                                                                                                   | One account only                                                   |
| M1-R006         | 01     | Data / state          | Imported matching CNIC/phone                                                                                                      | No automatic claim without approved proof                          |
| M1-R007         | 01     | Failure / recovery    | OTP succeeds but persistence fails                                                                                                | Safe retry/no partial account.                                     |
| M1-R008         | 02     | Happy                 | Temporary registration context; valid input                                                                                       | Execute main flow; confirm actual authorized outcome.              |
| M1-R009         | 02     | Alternate             | Delivery fails: allow controlled retry; change phone: invalidate old challenge under policy.                                      | Apply alternate branch; no unintended effect.                      |
| M1-R010         | 02     | Negative / failure    | Incorrect destination, rate limit, provider timeout: no false verification.                                                       | Reject or recover without unauthorized or false successful result. |
| M1-R011         | 02     | Boundary / negative   | Expired or consumed challenge                                                                                                     | Denied                                                             |
| M1-R012         | 02     | Data / state          | Resend then submit old code                                                                                                       | Approved invalidation policy                                       |
| M1-R013         | 02     | Concurrency           | Two requests in parallel                                                                                                          | No uncontrolled challenge issuance                                 |
| M1-R014         | 02     | Data / state          | OTP provider unavailable                                                                                                          | No permanent registration.                                         |
| M1-R015         | 03     | Happy                 | Valid outstanding challenge; valid input                                                                                          | Execute main flow; confirm actual authorized outcome.              |
| M1-R016         | 03     | Alternate             | Incorrect code: controlled retry; expired code: request new challenge.                                                            | Apply alternate branch; no unintended effect.                      |
| M1-R017         | 03     | Negative / failure    | Replay, wrong contact, excessive attempts: deny.                                                                                  | Reject or recover without unauthorized or false successful result. |
| M1-R018         | 03     | Security / permission | Wrong/null code                                                                                                                   | No verified state                                                  |
| M1-R019         | 03     | Data / state          | Correct OTP used twice                                                                                                            | One consumption                                                    |
| M1-R020         | 03     | Concurrency           | Verify and resend overlap                                                                                                         | One consistent challenge state                                     |
| M1-R021         | 03     | Failure / recovery    | Verification response lost                                                                                                        | Recover state safely.                                              |
| M1-R022         | 04     | Happy                 | Verified eligible account; valid input                                                                                            | Execute main flow; confirm actual authorized outcome.              |
| M1-R023         | 04     | Alternate             | Existing dual-role account: select eligible patient role; invalid password: safe generic error.                                   | Apply alternate branch; no unintended effect.                      |
| M1-R024         | 04     | Negative / failure    | Unknown user, suspended account, database failure: no session.                                                                    | Reject or recover without unauthorized or false successful result. |
| M1-R025         | 04     | Data / state          | Unverified account                                                                                                                | Denied                                                             |
| M1-R026         | 04     | Security / permission | Wrong password                                                                                                                    | Denied without account enumeration                                 |
| M1-R027         | 04     | Data / state          | Suspended user with correct password                                                                                              | Denied                                                             |
| M1-R028         | 04     | Concurrency           | Parallel logins                                                                                                                   | Approved session policy.                                           |
| M1-R029         | 05     | Happy                 | Authorized own profile; valid input                                                                                               | Execute main flow; confirm actual authorized outcome.              |
| M1-R030         | 05     | Alternate             | Contact or identifier change requires approved verification; unchanged values: no unintended update.                              | Apply alternate branch; no unintended effect.                      |
| M1-R031         | 05     | Negative / failure    | Other patient's ID, protected role/status fields, conflicts: reject.                                                              | Reject or recover without unauthorized or false successful result. |
| M1-R032         | 05     | Data / state          | Change nationality/identifier type                                                                                                | Configured compatibility validated                                 |
| M1-R033         | 05     | Data / state          | Duplicate contact                                                                                                                 | Approved conflict handling                                         |
| M1-R034         | 05     | Data / state          | Protected field injection                                                                                                         | Denied                                                             |
| M1-R035         | 05     | Concurrency           | Concurrent edit                                                                                                                   | No inconsistent profile.                                           |
| M1-R036         | 06     | Happy                 | Verified registration challenge; valid input                                                                                      | Execute main flow; confirm actual authorized outcome.              |
| M1-R037         | 06     | Alternate             | Existing patient account: approved role-add path, not second account; affiliation activation after prerequisites.                 | Apply alternate branch; no unintended effect.                      |
| M1-R038         | 06     | Negative / failure    | Missing credential, failed OTP, duplicate professional identity: no active practice.                                              | Reject or recover without unauthorized or false successful result. |
| M1-R039         | 06     | Data / state          | OTP abandoned                                                                                                                     | No permanent registration                                          |
| M1-R040         | 06     | Data / state          | Existing patient identity                                                                                                         | One account                                                        |
| M1-R041         | 06     | Data / state          | Pending practitioner attempts login                                                                                               | Denied                                                             |
| M1-R042         | 06     | Failure / recovery    | One-person organization activation fails                                                                                          | No inconsistent operational eligibility.                           |
| M1-R043         | 07     | Happy                 | Verified registration/onboarding context; valid input                                                                             | Execute main flow; confirm actual authorized outcome.              |
| M1-R044         | 07     | Alternate             | Independent practitioner requests additional affiliation; organization declines request.                                          | Apply alternate branch; no unintended effect.                      |
| M1-R045         | 07     | Negative / failure    | Unknown/suspended organization, wrong identity or duplicate relationship: no active affiliation.                                  | Reject or recover without unauthorized or false successful result. |
| M1-R046         | 07     | Data / state          | Organization accepts before credential approval                                                                                   | No professional login                                              |
| M1-R047         | 07     | Concurrency           | Simultaneous invitation and request                                                                                               | No duplicate active relationship                                   |
| M1-R048         | 07     | Data / state          | Revoked organization                                                                                                              | No eligible activation.                                            |
| M1-R049         | 08     | Happy                 | Secure onboarding or approved credential context; valid input                                                                     | Execute main flow; confirm actual authorized outcome.              |
| M1-R050         | 08     | Alternate             | Replace evidence under approved correction policy; missing evidence: remain incomplete.                                           | Apply alternate branch; no unintended effect.                      |
| M1-R051         | 08     | Negative / failure    | Malicious file, unauthorized application, storage failure: no unsafe evidence publication.                                        | Reject or recover without unauthorized or false successful result. |
| M1-R052         | 08     | Data / state          | Incomplete credential set                                                                                                         | Approval blocked                                                   |
| M1-R053         | 08     | Data / state          | Changed evidence after review                                                                                                     | Re-verification policy                                             |
| M1-R054         | 08     | Data / state          | Other applicant ID                                                                                                                | Denied                                                             |
| M1-R055         | 08     | Failure / recovery    | Upload fails                                                                                                                      | No false submission.                                               |
| M1-R056         | 09     | Happy                 | Approved and eligible practitioner; valid input                                                                                   | Execute main flow; confirm actual authorized outcome.              |
| M1-R057         | 09     | Alternate             | Pending/rejected: show safe status via approved channel, not portal; dual role: patient access evaluated separately.              | Apply alternate branch; no unintended effect.                      |
| M1-R058         | 09     | Negative / failure    | Unapproved, suspended or invalid credentials: deny.                                                                               | Reject or recover without unauthorized or false successful result. |
| M1-R059         | 09     | Data / state          | OTP verified but approval pending                                                                                                 | Denied                                                             |
| M1-R060         | 09     | Data / state          | Approved and active                                                                                                               | Eligible session                                                   |
| M1-R061         | 09     | Data / state          | Rejected/suspended                                                                                                                | Denied                                                             |
| M1-R062         | 09     | Security / permission | Stale token after suspension                                                                                                      | Protected access blocked.                                          |
| M1-R063         | 10     | Happy                 | Eligible practitioner and role; valid input                                                                                       | Execute main flow; confirm actual authorized outcome.              |
| M1-R064         | 10     | Alternate             | Multiple affiliations: role-specific details; missing optional information: display accurately.                                   | Apply alternate branch; no unintended effect.                      |
| M1-R065         | 10     | Negative / failure    | Unapproved role, unauthorized organization, invalid fields: deny.                                                                 | Reject or recover without unauthorized or false successful result. |
| M1-R066         | 10     | Boundary / negative   | Fee/specialty invalid                                                                                                             | Rejected                                                           |
| M1-R067         | 10     | Data / state          | Pending applicant publishes                                                                                                       | Denied                                                             |
| M1-R068         | 10     | Data / state          | Profile creation retry                                                                                                            | No duplicate profile.                                              |
| M1-R069         | 11     | Happy                 | Authorized professional profile; valid input                                                                                      | Execute main flow; confirm actual authorized outcome.              |
| M1-R070         | 11     | Alternate             | New affiliation or changed credential: approved review policy; optional values cleared as permitted.                              | Apply alternate branch; no unintended effect.                      |
| M1-R071         | 11     | Negative / failure    | Forged approved status, cross-role edit or failed write: deny.                                                                    | Reject or recover without unauthorized or false successful result. |
| M1-R072         | 11     | Data / state          | Change protected verification fields                                                                                              | Denied                                                             |
| M1-R073         | 11     | Data / state          | Credential changed after approval                                                                                                 | Approved re-review policy                                          |
| M1-R074         | 11     | Data / state          | Fee update                                                                                                                        | Existing appointment history policy preserved.                     |
| M1-R075         | 12     | Happy                 | Current account and professional state; valid input                                                                               | Execute main flow; confirm actual authorized outcome.              |
| M1-R076         | 12     | Alternate             | One affiliation revoked, others active: keep unrelated eligibility; reactivation: reassess prerequisites.                         | Apply alternate branch; no unintended effect.                      |
| M1-R077         | 12     | Negative / failure    | Stale state, dependency failure: fail closed.                                                                                     | Reject or recover without unauthorized or false successful result. |
| M1-R078         | 12     | Data / state          | Pending/rejected/suspended profiles                                                                                               | Excluded                                                           |
| M1-R079         | 12     | Data / state          | Revocation during booking                                                                                                         | No ineligible new booking                                          |
| M1-R080         | 12     | Boundary / negative   | Reactivated but credentials invalid                                                                                               | Not automatically published.                                       |
| M1-R081         | 13     | Happy                 | Active account and eligible membership; valid input                                                                               | Execute main flow; confirm actual authorized outcome.              |
| M1-R082         | 13     | Alternate             | Multiple organizations: select authorized context; pending member: no access.                                                     | Apply alternate branch; no unintended effect.                      |
| M1-R083         | 13     | Negative / failure    | Shared credential, invalid scope, suspended organization: deny.                                                                   | Reject or recover without unauthorized or false successful result. |
| M1-R084         | 13     | Security / permission | Other tenant ID                                                                                                                   | Denied                                                             |
| M1-R085         | 13     | Security / permission | Removed member old token                                                                                                          | Denied                                                             |
| M1-R086         | 13     | Data / state          | Org suspended                                                                                                                     | No operational access.                                             |
| M1-R087         | 14     | Happy                 | Authenticated user holding eligible roles; valid input                                                                            | Execute main flow; confirm actual authorized outcome.              |
| M1-R088         | 14     | Alternate             | Pending professional role: unavailable; patient role remains subject to independent policy.                                       | Apply alternate branch; no unintended effect.                      |
| M1-R089         | 14     | Negative / failure    | Invalid role, stale session, unauthorized role injection: deny.                                                                   | Reject or recover without unauthorized or false successful result. |
| M1-R090         | 14     | Data / state          | Switch to unapproved professional                                                                                                 | Denied                                                             |
| M1-R091         | 14     | Data / state          | Same user switches roles                                                                                                          | No second account                                                  |
| M1-R092         | 14     | Data / state          | Previous role cached data                                                                                                         | No leakage                                                         |
| M1-R093         | 14     | Concurrency           | Concurrent role change                                                                                                            | Correct trusted context.                                           |
| M1-R094         | 15     | Happy                 | Registration/profile context; valid input                                                                                         | Execute main flow; confirm actual authorized outcome.              |
| M1-R095         | 15     | Alternate             | Foreign nationality: configured passport/other identifier; unsupported policy: explicit response.                                 | Apply alternate branch; no unintended effect.                      |
| M1-R096         | 15     | Negative / failure    | Wrong country/type, malformed input or conflicting identity: reject or review.                                                    | Reject or recover without unauthorized or false successful result. |
| M1-R097         | 15     | Data / state          | Pakistan/foreign fixtures                                                                                                         | Accepted configured identifier types only                          |
| M1-R098         | 15     | Security / permission | CNIC plaintext in logs                                                                                                            | Prohibited                                                         |
| M1-R099         | 15     | Data / state          | Same facility MRN different issuers                                                                                               | Distinct identifiers.                                              |
| M1-R100         | 16     | Happy                 | Valid refresh context; valid input                                                                                                | Execute main flow; confirm actual authorized outcome.              |
| M1-R101         | 16     | Alternate             | Expired refresh: require login; role removed: deny affected scope.                                                                | Apply alternate branch; no unintended effect.                      |
| M1-R102         | 16     | Negative / failure    | Replay/tampered token or database failure: deny.                                                                                  | Reject or recover without unauthorized or false successful result. |
| M1-R103         | 16     | Concurrency           | Concurrent refresh                                                                                                                | No invalid token loop                                              |
| M1-R104         | 16     | Data / state          | Suspended user refresh                                                                                                            | Denied                                                             |
| M1-R105         | 16     | Security / permission | Replayed token                                                                                                                    | Approved replay protection.                                        |
| M1-R106         | 17     | Happy                 | Existing session; valid input                                                                                                     | Execute main flow; confirm actual authorized outcome.              |
| M1-R107         | 17     | Alternate             | All-device logout if approved; already logged out: safe result.                                                                   | Apply alternate branch; no unintended effect.                      |
| M1-R108         | 17     | Negative / failure    | Network failure: no false server revocation assertion.                                                                            | Reject or recover without unauthorized or false successful result. |
| M1-R109         | 17     | Security / permission | Old token used after logout                                                                                                       | Approved revocation enforced                                       |
| M1-R110         | 17     | Data / state          | Switch account on same device                                                                                                     | No prior data                                                      |
| M1-R111         | 17     | Data / state          | Offline logout                                                                                                                    | Local cleanup and safe server recovery policy.                     |
| M1-R112         | 18     | Happy                 | Approved recovery channel; valid input                                                                                            | Execute main flow; confirm actual authorized outcome.              |
| M1-R113         | 18     | Alternate             | Lost contact: approved recovery review; invalid evidence: no reset.                                                               | Apply alternate branch; no unintended effect.                      |
| M1-R114         | 18     | Negative / failure    | Enumeration, expired challenge, replay: deny.                                                                                     | Reject or recover without unauthorized or false successful result. |
| M1-R115         | 18     | Data / state          | Unknown account                                                                                                                   | Safe non-enumerating response                                      |
| M1-R116         | 18     | Data / state          | Reused reset code                                                                                                                 | Denied                                                             |
| M1-R117         | 18     | Concurrency           | Concurrent reset                                                                                                                  | One consistent credential state.                                   |
| M1-R118         | 19     | Happy                 | Provisioned admin and MFA; valid input                                                                                            | Execute main flow; confirm actual authorized outcome.              |
| M1-R119         | 19     | Alternate             | Expired MFA: approved retry; invalid factor: deny.                                                                                | Apply alternate branch; no unintended effect.                      |
| M1-R120         | 19     | Negative / failure    | Non-admin, skipped MFA, suspended account: deny.                                                                                  | Reject or recover without unauthorized or false successful result. |
| M1-R121         | 19     | Security / permission | Patient token to admin API                                                                                                        | Denied                                                             |
| M1-R122         | 19     | Data / state          | MFA replay                                                                                                                        | Denied                                                             |
| M1-R123         | 19     | Data / state          | MFA provider unavailable                                                                                                          | No bypass.                                                         |
| M1-R124         | 20     | Happy                 | Issued scoped client (M5/M8); valid input                                                                                         | Execute main flow; confirm actual authorized outcome.              |
| M1-R125         | 20     | Alternate             | Subset scope: allow if approved; revoked client: deny.                                                                            | Apply alternate branch; no unintended effect.                      |
| M1-R126         | 20     | Negative / failure    | Wrong secret, excessive scope or cross-tenant context: deny.                                                                      | Reject or recover without unauthorized or false successful result. |
| M1-R127         | 20     | Security / permission | Old token after revocation                                                                                                        | Approved revocation policy                                         |
| M1-R128         | 20     | Security / permission | Plaintext secret in logs                                                                                                          | Prohibited                                                         |
| M1-R129         | 20     | Concurrency           | Concurrent revoke/token issuance                                                                                                  | No unauthorized access.                                            |

## 5\. State and data checks

**Logical states and valid / invalid transitions:** New registration, verified identity, existing account, pending application, approved/rejected practitioner, active/suspended account, active/expired/revoked session; OTP pending → verified/expired/consumed; reject reused challenge, direct approval bypass and unauthorized role switch.

Physical enum values, transitions and API contracts must be verified against actual Prisma schema and code. Invalid transitions are rejected; undefined ones are blocked.

| **Field / group**                                 | **Validation and boundary coverage**                                                                                       |
| ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Name/contact: requiredness and normalization TBD  | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| phone: configured country format                  | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| email: valid normalized address if required       | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| OTP: configured length, expiry and attempt limits | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| password: approved policy                         | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| nationality/identifier type: country rules        | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| CNIC: keyed hash                                  | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| passport/MRN: issuer rules                        | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| role: approved and eligible                       | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| tokens: signature/expiry/revocation               | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| credential files: M6 safety.                      | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |

## 6\. Non-functional scenarios

| **NFR** | **Verification / target from V6**                                             |
| ------- | ----------------------------------------------------------------------------- |
| NFR-01  | Inspect endpoint configuration and reject plaintext requests                  |
| NFR-02  | Inspect data inventory against API and UI fields                              |
| NFR-03  | Inspect database, object storage, backup settings and key access              |
| NFR-04  | Run role/tenant/scope tests including service identities                      |
| NFR-05  | Normal and privileged app-role write/delete tests fail                        |
| NFR-10  | Inspect module boundaries and automated dependency checks                     |
| NFR-11  | Review screen fixtures for each supported form; no clipped text               |
| NFR-12  | Contract regression tests for existing version                                |
| NFR-19  | Scan repository/build; inspect secret store and rotation                      |
| NFR-23  | Security report and signed exception record; no clinical release on exception |
| NFR-28  | Inspect stored values and logs; secret key excluded from database and client  |
| NFR-30  | Unsupported, oversized and malicious fixture rejected or quarantined          |

Module-specific latency, query and capacity targets not given in the SRS must be approved. No performance claim is made.

## 7\. Traceability matrix

| **Requirement** | **Use case(s)**                                  | **Scenario range(s)**                                           |
| --------------- | ------------------------------------------------ | --------------------------------------------------------------- |
| FR-001          | UC-M1-01, UC-M1-02, UC-M1-03                     | M1-R001–007; M1-R008–014; M1-R015–021                           |
| FR-002          | UC-M1-04, UC-M1-16, UC-M1-17, UC-M1-18           | M1-R022–028; M1-R100–105; M1-R106–111; M1-R112–117              |
| FR-003          | UC-M1-05                                         | M1-R029–035                                                     |
| FR-063          | UC-M1-02, UC-M1-03, UC-M1-06                     | M1-R008–014; M1-R015–021; M1-R036–042                           |
| FR-064          | UC-M1-07                                         | M1-R043–048                                                     |
| FR-065          | UC-M1-02, UC-M1-09, UC-M1-16, UC-M1-17, UC-M1-18 | M1-R008–014; M1-R056–062; M1-R100–105; M1-R106–111; M1-R112–117 |
| FR-066          | UC-M1-06, UC-M1-07, UC-M1-08                     | M1-R036–042; M1-R043–048; M1-R049–055                           |
| FR-067          | UC-M1-10                                         | M1-R063–068                                                     |
| FR-068          | UC-M1-11                                         | M1-R069–074                                                     |
| FR-069          | UC-M1-09, UC-M1-11, UC-M1-12                     | M1-R056–062; M1-R069–074; M1-R075–080                           |
| FR-080          | UC-M1-13, UC-M1-16, UC-M1-17, UC-M1-18           | M1-R081–086; M1-R100–105; M1-R106–111; M1-R112–117              |
| FR-097          | UC-M1-16, UC-M1-17, UC-M1-19                     | M1-R100–105; M1-R106–111; M1-R118–123                           |
| FR-114          | UC-M1-14                                         | M1-R087–093                                                     |
| FR-115          | UC-M1-01, UC-M1-05, UC-M1-15                     | M1-R001–007; M1-R029–035; M1-R094–099                           |

Cross-module links: FR-089, FR-162, FR-172. Primary ownership remains with the SRS module. Review all proposed workflows for a dedicated FR if not explicitly established.

## 8\. Open questions / gaps / risks

| **Decision ID** | **Decision or unresolved risk**                                           | **Status** |
| --------------- | ------------------------------------------------------------------------- | ---------- |
| M1-G01          | OTP lifetime, attempts, resend throttling and abandoned challenge cleanup | Open       |
| M1-G02          | Exact registration fields and normalization                               | Open       |
| M1-G03          | Contact uniqueness and account recovery                                   | Open       |
| M1-G04          | Secure pre-approval status/evidence submission and resubmission           | Open       |
| M1-G05          | Patient claim of imported identity                                        | Open       |
| M1-G06          | Dual role rejection/suspension scope                                      | Open       |
| M1-G07          | Practitioner credentials and independent organization activation          | Open       |
| M1-G08          | Affiliation eligibility                                                   | Open       |
| M1-G09          | Admin MFA enrollment and recovery                                         | Open       |
| M1-G10          | Token rotation, session revocation and multi-device policy                | Open       |
| M1-G11          | Organization staff invitation and account reuse                           | Open       |
| M1-G12          | Nationality and foreign identifier validation                             | Open       |
| M1-G13          | Audit and notification events                                             | Open       |
| M1-G14          | Public directory access                                                   | Open       |
| M1-G15          | Account deletion and retention.                                           | Open       |

Critical risks are wrong clinical ownership, privacy exposure, invalid eligibility, duplicated or partially committed operations and loss of provenance. All relevant policy decisions require approval before related acceptance tests can pass.

## 9\. Self-review and acceptance

| **Review criterion**         | **Disposition**                                                        |
| ---------------------------- | ---------------------------------------------------------------------- |
| Direct requirements mapped   | 14/14 mapped; verify approved baseline.                                |
| Use cases and paths          | 20 cases; 129 grouped scenario rows plus shared families.              |
| Fields / roles / transitions | Design-level coverage; expand fixtures against final schemas and RBAC. |
| Cross-module dependencies    | Listed; test real integrations.                                        |
| Policy gaps                  | Open; no invented acceptance results.                                  |
| Execution                    | Not run; no repository, schema, deployment or test verification.       |

Acceptance: approved scope and decisions; all direct requirement scenarios and relevant shared families pass with recorded evidence; no release-blocking defects; dependent workflows verified on synthetic staging.

# M2 — Consent and Audit

FYP-I | 11 direct baseline requirements | 13 use cases | Team review / Not run

## 1\. Module summary

**Purpose and scope:** Patient-controlled read and submission authorization, central policy, revocation and immutable audit evidence.

**Actors:** Patient; practitioner; organization staff/client; audit reviewer; policy and audit services

**Dependencies:** M1; M3; M4–M8; M9

**Inputs / outputs:** Inputs are the authenticated actor, approved request fields and applicable existing records; outputs are the committed domain result, permitted view, or explicit denial/error. Specific data and outcomes are defined in the use cases and field checks.

**Out of scope:** Later-phase functionality and unapproved business-policy changes. This chapter does not establish clinical, retention or operational policies that the source has not approved.

### Baseline requirements

| **Requirement** | **Exact V6 draft requirement**                                                                                                                      | **Acceptance criterion**                                                                                |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| FR-031          | The system shall allow a patient to grant record-read consent to an identified person or organization for specified data types, purpose and expiry. | Scoped grant saved; other types or purposes denied.                                                     |
| FR-032          | The system shall allow a patient to withdraw an active consent grant.                                                                               | Next access using withdrawn grant denied; active operations follow FR-127.                              |
| FR-033          | The system shall allow a patient to view the authorized access history for their own PHR.                                                           | Actor, time, scope and outcome shown without other patients' data.                                      |
| FR-035          | The system shall allow a patient to authorize a specified organization to submit specified clinical data to the patient's PHR.                      | Authorized submission succeeds; unauthorized submission denied.                                         |
| FR-084          | The system shall allow authorized organization staff to view patient data-sharing authorizations applicable to their organization.                  | Staff cannot create patient consent on patient's behalf without approved delegation.                    |
| FR-090          | The system shall restrict organization staff access to records permitted by role, organization boundary and current patient authorization.          | Cross-tenant access denied unless explicitly authorized under policy.                                   |
| FR-104          | The system shall allow an authorized audit reviewer to search audit records within their granted scope.                                             | Search returns authorized metadata only; query logged.                                                  |
| FR-105          | The system shall record every protected patient-data access attempt and clinical data change in an append-only audit trail.                         | Allowed/denied and modification fixtures create attributable events; ordinary role cannot alter events. |
| FR-127          | The system shall prevent disclosure of results derived from a withdrawn consent grant after revocation commits.                                     | Race test denies in-flight output; caches and indexes invalidated under policy.                         |
| FR-153          | The system shall allow a patient to submit a correction or deletion request for personal data.                                                      | Request tracked with status; no promise to erase records subject to retention obligations.              |
| FR-160          | The system shall enforce the approved central authorization policy on each protected record access.                                                 | Negative role, tenant, purpose, expiry and scope tests deny access.                                     |

### Core business rules

**BR-M2-01** Read and submission separate.

**BR-M2-02** No appointment, membership or approval grants clinical access.

**BR-M2-03** Deny by default.

**BR-M2-04** Scope includes recipient, category, purpose, operation and expiry.

**BR-M2-05** Check current grant at disclosure.

**BR-M2-06** Log granted/denied reads and clinical changes.

**BR-M2-07** Audit review scoped and logged..

## 2\. Use case list

| **UC ID** | **Use case**                                  | **Primary actor** | **Priority** |
| --------- | --------------------------------------------- | ----------------- | ------------ |
| UC-M2-01  | Grant record-read consent                     | Patient           | High         |
| UC-M2-02  | List own consent grants                       | Patient           | High         |
| UC-M2-03  | Withdraw active grant                         | Patient           | High         |
| UC-M2-04  | Enforce expiry                                | Policy service    | High         |
| UC-M2-05  | Authorize organization submission             | Patient           | High         |
| UC-M2-06  | Central record authorization                  | Policy service    | High         |
| UC-M2-07  | Enforce organization isolation                | Policy service    | High         |
| UC-M2-08  | View organization authorizations              | Org staff         | High         |
| UC-M2-09  | Prevent in-flight disclosure after revocation | Policy service    | High         |
| UC-M2-10  | Write audit event                             | Audit service     | High         |
| UC-M2-11  | View own access history                       | Patient           | High         |
| UC-M2-12  | Search audit records                          | Audit reviewer    | High         |
| UC-M2-13  | Submit and track correction/deletion request  | Patient           | High         |

## 3\. Detailed use cases

### UC-M2-01 — Grant record-read consent

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Grant record-read consent when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Own canonical identity.

**Main flow:** 1. Select identified grantee. 2. select data categories, purpose and expiry. 3. validate. 4. persist active scoped read grant. 5. record audit.

**Alternate flows (branch on stated condition):** Existing overlapping grants: approved policy; cancel selection: no grant.

**Exception / error flows:** Unknown recipient, invalid expiry, unauthorized patient: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unknown recipient, invalid expiry, unauthorized patient: deny.

**Business rules:** M2 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-031 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M2-02 — List own consent grants

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** List own consent grants when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authenticated patient.

**Main flow:** 1. Retrieve own grants. 2. display recipient, scope, purpose, expiry and state. 3. allow permitted actions.

**Alternate flows (branch on stated condition):** No grants: empty; expired grant displayed as ineffective.

**Exception / error flows:** Cross-patient lookup or DB failure: deny/error.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Cross-patient lookup or DB failure: deny/error.

**Business rules:** M2 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-031, FR-032 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M2-03 — Withdraw active grant

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Withdraw active grant when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Own active consent.

**Main flow:** 1. Select grant. 2. check ownership. 3. commit withdrawal. 4. invalidate applicable access and cache. 5. audit.

**Alternate flows (branch on stated condition):** Already withdrawn: actual state; another valid grant: apply overlap policy.

**Exception / error flows:** Wrong owner, invalid state, failure: no false revocation.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Wrong owner, invalid state, failure: no false revocation.

**Business rules:** M2 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-032, FR-127 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M2-04 — Enforce expiry

**Primary actor:** Policy service. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Enforce expiry when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Time-bound consent.

**Main flow:** 1. Evaluate current time and expiry. 2. exclude ineffective grant. 3. deny otherwise unauthorized access.

**Alternate flows (branch on stated condition):** Another valid grant evaluated; historical grant remains visible as expired.

**Exception / error flows:** Clock/lookup failure: no authorization bypass.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Clock/lookup failure: no authorization bypass.

**Business rules:** M2 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-031, FR-160 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M2-05 — Authorize organization submission

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Authorize organization submission when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Own identity and eligible organization.

**Main flow:** 1. Select institution and permitted data scope. 2. validate operation/purpose/expiry. 3. persist submission grant. 4. audit.

**Alternate flows (branch on stated condition):** Read grant may exist separately; cancel=\>No grant.

**Exception / error flows:** Unknown organization, wrong patient, unsupported scope: reject.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unknown organization, wrong patient, unsupported scope: reject.

**Business rules:** M2 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-035 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M2-06 — Central record authorization

**Primary actor:** Policy service. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Central record authorization when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Protected operation.

**Main flow:** 1. Resolve trusted actor, tenant, patient and operation. 2. verify eligibility. 3. evaluate scope/purpose/expiry. 4. apply RLS. 5. audit decision.

**Alternate flows (branch on stated condition):** Owner access under approved policy; valid independent grant may apply.

**Exception / error flows:** Missing/invalid consent, stale membership, unavailable policy: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Missing/invalid consent, stale membership, unavailable policy: deny.

**Business rules:** M2 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-160, FR-090 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M2-07 — Enforce organization isolation

**Primary actor:** Policy service. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Enforce organization isolation when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Scoped actor.

**Main flow:** 1. Establish trusted tenant context. 2. apply role/membership and consent. 3. enforce row isolation. 4. return permitted records only.

**Alternate flows (branch on stated condition):** Explicitly authorized cross-tenant case only if approved.

**Exception / error flows:** Untrusted org ID or absent RLS context: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Untrusted org ID or absent RLS context: deny.

**Business rules:** M2 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-090 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M2-08 — View organization authorizations

**Primary actor:** Org staff. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** View organization authorizations when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Active authorized membership.

**Main flow:** 1. Resolve org context. 2. retrieve applicable grants. 3. display permitted metadata and current state.

**Alternate flows (branch on stated condition):** No grants; expired/withdrawn grants shown as ineffective.

**Exception / error flows:** Other tenant or role lacking privilege: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Other tenant or role lacking privilege: deny.

**Business rules:** M2 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-084 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M2-09 — Prevent in-flight disclosure after revocation

**Primary actor:** Policy service. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Prevent in-flight disclosure after revocation when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Operation started under active grant.

**Main flow:** 1. Track grant used. 2. recheck before disclosure. 3. invalidate cache/relevant operation. 4. stop output derived from revoked grant after commit.

**Alternate flows (branch on stated condition):** Already delivered bytes cannot be recalled; independent grant evaluated separately.

**Exception / error flows:** Cache invalidation failure or active streaming: no stale authorization bypass.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Cache invalidation failure or active streaming: no stale authorization bypass.

**Business rules:** M2 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-127 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M2-10 — Write audit event

**Primary actor:** Audit service. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Write audit event when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Protected access attempt or clinical change.

**Main flow:** 1. Resolve actor, patient, resource, operation, time and actual outcome. 2. append required event. 3. protect against alteration.

**Alternate flows (branch on stated condition):** Denied attempt recorded; retry does not duplicate clinical-change event.

**Exception / error flows:** Audit write fails: approved fail/rollback policy.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Audit write fails: approved fail/rollback policy.

**Business rules:** M2 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-105 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M2-11 — View own access history

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** View own access history when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authorized own PHR.

**Main flow:** 1. Retrieve own events. 2. filter and display actor, time, scope and outcome. 3. maintain privacy.

**Alternate flows (branch on stated condition):** No history; large history: bounded retrieval.

**Exception / error flows:** Other patient's ID or failure: deny/error.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Other patient's ID or failure: deny/error.

**Business rules:** M2 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-033 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M2-12 — Search audit records

**Primary actor:** Audit reviewer. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Search audit records when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Scoped audit privilege.

**Main flow:** 1. Validate filters. 2. retrieve scoped metadata. 3. mask sensitive fields. 4. record query audit.

**Alternate flows (branch on stated condition):** No matching result; out-of-scope events excluded.

**Exception / error flows:** Invalid date range, oversized query or unauthorized role: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Invalid date range, oversized query or unauthorized role: deny.

**Business rules:** M2 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-104, FR-105 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M2-13 — Submit and track correction/deletion request

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Submit and track correction/deletion request when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Own data context.

**Main flow:** 1. Identify affected data. 2. submit request. 3. record status. 4. route to approved reviewer. 5. show outcome without promising deletion.

**Alternate flows (branch on stated condition):** Retention prevents erasure: explain under approved policy; request withdrawn if allowed.

**Exception / error flows:** Wrong owner, duplicate request or failure: no false resolution.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Wrong owner, duplicate request or failure: no false resolution.

**Business rules:** M2 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-153 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

## 4\. Scenario matrix

IDs Rxxx are consolidation-specific. Grouped conditions should be executed as separate fixtures; shared test families U01–U14 apply independently. Any expected result dependent on an undefined policy is Blocked until approved.

| **Scenario ID** | **UC** | **Category**          | **Input / condition**                                                                    | **Expected result**                                                |
| --------------- | ------ | --------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| M2-R001         | 01     | Happy                 | Own canonical identity; valid input                                                      | Execute main flow; confirm actual authorized outcome.              |
| M2-R002         | 01     | Alternate             | Existing overlapping grants: approved policy; cancel selection: no grant.                | Apply alternate branch; no unintended effect.                      |
| M2-R003         | 01     | Negative / failure    | Unknown recipient, invalid expiry, unauthorized patient: deny.                           | Reject or recover without unauthorized or false successful result. |
| M2-R004         | 01     | Data / state          | Grant only vitals                                                                        | Other categories denied                                            |
| M2-R005         | 01     | Data / state          | Expiry in past                                                                           | Reject                                                             |
| M2-R006         | 01     | Data / state          | Duplicate grant                                                                          | Approved overlap policy                                            |
| M2-R007         | 01     | Security / permission | Forged patient ID                                                                        | Denied.                                                            |
| M2-R008         | 02     | Happy                 | Authenticated patient; valid input                                                       | Execute main flow; confirm actual authorized outcome.              |
| M2-R009         | 02     | Alternate             | No grants: empty; expired grant displayed as ineffective.                                | Apply alternate branch; no unintended effect.                      |
| M2-R010         | 02     | Negative / failure    | Cross-patient lookup or DB failure: deny/error.                                          | Reject or recover without unauthorized or false successful result. |
| M2-R011         | 02     | Boundary / negative   | Expired vs active                                                                        | Correct states                                                     |
| M2-R012         | 02     | Security / permission | Another patient ID                                                                       | Denied                                                             |
| M2-R013         | 02     | Failure / recovery    | Retrieval fails                                                                          | Not false empty.                                                   |
| M2-R014         | 03     | Happy                 | Own active consent; valid input                                                          | Execute main flow; confirm actual authorized outcome.              |
| M2-R015         | 03     | Alternate             | Already withdrawn: actual state; another valid grant: apply overlap policy.              | Apply alternate branch; no unintended effect.                      |
| M2-R016         | 03     | Negative / failure    | Wrong owner, invalid state, failure: no false revocation.                                | Reject or recover without unauthorized or false successful result. |
| M2-R017         | 03     | Data / state          | Next read after withdrawal                                                               | Denied if relying on grant                                         |
| M2-R018         | 03     | Concurrency           | Two withdrawal requests                                                                  | One effect                                                         |
| M2-R019         | 03     | Data / state          | Independent grant                                                                        | Approved overlap rules.                                            |
| M2-R020         | 04     | Happy                 | Time-bound consent; valid input                                                          | Execute main flow; confirm actual authorized outcome.              |
| M2-R021         | 04     | Alternate             | Another valid grant evaluated; historical grant remains visible as expired.              | Apply alternate branch; no unintended effect.                      |
| M2-R022         | 04     | Negative / failure    | Clock/lookup failure: no authorization bypass.                                           | Reject or recover without unauthorized or false successful result. |
| M2-R023         | 04     | Boundary / negative   | Before/at/after expiry                                                                   | Approved boundary                                                  |
| M2-R024         | 04     | Data / state          | Time-zone equivalent instants                                                            | Same decision                                                      |
| M2-R025         | 04     | Data / state          | Stale cached grant                                                                       | Denied after expiry.                                               |
| M2-R026         | 05     | Happy                 | Own identity and eligible organization; valid input                                      | Execute main flow; confirm actual authorized outcome.              |
| M2-R027         | 05     | Alternate             | Read grant may exist separately; cancel=\>No grant.                                      | Apply alternate branch; no unintended effect.                      |
| M2-R028         | 05     | Negative / failure    | Unknown organization, wrong patient, unsupported scope: reject.                          | Reject or recover without unauthorized or false successful result. |
| M2-R029         | 05     | Data / state          | Write grant only                                                                         | No read privilege                                                  |
| M2-R030         | 05     | Data / state          | Read-only grant used for write                                                           | Denied                                                             |
| M2-R031         | 05     | Data / state          | Other organization                                                                       | Denied.                                                            |
| M2-R032         | 06     | Happy                 | Protected operation; valid input                                                         | Execute main flow; confirm actual authorized outcome.              |
| M2-R033         | 06     | Alternate             | Owner access under approved policy; valid independent grant may apply.                   | Apply alternate branch; no unintended effect.                      |
| M2-R034         | 06     | Negative / failure    | Missing/invalid consent, stale membership, unavailable policy: deny.                     | Reject or recover without unauthorized or false successful result. |
| M2-R035         | 06     | Data / state          | Every protected read/write                                                               | Policy evaluated                                                   |
| M2-R036         | 06     | Security / permission | Forged patient/role                                                                      | Denied                                                             |
| M2-R037         | 06     | Data / state          | Cross-tenant connection reuse                                                            | No leakage                                                         |
| M2-R038         | 06     | Failure / recovery    | Consent-service outage                                                                   | Fail closed.                                                       |
| M2-R039         | 07     | Happy                 | Scoped actor; valid input                                                                | Execute main flow; confirm actual authorized outcome.              |
| M2-R040         | 07     | Alternate             | Explicitly authorized cross-tenant case only if approved.                                | Apply alternate branch; no unintended effect.                      |
| M2-R041         | 07     | Negative / failure    | Untrusted org ID or absent RLS context: deny.                                            | Reject or recover without unauthorized or false successful result. |
| M2-R042         | 07     | Concurrency           | Parallel A/B requests                                                                    | No context leakage                                                 |
| M2-R043         | 07     | Data / state          | Same MRN different issuers                                                               | No unrelated disclosure                                            |
| M2-R044         | 07     | Data / state          | Membership revoked                                                                       | Denied.                                                            |
| M2-R045         | 08     | Happy                 | Active authorized membership; valid input                                                | Execute main flow; confirm actual authorized outcome.              |
| M2-R046         | 08     | Alternate             | No grants; expired/withdrawn grants shown as ineffective.                                | Apply alternate branch; no unintended effect.                      |
| M2-R047         | 08     | Negative / failure    | Other tenant or role lacking privilege: deny.                                            | Reject or recover without unauthorized or false successful result. |
| M2-R048         | 08     | Data / state          | Read vs submit grants                                                                    | Distinguished                                                      |
| M2-R049         | 08     | Security / permission | Org self-creates patient consent                                                         | Denied                                                             |
| M2-R050         | 08     | Failure / recovery    | Query failure                                                                            | No false active grants.                                            |
| M2-R051         | 09     | Happy                 | Operation started under active grant; valid input                                        | Execute main flow; confirm actual authorized outcome.              |
| M2-R052         | 09     | Alternate             | Already delivered bytes cannot be recalled; independent grant evaluated separately.      | Apply alternate branch; no unintended effect.                      |
| M2-R053         | 09     | Negative / failure    | Cache invalidation failure or active streaming: no stale authorization bypass.           | Reject or recover without unauthorized or false successful result. |
| M2-R054         | 09     | Data / state          | Revocation during report stream                                                          | No further affected disclosure                                     |
| M2-R055         | 09     | Data / state          | Export generated before withdrawal                                                       | Recheck before delivery                                            |
| M2-R056         | 09     | Data / state          | Old link/cache                                                                           | No bypass.                                                         |
| M2-R057         | 10     | Happy                 | Protected access attempt or clinical change; valid input                                 | Execute main flow; confirm actual authorized outcome.              |
| M2-R058         | 10     | Alternate             | Denied attempt recorded; retry does not duplicate clinical-change event.                 | Apply alternate branch; no unintended effect.                      |
| M2-R059         | 10     | Negative / failure    | Audit write fails: approved fail/rollback policy.                                        | Reject or recover without unauthorized or false successful result. |
| M2-R060         | 10     | Data / state          | Allowed and denied access                                                                | Attributable events                                                |
| M2-R061         | 10     | Failure / recovery    | Rollback                                                                                 | No false success event                                             |
| M2-R062         | 10     | Data / state          | Injection in metadata                                                                    | Safe logging                                                       |
| M2-R063         | 10     | Data / state          | Update/delete attempt                                                                    | Denied.                                                            |
| M2-R064         | 11     | Happy                 | Authorized own PHR; valid input                                                          | Execute main flow; confirm actual authorized outcome.              |
| M2-R065         | 11     | Alternate             | No history; large history: bounded retrieval.                                            | Apply alternate branch; no unintended effect.                      |
| M2-R066         | 11     | Negative / failure    | Other patient's ID or failure: deny/error.                                               | Reject or recover without unauthorized or false successful result. |
| M2-R067         | 11     | Data / state          | Mixed allowed/denied events                                                              | Correct results                                                    |
| M2-R068         | 11     | Data / state          | Sensitive internal details                                                               | Not exposed                                                        |
| M2-R069         | 11     | Data / state          | No events vs failed lookup                                                               | Distinct.                                                          |
| M2-R070         | 12     | Happy                 | Scoped audit privilege; valid input                                                      | Execute main flow; confirm actual authorized outcome.              |
| M2-R071         | 12     | Alternate             | No matching result; out-of-scope events excluded.                                        | Apply alternate branch; no unintended effect.                      |
| M2-R072         | 12     | Negative / failure    | Invalid date range, oversized query or unauthorized role: deny.                          | Reject or recover without unauthorized or false successful result. |
| M2-R073         | 12     | Security / permission | Other tenant                                                                             | No leakage                                                         |
| M2-R074         | 12     | Data / state          | Query itself                                                                             | Audited                                                            |
| M2-R075         | 12     | Data / state          | Attempt change/delete                                                                    | Denied                                                             |
| M2-R076         | 12     | Data / state          | Password/CNIC in event                                                                   | Protected.                                                         |
| M2-R077         | 13     | Happy                 | Own data context; valid input                                                            | Execute main flow; confirm actual authorized outcome.              |
| M2-R078         | 13     | Alternate             | Retention prevents erasure: explain under approved policy; request withdrawn if allowed. | Apply alternate branch; no unintended effect.                      |
| M2-R079         | 13     | Negative / failure    | Wrong owner, duplicate request or failure: no false resolution.                          | Reject or recover without unauthorized or false successful result. |
| M2-R080         | 13     | Data / state          | Provider original retention                                                              | No automatic erasure                                               |
| M2-R081         | 13     | Data / state          | Request submitted twice                                                                  | Consistent tracking                                                |
| M2-R082         | 13     | Security / permission | Unauthorized status update                                                               | Denied.                                                            |

## 5\. State and data checks

**Logical states and valid / invalid transitions:** Grant active → withdrawn or expired; no automatic renewal; request submitted → approved/rejected/fulfilled under policy; audit append-only; invalid: withdrawn grant reused or ordinary audit modification.

Physical enum values, transitions and API contracts must be verified against actual Prisma schema and code. Invalid transitions are rejected; undefined ones are blocked.

| **Field / group**                                              | **Validation and boundary coverage**                                                                                       |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Patient and grantee IDs: valid trusted references              | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| grantee type: approved person/org                              | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| data type/purpose/operation: approved catalogue                | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| expiry: valid UTC timestamp                                    | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| consent status: controlled                                     | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| audit actor/patient/action/resource/outcome/time: attributable | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| correction request reason/status: approved policy.             | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |

## 6\. Non-functional scenarios

| **NFR** | **Verification / target from V6**                                             |
| ------- | ----------------------------------------------------------------------------- |
| NFR-01  | Inspect endpoint configuration and reject plaintext requests                  |
| NFR-02  | Inspect data inventory against API and UI fields                              |
| NFR-03  | Inspect database, object storage, backup settings and key access              |
| NFR-04  | Run role/tenant/scope tests including service identities                      |
| NFR-05  | Normal and privileged app-role write/delete tests fail                        |
| NFR-09  | Simulate external outage; PHR reads and manual entry still work               |
| NFR-10  | Inspect module boundaries and automated dependency checks                     |
| NFR-12  | Contract regression tests for existing version                                |
| NFR-17  | Perform restore drill; verify record integrity; target pending                |
| NFR-18  | Inspect backup schedule and simulate restore; target pending                  |
| NFR-19  | Scan repository/build; inspect secret store and rotation                      |
| NFR-22  | Demonstrate new tenant with isolated data                                     |
| NFR-23  | Security report and signed exception record; no clinical release on exception |

Module-specific latency, query and capacity targets not given in the SRS must be approved. No performance claim is made.

## 7\. Traceability matrix

| **Requirement** | **Use case(s)**              | **Scenario range(s)**                 |
| --------------- | ---------------------------- | ------------------------------------- |
| FR-031          | UC-M2-01, UC-M2-02, UC-M2-04 | M2-R001–007; M2-R008–013; M2-R020–025 |
| FR-032          | UC-M2-02, UC-M2-03           | M2-R008–013; M2-R014–019              |
| FR-033          | UC-M2-11                     | M2-R064–069                           |
| FR-035          | UC-M2-05                     | M2-R026–031                           |
| FR-084          | UC-M2-08                     | M2-R045–050                           |
| FR-090          | UC-M2-06, UC-M2-07           | M2-R032–038; M2-R039–044              |
| FR-104          | UC-M2-12                     | M2-R070–076                           |
| FR-105          | UC-M2-10, UC-M2-12           | M2-R057–063; M2-R070–076              |
| FR-127          | UC-M2-03, UC-M2-09           | M2-R014–019; M2-R051–056              |
| FR-153          | UC-M2-13                     | M2-R077–082                           |
| FR-160          | UC-M2-04, UC-M2-06           | M2-R020–025; M2-R032–038              |

Cross-module links: . Primary ownership remains with the SRS module. Review all proposed workflows for a dedicated FR if not explicitly established.

## 8\. Open questions / gaps / risks

| **Decision ID** | **Decision or unresolved risk**                                   | **Status** |
| --------------- | ----------------------------------------------------------------- | ---------- |
| M2-G01          | Consent categories and purposes                                   | Open       |
| M2-G02          | Overlapping grants and renewal                                    | Open       |
| M2-G03          | Separate read/write expiry and revocation boundary                | Open       |
| M2-G04          | Recipient discovery and requests                                  | Open       |
| M2-G05          | Delegation/emergency access not established                       | Open       |
| M2-G06          | In-flight streaming, caches and exports                           | Open       |
| M2-G07          | Consent after MPI merge/undo/move                                 | Open       |
| M2-G08          | Audit mandatory failure policy, metadata, retention and redaction | Open       |
| M2-G09          | Correction/deletion request reviewer, lifecycle and retention     | Open       |
| M2-G10          | Notifications.                                                    | Open       |

Critical risks are wrong clinical ownership, privacy exposure, invalid eligibility, duplicated or partially committed operations and loss of provenance. All relevant policy decisions require approval before related acceptance tests can pass.

## 9\. Self-review and acceptance

| **Review criterion**         | **Disposition**                                                        |
| ---------------------------- | ---------------------------------------------------------------------- |
| Direct requirements mapped   | 11/11 mapped; verify approved baseline.                                |
| Use cases and paths          | 13 cases; 82 grouped scenario rows plus shared families.               |
| Fields / roles / transitions | Design-level coverage; expand fixtures against final schemas and RBAC. |
| Cross-module dependencies    | Listed; test real integrations.                                        |
| Policy gaps                  | Open; no invented acceptance results.                                  |
| Execution                    | Not run; no repository, schema, deployment or test verification.       |

Acceptance: approved scope and decisions; all direct requirement scenarios and relevant shared families pass with recorded evidence; no release-blocking defects; dependent workflows verified on synthetic staging.

# M3 — Master Patient Index (MPI)

FYP-I | 7 direct baseline requirements | 10 use cases | Team review / Not run

## 1\. Module summary

**Purpose and scope:** Canonical PHR identity, issuer-scoped identifiers, duplicate review, safe merge, reversal and record correction.

**Actors:** Patient; clinical staff; API client; identity reviewer; MPI service

**Dependencies:** M1 registration; M2 authorization; M4–M8 data; M9 review

**Inputs / outputs:** Inputs are the authenticated actor, approved request fields and applicable existing records; outputs are the committed domain result, permitted view, or explicit denial/error. Specific data and outcomes are defined in the use cases and field checks.

**Out of scope:** Later-phase functionality and unapproved business-policy changes. This chapter does not establish clinical, retention or operational policies that the source has not approved.

### Baseline requirements

| **Requirement** | **Exact V6 draft requirement**                                                                                                           | **Acceptance criterion**                                                                                   |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| FR-037          | The system shall create a duplicate-review task when imported identity evidence is ambiguous under the approved matching policy.         | Conflicting identifier fixture produces review task, not automatic merge.                                  |
| FR-061          | The system shall assign a unique internal PHR identifier to each canonical patient identity.                                             | Unique ID independent of national identifier; linked sources share canonical ID.                           |
| FR-062          | The system shall allow an authorized identity reviewer to reassign a wrongly linked clinical record to the verified correct patient.     | Record moves with dependent relations and provenance; denied operation leaves data unchanged.              |
| FR-110          | The system shall associate national identity, passport, phone and facility record identifiers with their issuer and verification status. | Same local record number at distinct facilities remains distinct; statuses shown.                          |
| FR-111          | The system shall allow an authorized identity reviewer to approve a proposed merge after reviewing conflicting identity evidence.        | Approved fixture merges to canonical identity; dual-active account conflict blocked under approved policy. |
| FR-112          | The system shall allow an authorized identity reviewer to reverse an approved merge using its recorded merge history.                    | Merge reversal restores mapped records or returns explicit conflict without partial changes.               |
| FR-173          | The system shall allow an authorized identity reviewer to inspect the recorded history of a patient merge.                               | Merge participants, decision, reviewer and reversal state visible to authorized reviewer.                  |

### Core business rules

**BR-M3-01** Internal UUID independent of CNIC.

**BR-M3-02** Protect national identifier with keyed hash.

**BR-M3-03** Issuer and verification status matter.

**BR-M3-04** Uncertain matching creates review, not auto-merge.

**BR-M3-05** No automatic account claim by identifier.

**BR-M3-06** Dual-active accounts blocked under approved policy.

**BR-M3-07** Atomic reassignments.

**BR-M3-08** Preserve provenance, consent and history..

## 2\. Use case list

| **UC ID** | **Use case**                        | **Primary actor** | **Priority** |
| --------- | ----------------------------------- | ----------------- | ------------ |
| UC-M3-01  | Assign canonical PHR identity       | MPI service       | High         |
| UC-M3-02  | Associate identifiers               | MPI service       | High         |
| UC-M3-03  | Resolve incoming identity           | MPI service       | High         |
| UC-M3-04  | Create duplicate-review task        | MPI service       | High         |
| UC-M3-05  | Review duplicate candidates         | Identity reviewer | High         |
| UC-M3-06  | Approve and execute merge           | Identity reviewer | High         |
| UC-M3-07  | Reverse merge                       | Identity reviewer | High         |
| UC-M3-08  | Move wrongly linked clinical record | Identity reviewer | High         |
| UC-M3-09  | Inspect merge history               | Identity reviewer | High         |
| UC-M3-10  | Synchronize identity correction     | MPI service       | High         |

## 3\. Detailed use cases

### UC-M3-01 — Assign canonical PHR identity

**Primary actor:** MPI service. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Assign canonical PHR identity when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Validated patient creation.

**Main flow:** 1. Resolve existing identity. 2. check matching evidence. 3. allocate unique internal ID if approved new identity. 4. associate verified context. 5. persist.

**Alternate flows (branch on stated condition):** Existing canonical patient: reuse under approved ownership policy.

**Exception / error flows:** Ambiguous identity, duplicate persistence, unsupported creation: no unsafe attribution.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Ambiguous identity, duplicate persistence, unsupported creation: no unsafe attribution.

**Business rules:** M3 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-061 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M3-02 — Associate identifiers

**Primary actor:** MPI service. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Associate identifiers when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Existing canonical identity.

**Main flow:** 1. Validate identifier type and issuer. 2. normalize. 3. hash national number. 4. associate verification status. 5. enforce uniqueness policy.

**Alternate flows (branch on stated condition):** Phone/passport/MRN with different issuer; conflicting evidence routed to review.

**Exception / error flows:** Invalid type, forged status, conflicting verified identity: deny/review.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Invalid type, forged status, conflicting verified identity: deny/review.

**Business rules:** M3 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-110 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M3-03 — Resolve incoming identity

**Primary actor:** MPI service. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Resolve incoming identity when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authorized import/registration context.

**Main flow:** 1. Extract evidence. 2. normalize and namespace. 3. identify candidates. 4. apply approved matching policy. 5. resolve or flag uncertain result.

**Alternate flows (branch on stated condition):** Exact verified source identifier; no match: approved creation policy.

**Exception / error flows:** Conflicting CNIC/DOB, multiple candidates, unavailable matcher: no automatic unsafe link.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Conflicting CNIC/DOB, multiple candidates, unavailable matcher: no automatic unsafe link.

**Business rules:** M3 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-037, FR-061, FR-110 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M3-04 — Create duplicate-review task

**Primary actor:** MPI service. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Create duplicate-review task when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Ambiguous evidence.

**Main flow:** 1. Identify candidate pair. 2. record evidence and conflict. 3. deduplicate pending task under policy. 4. route to reviewer.

**Alternate flows (branch on stated condition):** Existing resolved pair: approved reopen policy; already merged candidate: re-evaluate.

**Exception / error flows:** Invalid pair/self-pair or persistence failure: no false review outcome.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Invalid pair/self-pair or persistence failure: no false review outcome.

**Business rules:** M3 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-037 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M3-05 — Review duplicate candidates

**Primary actor:** Identity reviewer. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Review duplicate candidates when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Pending task and review permission.

**Main flow:** 1. Inspect permitted evidence. 2. compare identities. 3. revalidate task and patient states. 4. record decision or defer.

**Alternate flows (branch on stated condition):** Different patients: preserve separate identities; insufficient evidence: remain unresolved.

**Exception / error flows:** Unauthorized reviewer, stale task or evidence change: deny/re-review.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unauthorized reviewer, stale task or evidence change: deny/re-review.

**Business rules:** M3 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-037, FR-111 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M3-06 — Approve and execute merge

**Primary actor:** Identity reviewer. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Approve and execute merge when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Confirmed duplicate and eligible source/target.

**Main flow:** 1. Validate source/target. 2. block self/cycle/dual-active conflict. 3. record reversible mapping. 4. atomically reassign applicable records and identifiers. 5. preserve provenance. 6. update canonical references and audit.

**Alternate flows (branch on stated condition):** One unregistered identity: approved account-transfer policy; conflicts: explicit review.

**Exception / error flows:** Unauthorized, stale, conflicting identifiers or failed transaction: rollback.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unauthorized, stale, conflicting identifiers or failed transaction: rollback.

**Business rules:** M3 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-111, FR-061 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M3-07 — Reverse merge

**Primary actor:** Identity reviewer. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Reverse merge when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Recorded eligible merge.

**Main flow:** 1. Retrieve exact mapping. 2. validate later changes and account conflicts. 3. restore mapped relationships atomically. 4. preserve original and reversal history.

**Alternate flows (branch on stated condition):** Later changes prevent exact safe restore: explicit conflict.

**Exception / error flows:** Missing map, already reversed, unauthorized or dependency failure: no partial restore.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Missing map, already reversed, unauthorized or dependency failure: no partial restore.

**Business rules:** M3 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-112 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M3-08 — Move wrongly linked clinical record

**Primary actor:** Identity reviewer. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Move wrongly linked clinical record when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Verified destination and correction permission.

**Main flow:** 1. Select record and source. 2. verify destination. 3. inspect encounter dependencies. 4. move approved record and dependent references. 5. preserve provenance. 6. audit.

**Alternate flows (branch on stated condition):** Encounter cascade under approved rules; uncertain destination: no move.

**Exception / error flows:** Wrong ID/type, same destination, permission failure, failed write: deny/rollback.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Wrong ID/type, same destination, permission failure, failed write: deny/rollback.

**Business rules:** M3 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-062 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M3-09 — Inspect merge history

**Primary actor:** Identity reviewer. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Inspect merge history when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Scoped history access.

**Main flow:** 1. Retrieve merge participants, decision, reviewer and reversal state. 2. display permitted evidence.

**Alternate flows (branch on stated condition):** No history; reversed merge: show both events.

**Exception / error flows:** Unauthorized access or failed retrieval: deny/error.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unauthorized access or failed retrieval: deny/error.

**Business rules:** M3 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-173 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M3-10 — Synchronize identity correction

**Primary actor:** MPI service. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Synchronize identity correction when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authorized identity change.

**Main flow:** 1. Resolve affected tables, FHIR, documents, appointments and consent references. 2. apply consistent ownership changes. 3. audit. 4. verify no orphan references.

**Alternate flows (branch on stated condition):** Alias resolution and approved historical association; conflict: halt.

**Exception / error flows:** Dependent update failure or unsafe consent expansion: rollback/recover.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Dependent update failure or unsafe consent expansion: rollback/recover.

**Business rules:** M3 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-062, FR-111, FR-112 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

## 4\. Scenario matrix

IDs Rxxx are consolidation-specific. Grouped conditions should be executed as separate fixtures; shared test families U01–U14 apply independently. Any expected result dependent on an undefined policy is Blocked until approved.

| **Scenario ID** | **UC** | **Category**          | **Input / condition**                                                                       | **Expected result**                                                |
| --------------- | ------ | --------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| M3-R001         | 01     | Happy                 | Validated patient creation; valid input                                                     | Execute main flow; confirm actual authorized outcome.              |
| M3-R002         | 01     | Alternate             | Existing canonical patient: reuse under approved ownership policy.                          | Apply alternate branch; no unintended effect.                      |
| M3-R003         | 01     | Negative / failure    | Ambiguous identity, duplicate persistence, unsupported creation: no unsafe attribution.     | Reject or recover without unauthorized or false successful result. |
| M3-R004         | 01     | Data / state          | Distinct patients same name                                                                 | Distinct UUIDs                                                     |
| M3-R005         | 01     | Data / state          | Imported patient later registers                                                            | Secure claim policy                                                |
| M3-R006         | 01     | Concurrency           | Concurrent creation                                                                         | No unintended duplicate identity.                                  |
| M3-R007         | 02     | Happy                 | Existing canonical identity; valid input                                                    | Execute main flow; confirm actual authorized outcome.              |
| M3-R008         | 02     | Alternate             | Phone/passport/MRN with different issuer; conflicting evidence routed to review.            | Apply alternate branch; no unintended effect.                      |
| M3-R009         | 02     | Negative / failure    | Invalid type, forged status, conflicting verified identity: deny/review.                    | Reject or recover without unauthorized or false successful result. |
| M3-R010         | 02     | Concurrency           | Same MRN at two facilities                                                                  | Distinct                                                           |
| M3-R011         | 02     | Security / permission | Plaintext CNIC                                                                              | Prohibited                                                         |
| M3-R012         | 02     | Data / state          | Identifier collision                                                                        | No unsafe reassignment.                                            |
| M3-R013         | 03     | Happy                 | Authorized import/registration context; valid input                                         | Execute main flow; confirm actual authorized outcome.              |
| M3-R014         | 03     | Alternate             | Exact verified source identifier; no match: approved creation policy.                       | Apply alternate branch; no unintended effect.                      |
| M3-R015         | 03     | Negative / failure    | Conflicting CNIC/DOB, multiple candidates, unavailable matcher: no automatic unsafe link.   | Reject or recover without unauthorized or false successful result. |
| M3-R016         | 03     | Data / state          | Exact facility match                                                                        | Correct canonical ID                                               |
| M3-R017         | 03     | Data / state          | Similar name/DOB only                                                                       | No unjustified merge                                               |
| M3-R018         | 03     | Data / state          | Historical merged identifier                                                                | Canonical resolution under policy                                  |
| M3-R019         | 03     | Failure / recovery    | Matcher failure                                                                             | No unsafe fallback.                                                |
| M3-R020         | 04     | Happy                 | Ambiguous evidence; valid input                                                             | Execute main flow; confirm actual authorized outcome.              |
| M3-R021         | 04     | Alternate             | Existing resolved pair: approved reopen policy; already merged candidate: re-evaluate.      | Apply alternate branch; no unintended effect.                      |
| M3-R022         | 04     | Negative / failure    | Invalid pair/self-pair or persistence failure: no false review outcome.                     | Reject or recover without unauthorized or false successful result. |
| M3-R023         | 04     | Data / state          | Repeated import                                                                             | No duplicate unintended task                                       |
| M3-R024         | 04     | Data / state          | Changed evidence                                                                            | Current review policy                                              |
| M3-R025         | 04     | Concurrency           | Concurrent detection                                                                        | Consistent queue.                                                  |
| M3-R026         | 05     | Happy                 | Pending task and review permission; valid input                                             | Execute main flow; confirm actual authorized outcome.              |
| M3-R027         | 05     | Alternate             | Different patients: preserve separate identities; insufficient evidence: remain unresolved. | Apply alternate branch; no unintended effect.                      |
| M3-R028         | 05     | Negative / failure    | Unauthorized reviewer, stale task or evidence change: deny/re-review.                       | Reject or recover without unauthorized or false successful result. |
| M3-R029         | 05     | Data / state          | Same pair confirmed different                                                               | No automatic merge                                                 |
| M3-R030         | 05     | Concurrency           | Concurrent task resolution                                                                  | One valid outcome                                                  |
| M3-R031         | 05     | Security / permission | Private identifier exposure                                                                 | Masked/authorized only.                                            |
| M3-R032         | 06     | Happy                 | Confirmed duplicate and eligible source/target; valid input                                 | Execute main flow; confirm actual authorized outcome.              |
| M3-R033         | 06     | Alternate             | One unregistered identity: approved account-transfer policy; conflicts: explicit review.    | Apply alternate branch; no unintended effect.                      |
| M3-R034         | 06     | Negative / failure    | Unauthorized, stale, conflicting identifiers or failed transaction: rollback.               | Reject or recover without unauthorized or false successful result. |
| M3-R035         | 06     | Data / state          | Dual active accounts                                                                        | Block                                                              |
| M3-R036         | 06     | Data / state          | Self/cycle                                                                                  | Reject                                                             |
| M3-R037         | 06     | Concurrency           | Parallel merge same source                                                                  | One valid outcome                                                  |
| M3-R038         | 06     | Failure / recovery    | Dependency update fails                                                                     | No partial merge                                                   |
| M3-R039         | 06     | Data / state          | Consent scope                                                                               | No silent expansion.                                               |
| M3-R040         | 07     | Happy                 | Recorded eligible merge; valid input                                                        | Execute main flow; confirm actual authorized outcome.              |
| M3-R041         | 07     | Alternate             | Later changes prevent exact safe restore: explicit conflict.                                | Apply alternate branch; no unintended effect.                      |
| M3-R042         | 07     | Negative / failure    | Missing map, already reversed, unauthorized or dependency failure: no partial restore.      | Reject or recover without unauthorized or false successful result. |
| M3-R043         | 07     | Data / state          | Undo restores mapped clinical records                                                       | Correct ownership                                                  |
| M3-R044         | 07     | Data / state          | New post-merge records                                                                      | Approved policy or conflict                                        |
| M3-R045         | 07     | Concurrency           | Concurrent undo                                                                             | One reversal                                                       |
| M3-R046         | 07     | Data / state          | FHIR mismatch                                                                               | Rollback/recovery.                                                 |
| M3-R047         | 08     | Happy                 | Verified destination and correction permission; valid input                                 | Execute main flow; confirm actual authorized outcome.              |
| M3-R048         | 08     | Alternate             | Encounter cascade under approved rules; uncertain destination: no move.                     | Apply alternate branch; no unintended effect.                      |
| M3-R049         | 08     | Negative / failure    | Wrong ID/type, same destination, permission failure, failed write: deny/rollback.           | Reject or recover without unauthorized or false successful result. |
| M3-R050         | 08     | Security / permission | Wrong patient document                                                                      | Corrected ownership                                                |
| M3-R051         | 08     | Data / state          | Previous patient opens moved record                                                         | Denied                                                             |
| M3-R052         | 08     | Data / state          | Dependent encounter mismatch                                                                | Reject or approved cascade                                         |
| M3-R053         | 08     | Concurrency           | Concurrent move and merge                                                                   | Consistent ownership.                                              |
| M3-R054         | 09     | Happy                 | Scoped history access; valid input                                                          | Execute main flow; confirm actual authorized outcome.              |
| M3-R055         | 09     | Alternate             | No history; reversed merge: show both events.                                               | Apply alternate branch; no unintended effect.                      |
| M3-R056         | 09     | Negative / failure    | Unauthorized access or failed retrieval: deny/error.                                        | Reject or recover without unauthorized or false successful result. |
| M3-R057         | 09     | Data / state          | Merge and undo                                                                              | Both attributable                                                  |
| M3-R058         | 09     | Security / permission | Direct history edit                                                                         | Denied                                                             |
| M3-R059         | 09     | Security / permission | Wrong reviewer scope                                                                        | Denied.                                                            |
| M3-R060         | 10     | Happy                 | Authorized identity change; valid input                                                     | Execute main flow; confirm actual authorized outcome.              |
| M3-R061         | 10     | Alternate             | Alias resolution and approved historical association; conflict: halt.                       | Apply alternate branch; no unintended effect.                      |
| M3-R062         | 10     | Negative / failure    | Dependent update failure or unsafe consent expansion: rollback/recover.                     | Reject or recover without unauthorized or false successful result. |
| M3-R063         | 10     | Data / state          | Clinical/FHIR/documents                                                                     | Consistent destination                                             |
| M3-R064         | 10     | Data / state          | Old access                                                                                  | Denied                                                             |
| M3-R065         | 10     | Data / state          | Source provenance                                                                           | Preserved                                                          |
| M3-R066         | 10     | Data / state          | Backup restore                                                                              | Correct mapping and history.                                       |

## 5\. State and data checks

**Logical states and valid / invalid transitions:** Canonical active; merged/alias; review pending/resolved/dismissed (exact statuses TBD); merge committed/reversed; no self-merge, cycles, stale review or duplicate reversal; no ownership transfer without verified destination.

Physical enum values, transitions and API contracts must be verified against actual Prisma schema and code. Invalid transitions are rejected; undefined ones are blocked.

| **Field / group**                                             | **Validation and boundary coverage**                                                                                       |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Patient ID: unique UUID                                       | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| identifier type/value/issuer/verified status: approved policy | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| CNIC: keyed hash                                              | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| phone normalization: approved                                 | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| names/DOB/gender: matching evidence not automatic proof       | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| review task ID/pair/status: controlled                        | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| merge source/target/reason/actor/time/map: attributable       | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| record type/ID/destination: valid relationships.              | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |

## 6\. Non-functional scenarios

| **NFR** | **Verification / target from V6**                                             |
| ------- | ----------------------------------------------------------------------------- |
| NFR-01  | Inspect endpoint configuration and reject plaintext requests                  |
| NFR-02  | Inspect data inventory against API and UI fields                              |
| NFR-03  | Inspect database, object storage, backup settings and key access              |
| NFR-04  | Run role/tenant/scope tests including service identities                      |
| NFR-05  | Normal and privileged app-role write/delete tests fail                        |
| NFR-06  | Validate representative export/import fixtures                                |
| NFR-08  | Load test for 15 minutes; report dataset, hardware and p95; target pending    |
| NFR-10  | Inspect module boundaries and automated dependency checks                     |
| NFR-17  | Perform restore drill; verify record integrity; target pending                |
| NFR-18  | Inspect backup schedule and simulate restore; target pending                  |
| NFR-19  | Scan repository/build; inspect secret store and rotation                      |
| NFR-22  | Demonstrate new tenant with isolated data                                     |
| NFR-23  | Security report and signed exception record; no clinical release on exception |
| NFR-28  | Inspect stored values and logs; secret key excluded from database and client  |

Module-specific latency, query and capacity targets not given in the SRS must be approved. No performance claim is made.

## 7\. Traceability matrix

| **Requirement** | **Use case(s)**              | **Scenario range(s)**                 |
| --------------- | ---------------------------- | ------------------------------------- |
| FR-037          | UC-M3-03, UC-M3-04, UC-M3-05 | M3-R013–019; M3-R020–025; M3-R026–031 |
| FR-061          | UC-M3-01, UC-M3-03, UC-M3-06 | M3-R001–006; M3-R013–019; M3-R032–039 |
| FR-062          | UC-M3-08, UC-M3-10           | M3-R047–053; M3-R060–066              |
| FR-110          | UC-M3-02, UC-M3-03           | M3-R007–012; M3-R013–019              |
| FR-111          | UC-M3-05, UC-M3-06, UC-M3-10 | M3-R026–031; M3-R032–039; M3-R060–066 |
| FR-112          | UC-M3-07, UC-M3-10           | M3-R040–046; M3-R060–066              |
| FR-173          | UC-M3-09                     | M3-R054–059                           |

Cross-module links: . Primary ownership remains with the SRS module. Review all proposed workflows for a dedicated FR if not explicitly established.

## 8\. Open questions / gaps / risks

| **Decision ID** | **Decision or unresolved risk**                                                        | **Status** |
| --------------- | -------------------------------------------------------------------------------------- | ---------- |
| M3-G01          | Approved match thresholds, normalization, candidate ranking and exact evidence weights | Open       |
| M3-G02          | Foreign identifiers and facility namespaces                                            | Open       |
| M3-G03          | Unknown patient creation and secure account claim                                      | Open       |
| M3-G04          | Reviewer roles and task outcomes                                                       | Open       |
| M3-G05          | Duplicate and stale review handling                                                    | Open       |
| M3-G06          | Dual-active/account transfer policy                                                    | Open       |
| M3-G07          | Merge chain and undo after later changes                                               | Open       |
| M3-G08          | Per-model dependency map                                                               | Open       |
| M3-G09          | Consent and audit handling after correction                                            | Open       |
| M3-G10          | FHIR references and document/appointment associations                                  | Open       |
| M3-G11          | Recovery/concurrency and user notification.                                            | Open       |

Critical risks are wrong clinical ownership, privacy exposure, invalid eligibility, duplicated or partially committed operations and loss of provenance. All relevant policy decisions require approval before related acceptance tests can pass.

## 9\. Self-review and acceptance

| **Review criterion**         | **Disposition**                                                        |
| ---------------------------- | ---------------------------------------------------------------------- |
| Direct requirements mapped   | 7/7 mapped; verify approved baseline.                                  |
| Use cases and paths          | 10 cases; 66 grouped scenario rows plus shared families.               |
| Fields / roles / transitions | Design-level coverage; expand fixtures against final schemas and RBAC. |
| Cross-module dependencies    | Listed; test real integrations.                                        |
| Policy gaps                  | Open; no invented acceptance results.                                  |
| Execution                    | Not run; no repository, schema, deployment or test verification.       |

Acceptance: approved scope and decisions; all direct requirement scenarios and relevant shared families pass with recorded evidence; no release-blocking defects; dependent workflows verified on synthetic staging.

# M4 — PHR Clinical

FYP-I | 16 direct baseline requirements | 20 use cases | Team review / Not run

## 1\. Module summary

**Purpose and scope:** Patient-entered and institutional clinical data, histories, BMI, medication adherence, Book of Life and ICE card.

**Actors:** Patient; authorized practitioner/clinical staff; clinical service

**Dependencies:** M2 consent; M3 identity; M5 FHIR; M6 files; M7 encounters; M8 source

**Inputs / outputs:** Inputs are the authenticated actor, approved request fields and applicable existing records; outputs are the committed domain result, permitted view, or explicit denial/error. Specific data and outcomes are defined in the use cases and field checks.

**Out of scope:** Later-phase functionality and unapproved business-policy changes. This chapter does not establish clinical, retention or operational policies that the source has not approved.

### Baseline requirements

| **Requirement** | **Exact V6 draft requirement**                                                                                                                    | **Acceptance criterion**                                                           |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| FR-004          | The system shall store a patient's blood pressure reading with measurement time and units.                                                        | Valid systolic/diastolic values persist; invalid values are rejected.              |
| FR-005          | The system shall store a patient's blood glucose reading with measurement time and units.                                                         | Valid value persists; negative value rejected.                                     |
| FR-006          | The system shall store a patient's weight reading with measurement time and units.                                                                | Valid value persists; nonpositive value rejected.                                  |
| FR-007          | The system shall calculate BMI in kg/m² using the patient's recorded positive height in metres and weight in kilograms.                           | 70 kg and 1.75 m yield 22.9 to one decimal; missing height yields no BMI.          |
| FR-017          | The system shall allow a patient to record past and ongoing health conditions.                                                                    | Condition, onset and status persist with provenance.                               |
| FR-018          | The system shall allow a patient to update the status of a condition in their problem list.                                                       | Status update persists; provider original is not overwritten.                      |
| FR-019          | The system shall allow a patient to record a known allergy.                                                                                       | Allergen and available reaction details persist.                                   |
| FR-020          | The system shall display recorded active allergies in the authorized clinical summary.                                                            | Recorded allergies visible in summary; missing data not shown as no known allergy. |
| FR-021          | The system shall allow a patient to record an active medication with dosage.                                                                      | Medication and dosage persist with source.                                         |
| FR-022          | The system shall allow a patient to record the taken or missed status of a scheduled medication dose.                                             | Each dose shows recorded status and timestamp.                                     |
| FR-028          | The system shall display authorized organization records and patient-entered records in a combined record view with their sources.                | Both sources shown; unauthorized entry excluded.                                   |
| FR-029          | The system shall display enabled record types in chronological order in the Book of Life timeline.                                                | Fixtures shown by time with record type and source.                                |
| FR-030          | The system shall display an authenticated patient's ICE card containing available blood type, allergies, active conditions and emergency contact. | Known fields shown; unknown fields labelled; no public link by default.            |
| FR-109          | The system shall display the patient's stored blood pressure, glucose and weight readings in separate chronological history views.                | Each view matches stored readings, timestamps and units.                           |
| FR-166          | The system shall display the patient's recorded conditions, vaccines and procedures in their corresponding enabled history views.                 | Only enabled authorized entries displayed in date order with provenance.           |
| FR-178          | The system shall display the patient's recorded medications and dose status in their medication history.                                          | Stored medication and dose status match fixtures.                                  |

### Core business rules

**BR-M4-01** Separate patient-reported from verified clinical data.

**BR-M4-02** Preserve units/time/source.

**BR-M4-03** Validate but do not fabricate diagnoses or values.

**BR-M4-04** No overwrite of provider originals.

**BR-M4-05** Missing allergy information is not no known allergy.

**BR-M4-06** Dose status refers to a scheduled occurrence.

**BR-M4-07** ICE authenticated.

**BR-M4-08** Histories reflect enabled types only..

## 2\. Use case list

| **UC ID** | **Use case**                             | **Primary actor**            | **Priority** |
| --------- | ---------------------------------------- | ---------------------------- | ------------ |
| UC-M4-01  | Record blood pressure                    | Patient                      | High         |
| UC-M4-02  | Record glucose                           | Patient                      | High         |
| UC-M4-03  | Record weight                            | Patient                      | High         |
| UC-M4-04  | Calculate BMI                            | Patient/system               | High         |
| UC-M4-05  | View vital histories                     | Patient                      | High         |
| UC-M4-06  | Record past or ongoing condition         | Patient                      | High         |
| UC-M4-07  | Update condition status                  | Patient                      | High         |
| UC-M4-08  | View condition/vaccine/procedure history | Patient                      | High         |
| UC-M4-09  | Record allergy                           | Patient                      | High         |
| UC-M4-10  | Display active allergies                 | Patient/authorized clinician | High         |
| UC-M4-11  | Record medication                        | Patient                      | High         |
| UC-M4-12  | Record dose adherence                    | Patient                      | High         |
| UC-M4-13  | View medication history                  | Patient                      | High         |
| UC-M4-14  | Manage encounter (proposed contract)     | Authorized clinician         | High         |
| UC-M4-15  | Submit institutional clinical data       | Clinical staff               | High         |
| UC-M4-16  | View combined PHR                        | Patient/authorized recipient | High         |
| UC-M4-17  | View Book of Life                        | Patient                      | High         |
| UC-M4-18  | View ICE card                            | Patient                      | High         |
| UC-M4-19  | Correct patient clinical data (proposed) | Patient/authorized reviewer  | High         |
| UC-M4-20  | Synchronize clinical identity changes    | Clinical/MPI service         | High         |

## 3\. Detailed use cases

### UC-M4-01 — Record blood pressure

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Record blood pressure when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Own PHR.

**Main flow:** 1. Enter systolic/diastolic, unit and measurement time. 2. validate both. 3. persist one logical reading with provenance. 4. update history.

**Alternate flows (branch on stated condition):** Backdated valid reading; correct authorized personal reading under policy.

**Exception / error flows:** Missing component, invalid number/unit, storage failure: reject/no partial BP.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Missing component, invalid number/unit, storage failure: reject/no partial BP.

**Business rules:** M4 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-004 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M4-02 — Record glucose

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Record glucose when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Own PHR.

**Main flow:** 1. Enter glucose, unit, time and supported context. 2. validate. 3. persist. 4. show history.

**Alternate flows (branch on stated condition):** Historical measurement; supported unit conversion.

**Exception / error flows:** Negative, invalid unit or precision: reject.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Negative, invalid unit or precision: reject.

**Business rules:** M4 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-005 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M4-03 — Record weight

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Record weight when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Own PHR.

**Main flow:** 1. Enter value, unit and measured time. 2. validate positive value. 3. persist. 4. update weight history.

**Alternate flows (branch on stated condition):** Height absent: still store weight; backdated value preserves event time.

**Exception / error flows:** Zero/negative, unsupported unit, failure: reject.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Zero/negative, unsupported unit, failure: reject.

**Business rules:** M4 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-006 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M4-04 — Calculate BMI

**Primary actor:** Patient/system. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Calculate BMI when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Valid recorded weight and height.

**Main flow:** 1. Retrieve applicable positive height and weight. 2. normalize units. 3. compute kg/m². 4. display appropriate result.

**Alternate flows (branch on stated condition):** Height absent: BMI unavailable; historical height policy applies.

**Exception / error flows:** Invalid height/weight or conversion: no invalid BMI.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Invalid height/weight or conversion: no invalid BMI.

**Business rules:** M4 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-007 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M4-05 — View vital histories

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** View vital histories when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Own or authorized scope.

**Main flow:** 1. Retrieve stored readings by category. 2. sort by clinical time. 3. display values, units and supported charts.

**Alternate flows (branch on stated condition):** No readings: empty; large history: bounded retrieval.

**Exception / error flows:** Unauthorized data, retrieval failure: no disclosure/false empty.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unauthorized data, retrieval failure: no disclosure/false empty.

**Business rules:** M4 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-109 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M4-06 — Record past or ongoing condition

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Record past or ongoing condition when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Own PHR.

**Main flow:** 1. Select/enter supported condition. 2. record onset and status. 3. validate. 4. persist patient provenance.

**Alternate flows (branch on stated condition):** Past condition; ongoing condition; unknown code under policy.

**Exception / error flows:** Invalid status/date/code: reject.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Invalid status/date/code: reject.

**Business rules:** M4 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-017 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M4-07 — Update condition status

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Update condition status when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Eligible own condition.

**Main flow:** 1. Retrieve record. 2. check source permissions. 3. validate transition. 4. save status and history.

**Alternate flows (branch on stated condition):** Provider original: correction request or separate patient statement under policy.

**Exception / error flows:** Invalid transition, unauthorized original edit, failure: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Invalid transition, unauthorized original edit, failure: deny.

**Business rules:** M4 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-018 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M4-08 — View condition/vaccine/procedure history

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** View condition/vaccine/procedure history when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authorized PHR.

**Main flow:** 1. Retrieve enabled authorized categories. 2. sort by event date. 3. show provenance.

**Alternate flows (branch on stated condition):** Disabled type excluded; no records: clear empty state.

**Exception / error flows:** Cross-patient data or retrieval failure: deny/error.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Cross-patient data or retrieval failure: deny/error.

**Business rules:** M4 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-166 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M4-09 — Record allergy

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Record allergy when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Own PHR.

**Main flow:** 1. Enter allergen and available reaction/status. 2. validate. 3. store with provenance. 4. update summary.

**Alternate flows (branch on stated condition):** Optional severity unknown; conflicting allergy requires approved reconciliation.

**Exception / error flows:** Invalid allergen/status, unauthorized record: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Invalid allergen/status, unauthorized record: deny.

**Business rules:** M4 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-019 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M4-10 — Display active allergies

**Primary actor:** Patient/authorized clinician. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Display active allergies when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authorized clinical summary.

**Main flow:** 1. Retrieve active recorded allergies. 2. display known reaction and source. 3. distinguish unknown from explicit absence.

**Alternate flows (branch on stated condition):** No records: unknown/no recorded data; inactive entries according to approved status rules.

**Exception / error flows:** Stale data, consent withdrawal, error: no misleading summary.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Stale data, consent withdrawal, error: no misleading summary.

**Business rules:** M4 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-020 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M4-11 — Record medication

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Record medication when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Own PHR.

**Main flow:** 1. Enter medication and dosage. 2. validate fields. 3. save patient-reported source. 4. display active medication.

**Alternate flows (branch on stated condition):** Existing prescription distinguished; optional schedule details under policy.

**Exception / error flows:** Invalid dosage, unauthorized provider overwrite: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Invalid dosage, unauthorized provider overwrite: deny.

**Business rules:** M4 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-021 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M4-12 — Record dose adherence

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Record dose adherence when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Identifiable scheduled dose.

**Main flow:** 1. Select dose occurrence. 2. record taken/missed and timestamp. 3. validate. 4. persist once. 5. update history.

**Alternate flows (branch on stated condition):** Correction under approved policy; unrecorded dose stays unrecorded.

**Exception / error flows:** Wrong occurrence, invalid time/status, duplicate conflict: deny/reconcile.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Wrong occurrence, invalid time/status, duplicate conflict: deny/reconcile.

**Business rules:** M4 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-022 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M4-13 — View medication history

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** View medication history when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authorized PHR.

**Main flow:** 1. Retrieve medications and dose records. 2. display source, chronology and actual statuses.

**Alternate flows (branch on stated condition):** No history; mixed active/stopped data per policy.

**Exception / error flows:** Unauthorized or failed retrieval: deny/error.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unauthorized or failed retrieval: deny/error.

**Business rules:** M4 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-178 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M4-14 — Manage encounter (proposed contract)

**Primary actor:** Authorized clinician. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Manage encounter (proposed contract) when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Approved clinical authority.

**Main flow:** 1. Resolve patient and practitioner. 2. validate visit/optional appointment. 3. create or associate encounter. 4. preserve source and FHIR relationship.

**Alternate flows (branch on stated condition):** Walk-in without appointment; corrected linkage under policy.

**Exception / error flows:** Wrong patient, cancelled appointment used as completed visit, unauthorized write: reject.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Wrong patient, cancelled appointment used as completed visit, unauthorized write: reject.

**Business rules:** M4 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-028 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M4-15 — Submit institutional clinical data

**Primary actor:** Clinical staff. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Submit institutional clinical data when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authorized patient submission.

**Main flow:** 1. Resolve patient and tenant. 2. validate current authorization and typed fields. 3. persist institutional provenance. 4. synchronize FHIR.

**Alternate flows (branch on stated condition):** Different enabled record types; optional eligible encounter.

**Exception / error flows:** Missing consent, conflicting subject, invalid value, failure: reject.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Missing consent, conflicting subject, invalid value, failure: reject.

**Business rules:** M4 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-028 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M4-16 — View combined PHR

**Primary actor:** Patient/authorized recipient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** View combined PHR when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Current authorized scope.

**Main flow:** 1. Retrieve patient and institution records. 2. apply scope. 3. preserve source and clinical meaning. 4. display combined view.

**Alternate flows (branch on stated condition):** Some categories excluded; conflicting sources shown separately.

**Exception / error flows:** Unauthorized data, stale identity, retrieval failure: deny/error.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unauthorized data, stale identity, retrieval failure: deny/error.

**Business rules:** M4 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-028 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M4-17 — View Book of Life

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** View Book of Life when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Own PHR.

**Main flow:** 1. Retrieve enabled records. 2. sort by clinical event time. 3. display category, date and source. 4. link to permitted detail.

**Alternate flows (branch on stated condition):** Equal timestamps follow approved tie-break; no records: empty.

**Exception / error flows:** Unavailable document or unauthorized detail: safe error.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unavailable document or unauthorized detail: safe error.

**Business rules:** M4 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-029 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M4-18 — View ICE card

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** View ICE card when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authenticated patient.

**Main flow:** 1. Retrieve available blood type, allergies, active conditions and emergency contact. 2. label unknown values. 3. display secure card.

**Alternate flows (branch on stated condition):** Incomplete clinical info: show known values only; offline optional under approved policy.

**Exception / error flows:** Unauthorized/public link, stale unsafe cache or retrieval failure: deny/error.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unauthorized/public link, stale unsafe cache or retrieval failure: deny/error.

**Business rules:** M4 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-030 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M4-19 — Correct patient clinical data (proposed)

**Primary actor:** Patient/authorized reviewer. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Correct patient clinical data (proposed) when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Eligible correction context.

**Main flow:** 1. Check source and retention. 2. validate changed fields. 3. preserve history as approved. 4. synchronize typed and FHIR representation.

**Alternate flows (branch on stated condition):** Provider original: route to approved correction request.

**Exception / error flows:** Unauthorized deletion/overwrite, failed sync: deny/recover.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unauthorized deletion/overwrite, failed sync: deny/recover.

**Business rules:** M4 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-018, FR-028 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M4-20 — Synchronize clinical identity changes

**Primary actor:** Clinical/MPI service. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Synchronize clinical identity changes when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authorized M3 correction.

**Main flow:** 1. Update affected records and relationships. 2. preserve source. 3. recalculate views and summary. 4. enforce current authorization.

**Alternate flows (branch on stated condition):** Merge, reversal or move under M3 policy.

**Exception / error flows:** Inconsistent reference or transaction failure: no partial successful correction.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Inconsistent reference or transaction failure: no partial successful correction.

**Business rules:** M4 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-028, FR-029, FR-030 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

## 4\. Scenario matrix

IDs Rxxx are consolidation-specific. Grouped conditions should be executed as separate fixtures; shared test families U01–U14 apply independently. Any expected result dependent on an undefined policy is Blocked until approved.

| **Scenario ID** | **UC** | **Category**          | **Input / condition**                                                                      | **Expected result**                                                |
| --------------- | ------ | --------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| M4-R001         | 01     | Happy                 | Own PHR; valid input                                                                       | Execute main flow; confirm actual authorized outcome.              |
| M4-R002         | 01     | Alternate             | Backdated valid reading; correct authorized personal reading under policy.                 | Apply alternate branch; no unintended effect.                      |
| M4-R003         | 01     | Negative / failure    | Missing component, invalid number/unit, storage failure: reject/no partial BP.             | Reject or recover without unauthorized or false successful result. |
| M4-R004         | 01     | Boundary / negative   | One component missing                                                                      | No partial measurement                                             |
| M4-R005         | 01     | Data / state          | Extreme value                                                                              | Approved plausibility policy                                       |
| M4-R006         | 01     | Concurrency           | Double submission                                                                          | No unintended duplicate.                                           |
| M4-R007         | 02     | Happy                 | Own PHR; valid input                                                                       | Execute main flow; confirm actual authorized outcome.              |
| M4-R008         | 02     | Alternate             | Historical measurement; supported unit conversion.                                         | Apply alternate branch; no unintended effect.                      |
| M4-R009         | 02     | Negative / failure    | Negative, invalid unit or precision: reject.                                               | Reject or recover without unauthorized or false successful result. |
| M4-R010         | 02     | Data / state          | Negative value                                                                             | Rejected                                                           |
| M4-R011         | 02     | Data / state          | Equivalent supported units                                                                 | No clinical distortion                                             |
| M4-R012         | 02     | Boundary / negative   | Missing context                                                                            | Approved requiredness.                                             |
| M4-R013         | 03     | Happy                 | Own PHR; valid input                                                                       | Execute main flow; confirm actual authorized outcome.              |
| M4-R014         | 03     | Alternate             | Height absent: still store weight; backdated value preserves event time.                   | Apply alternate branch; no unintended effect.                      |
| M4-R015         | 03     | Negative / failure    | Zero/negative, unsupported unit, failure: reject.                                          | Reject or recover without unauthorized or false successful result. |
| M4-R016         | 03     | Boundary / negative   | Zero weight                                                                                | Rejected                                                           |
| M4-R017         | 03     | Data / state          | Backdated weight                                                                           | Not incorrectly latest by upload time                              |
| M4-R018         | 03     | Data / state          | Height absent                                                                              | No BMI fabricated.                                                 |
| M4-R019         | 04     | Happy                 | Valid recorded weight and height; valid input                                              | Execute main flow; confirm actual authorized outcome.              |
| M4-R020         | 04     | Alternate             | Height absent: BMI unavailable; historical height policy applies.                          | Apply alternate branch; no unintended effect.                      |
| M4-R021         | 04     | Negative / failure    | Invalid height/weight or conversion: no invalid BMI.                                       | Reject or recover without unauthorized or false successful result. |
| M4-R022         | 04     | Data / state          | 70 kg/1.75 m                                                                               | 22.9 to one decimal                                                |
| M4-R023         | 04     | Boundary / negative   | Zero height                                                                                | No result                                                          |
| M4-R024         | 04     | Data / state          | Height changes                                                                             | Approved historical calculation.                                   |
| M4-R025         | 05     | Happy                 | Own or authorized scope; valid input                                                       | Execute main flow; confirm actual authorized outcome.              |
| M4-R026         | 05     | Alternate             | No readings: empty; large history: bounded retrieval.                                      | Apply alternate branch; no unintended effect.                      |
| M4-R027         | 05     | Negative / failure    | Unauthorized data, retrieval failure: no disclosure/false empty.                           | Reject or recover without unauthorized or false successful result. |
| M4-R028         | 05     | Data / state          | Mixed time zones                                                                           | Correct chronology                                                 |
| M4-R029         | 05     | Data / state          | Same numeric reading at different times                                                    | Both legitimate                                                    |
| M4-R030         | 05     | Security / permission | Wrong patient                                                                              | Denied.                                                            |
| M4-R031         | 06     | Happy                 | Own PHR; valid input                                                                       | Execute main flow; confirm actual authorized outcome.              |
| M4-R032         | 06     | Alternate             | Past condition; ongoing condition; unknown code under policy.                              | Apply alternate branch; no unintended effect.                      |
| M4-R033         | 06     | Negative / failure    | Invalid status/date/code: reject.                                                          | Reject or recover without unauthorized or false successful result. |
| M4-R034         | 06     | Security / permission | Self-reported diagnosis                                                                    | Not displayed as verified provider diagnosis                       |
| M4-R035         | 06     | Boundary / negative   | Missing onset                                                                              | Approved policy                                                    |
| M4-R036         | 06     | Data / state          | Duplicate condition                                                                        | Reconciliation policy.                                             |
| M4-R037         | 07     | Happy                 | Eligible own condition; valid input                                                        | Execute main flow; confirm actual authorized outcome.              |
| M4-R038         | 07     | Alternate             | Provider original: correction request or separate patient statement under policy.          | Apply alternate branch; no unintended effect.                      |
| M4-R039         | 07     | Negative / failure    | Invalid transition, unauthorized original edit, failure: deny.                             | Reject or recover without unauthorized or false successful result. |
| M4-R040         | 07     | Data / state          | Provider diagnosis overwrite                                                               | Denied                                                             |
| M4-R041         | 07     | Concurrency           | Concurrent updates                                                                         | Consistent status                                                  |
| M4-R042         | 07     | Data / state          | Recurrence                                                                                 | Approved policy.                                                   |
| M4-R043         | 08     | Happy                 | Authorized PHR; valid input                                                                | Execute main flow; confirm actual authorized outcome.              |
| M4-R044         | 08     | Alternate             | Disabled type excluded; no records: clear empty state.                                     | Apply alternate branch; no unintended effect.                      |
| M4-R045         | 08     | Negative / failure    | Cross-patient data or retrieval failure: deny/error.                                       | Reject or recover without unauthorized or false successful result. |
| M4-R046         | 08     | Data / state          | Mixed sources                                                                              | Distinguished                                                      |
| M4-R047         | 08     | Data / state          | Unimplemented category                                                                     | Not fabricated                                                     |
| M4-R048         | 08     | Data / state          | Large list                                                                                 | Bounded retrieval.                                                 |
| M4-R049         | 09     | Happy                 | Own PHR; valid input                                                                       | Execute main flow; confirm actual authorized outcome.              |
| M4-R050         | 09     | Alternate             | Optional severity unknown; conflicting allergy requires approved reconciliation.           | Apply alternate branch; no unintended effect.                      |
| M4-R051         | 09     | Negative / failure    | Invalid allergen/status, unauthorized record: deny.                                        | Reject or recover without unauthorized or false successful result. |
| M4-R052         | 09     | Data / state          | Unknown reaction                                                                           | Not invented                                                       |
| M4-R053         | 09     | Data / state          | Duplicate conflicting allergy                                                              | Preserve evidence                                                  |
| M4-R054         | 09     | Boundary / negative   | Missing info                                                                               | No false absence.                                                  |
| M4-R055         | 10     | Happy                 | Authorized clinical summary; valid input                                                   | Execute main flow; confirm actual authorized outcome.              |
| M4-R056         | 10     | Alternate             | No records: unknown/no recorded data; inactive entries according to approved status rules. | Apply alternate branch; no unintended effect.                      |
| M4-R057         | 10     | Negative / failure    | Stale data, consent withdrawal, error: no misleading summary.                              | Reject or recover without unauthorized or false successful result. |
| M4-R058         | 10     | Data / state          | No allergy entries                                                                         | Not no-known-allergy                                               |
| M4-R059         | 10     | Data / state          | Status correction                                                                          | ICE/summary consistent                                             |
| M4-R060         | 10     | Security / permission | Unauthorized recipient                                                                     | Denied.                                                            |
| M4-R061         | 11     | Happy                 | Own PHR; valid input                                                                       | Execute main flow; confirm actual authorized outcome.              |
| M4-R062         | 11     | Alternate             | Existing prescription distinguished; optional schedule details under policy.               | Apply alternate branch; no unintended effect.                      |
| M4-R063         | 11     | Negative / failure    | Invalid dosage, unauthorized provider overwrite: deny.                                     | Reject or recover without unauthorized or false successful result. |
| M4-R064         | 11     | Data / state          | Same medicine as prescription                                                              | Separate provenance                                                |
| M4-R065         | 11     | Boundary / negative   | Missing dose                                                                               | Reject as required                                                 |
| M4-R066         | 11     | Data / state          | Stopped medication                                                                         | Approved lifecycle.                                                |
| M4-R067         | 12     | Happy                 | Identifiable scheduled dose; valid input                                                   | Execute main flow; confirm actual authorized outcome.              |
| M4-R068         | 12     | Alternate             | Correction under approved policy; unrecorded dose stays unrecorded.                        | Apply alternate branch; no unintended effect.                      |
| M4-R069         | 12     | Negative / failure    | Wrong occurrence, invalid time/status, duplicate conflict: deny/reconcile.                 | Reject or recover without unauthorized or false successful result. |
| M4-R070         | 12     | Data / state          | Multiple daily doses                                                                       | Correct occurrence                                                 |
| M4-R071         | 12     | Data / state          | No response                                                                                | Not silently missed                                                |
| M4-R072         | 12     | Data / state          | Dosage changes                                                                             | Historical dose meaning preserved                                  |
| M4-R073         | 12     | Concurrency           | Double-click                                                                               | One intended update.                                               |
| M4-R074         | 13     | Happy                 | Authorized PHR; valid input                                                                | Execute main flow; confirm actual authorized outcome.              |
| M4-R075         | 13     | Alternate             | No history; mixed active/stopped data per policy.                                          | Apply alternate branch; no unintended effect.                      |
| M4-R076         | 13     | Negative / failure    | Unauthorized or failed retrieval: deny/error.                                              | Reject or recover without unauthorized or false successful result. |
| M4-R077         | 13     | Security / permission | Prescription vs self-report                                                                | Distinguished                                                      |
| M4-R078         | 13     | Data / state          | Historical dosage                                                                          | Preserved                                                          |
| M4-R079         | 13     | Boundary / negative   | Missing dose record                                                                        | Not fabricated.                                                    |
| M4-R080         | 14     | Happy                 | Approved clinical authority; valid input                                                   | Execute main flow; confirm actual authorized outcome.              |
| M4-R081         | 14     | Alternate             | Walk-in without appointment; corrected linkage under policy.                               | Apply alternate branch; no unintended effect.                      |
| M4-R082         | 14     | Negative / failure    | Wrong patient, cancelled appointment used as completed visit, unauthorized write: reject.  | Reject or recover without unauthorized or false successful result. |
| M4-R083         | 14     | Data / state          | Appointment cancelled                                                                      | No fabricated encounter                                            |
| M4-R084         | 14     | Security / permission | Wrong clinician/organization                                                               | Denied                                                             |
| M4-R085         | 14     | Failure / recovery    | Clinical/FHIR failure                                                                      | Consistent recovery.                                               |
| M4-R086         | 15     | Happy                 | Authorized patient submission; valid input                                                 | Execute main flow; confirm actual authorized outcome.              |
| M4-R087         | 15     | Alternate             | Different enabled record types; optional eligible encounter.                               | Apply alternate branch; no unintended effect.                      |
| M4-R088         | 15     | Negative / failure    | Missing consent, conflicting subject, invalid value, failure: reject.                      | Reject or recover without unauthorized or false successful result. |
| M4-R089         | 15     | Data / state          | Patient vs hospital values                                                                 | Both sources preserved                                             |
| M4-R090         | 15     | Data / state          | Import retry                                                                               | No duplicate                                                       |
| M4-R091         | 15     | Data / state          | Consent withdrawn                                                                          | M2 boundary enforced.                                              |
| M4-R092         | 16     | Happy                 | Current authorized scope; valid input                                                      | Execute main flow; confirm actual authorized outcome.              |
| M4-R093         | 16     | Alternate             | Some categories excluded; conflicting sources shown separately.                            | Apply alternate branch; no unintended effect.                      |
| M4-R094         | 16     | Negative / failure    | Unauthorized data, stale identity, retrieval failure: deny/error.                          | Reject or recover without unauthorized or false successful result. |
| M4-R095         | 16     | Data / state          | Consent restricts category                                                                 | Excluded                                                           |
| M4-R096         | 16     | Data / state          | Source conflict                                                                            | No silent overwrite                                                |
| M4-R097         | 16     | Data / state          | Merge/undo                                                                                 | Correct ownership.                                                 |
| M4-R098         | 17     | Happy                 | Own PHR; valid input                                                                       | Execute main flow; confirm actual authorized outcome.              |
| M4-R099         | 17     | Alternate             | Equal timestamps follow approved tie-break; no records: empty.                             | Apply alternate branch; no unintended effect.                      |
| M4-R100         | 17     | Negative / failure    | Unavailable document or unauthorized detail: safe error.                                   | Reject or recover without unauthorized or false successful result. |
| M4-R101         | 17     | Data / state          | Upload date differs from report date                                                       | Approved event chronology                                          |
| M4-R102         | 17     | Data / state          | Future P2 types                                                                            | Not fabricated                                                     |
| M4-R103         | 17     | Data / state          | Record moved                                                                               | Correct timeline.                                                  |
| M4-R104         | 18     | Happy                 | Authenticated patient; valid input                                                         | Execute main flow; confirm actual authorized outcome.              |
| M4-R105         | 18     | Alternate             | Incomplete clinical info: show known values only; offline optional under approved policy.  | Apply alternate branch; no unintended effect.                      |
| M4-R106         | 18     | Negative / failure    | Unauthorized/public link, stale unsafe cache or retrieval failure: deny/error.             | Reject or recover without unauthorized or false successful result. |
| M4-R107         | 18     | Data / state          | No allergy data                                                                            | Not confirmed absence                                              |
| M4-R108         | 18     | Boundary / negative   | Missing contact                                                                            | Unknown                                                            |
| M4-R109         | 18     | Data / state          | Logout/account switch                                                                      | No old cache disclosure.                                           |
| M4-R110         | 19     | Happy                 | Eligible correction context; valid input                                                   | Execute main flow; confirm actual authorized outcome.              |
| M4-R111         | 19     | Alternate             | Provider original: route to approved correction request.                                   | Apply alternate branch; no unintended effect.                      |
| M4-R112         | 19     | Negative / failure    | Unauthorized deletion/overwrite, failed sync: deny/recover.                                | Reject or recover without unauthorized or false successful result. |
| M4-R113         | 19     | Data / state          | Provider original                                                                          | Not overwritten                                                    |
| M4-R114         | 19     | Data / state          | Backdated correction                                                                       | Chronology consistent                                              |
| M4-R115         | 19     | Failure / recovery    | FHIR save fails                                                                            | No stale representation asserted current.                          |
| M4-R116         | 20     | Happy                 | Authorized M3 correction; valid input                                                      | Execute main flow; confirm actual authorized outcome.              |
| M4-R117         | 20     | Alternate             | Merge, reversal or move under M3 policy.                                                   | Apply alternate branch; no unintended effect.                      |
| M4-R118         | 20     | Negative / failure    | Inconsistent reference or transaction failure: no partial successful correction.           | Reject or recover without unauthorized or false successful result. |
| M4-R119         | 20     | Security / permission | Old owner                                                                                  | Cannot access moved record                                         |
| M4-R120         | 20     | Data / state          | ICE and history                                                                            | Updated                                                            |
| M4-R121         | 20     | Data / state          | Consent                                                                                    | No silent scope expansion.                                         |

## 5\. State and data checks

**Logical states and valid / invalid transitions:** Condition statuses per approved vocabulary; medication active/stopped/completed TBD; dose taken/missed/unrecorded (do not infer missed); encounter lifecycle TBD; derived BMI unavailable when height missing; clinical correction/invalidation rules TBD.

Physical enum values, transitions and API contracts must be verified against actual Prisma schema and code. Invalid transitions are rejected; undefined ones are blocked.

| **Field / group**                              | **Validation and boundary coverage**                                                                                       |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| BP systolic/diastolic, units, measured time    | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| glucose value/unit/context                     | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| weight/height positive and units               | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| BMI formula kg/m²                              | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| condition code/onset/status                    | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| allergy substance/reaction/status/verification | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| medication name/dosage/route/frequency         | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| dose occurrence/time/status                    | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| source patient/org/author                      | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| encounter patient/practitioner                 | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| emergency contact and blood type               | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| all exact clinical limits TBD.                 | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |

## 6\. Non-functional scenarios

| **NFR** | **Verification / target from V6**                                             |
| ------- | ----------------------------------------------------------------------------- |
| NFR-01  | Inspect endpoint configuration and reject plaintext requests                  |
| NFR-02  | Inspect data inventory against API and UI fields                              |
| NFR-03  | Inspect database, object storage, backup settings and key access              |
| NFR-04  | Run role/tenant/scope tests including service identities                      |
| NFR-05  | Normal and privileged app-role write/delete tests fail                        |
| NFR-06  | Validate representative export/import fixtures                                |
| NFR-07  | Inspect mapped code system and version; unknown code handled explicitly       |
| NFR-08  | Load test for 15 minutes; report dataset, hardware and p95; target pending    |
| NFR-09  | Simulate external outage; PHR reads and manual entry still work               |
| NFR-10  | Inspect module boundaries and automated dependency checks                     |
| NFR-11  | Review screen fixtures for each supported form; no clipped text               |
| NFR-12  | Contract regression tests for existing version                                |
| NFR-17  | Perform restore drill; verify record integrity; target pending                |
| NFR-18  | Inspect backup schedule and simulate restore; target pending                  |
| NFR-19  | Scan repository/build; inspect secret store and rotation                      |
| NFR-22  | Demonstrate new tenant with isolated data                                     |
| NFR-23  | Security report and signed exception record; no clinical release on exception |

Module-specific latency, query and capacity targets not given in the SRS must be approved. No performance claim is made.

## 7\. Traceability matrix

| **Requirement** | **Use case(s)**                                  | **Scenario range(s)**                                           |
| --------------- | ------------------------------------------------ | --------------------------------------------------------------- |
| FR-004          | UC-M4-01                                         | M4-R001–006                                                     |
| FR-005          | UC-M4-02                                         | M4-R007–012                                                     |
| FR-006          | UC-M4-03                                         | M4-R013–018                                                     |
| FR-007          | UC-M4-04                                         | M4-R019–024                                                     |
| FR-017          | UC-M4-06                                         | M4-R031–036                                                     |
| FR-018          | UC-M4-07, UC-M4-19                               | M4-R037–042; M4-R110–115                                        |
| FR-019          | UC-M4-09                                         | M4-R049–054                                                     |
| FR-020          | UC-M4-10                                         | M4-R055–060                                                     |
| FR-021          | UC-M4-11                                         | M4-R061–066                                                     |
| FR-022          | UC-M4-12                                         | M4-R067–073                                                     |
| FR-028          | UC-M4-14, UC-M4-15, UC-M4-16, UC-M4-19, UC-M4-20 | M4-R080–085; M4-R086–091; M4-R092–097; M4-R110–115; M4-R116–121 |
| FR-029          | UC-M4-17, UC-M4-20                               | M4-R098–103; M4-R116–121                                        |
| FR-030          | UC-M4-18, UC-M4-20                               | M4-R104–109; M4-R116–121                                        |
| FR-109          | UC-M4-05                                         | M4-R025–030                                                     |
| FR-166          | UC-M4-08                                         | M4-R043–048                                                     |
| FR-178          | UC-M4-13                                         | M4-R074–079                                                     |

Cross-module links: . Primary ownership remains with the SRS module. Review all proposed workflows for a dedicated FR if not explicitly established.

## 8\. Open questions / gaps / risks

| **Decision ID** | **Decision or unresolved risk**                                   | **Status** |
| --------------- | ----------------------------------------------------------------- | ---------- |
| M4-G01          | Clinical value ranges, units, precision, terminology and warnings | Open       |
| M4-G02          | Glucose context                                                   | Open       |
| M4-G03          | Height capture and historical BMI                                 | Open       |
| M4-G04          | Correction/deletion and provider original protection              | Open       |
| M4-G05          | Condition recurrence and allergy reconciliation                   | Open       |
| M4-G06          | Explicit no-known-allergy representation                          | Open       |
| M4-G07          | Medication scheduling, timing and dose correction                 | Open       |
| M4-G08          | Independent practitioner write privileges                         | Open       |
| M4-G09          | Encounter lifecycle                                               | Open       |
| M4-G10          | Timeline ordering                                                 | Open       |
| M4-G11          | ICE contact, cache and offline policy                             | Open       |
| M4-G12          | Institutional conflicting values                                  | Open       |
| M4-G13          | FHIR consistency and history pagination.                          | Open       |

Critical risks are wrong clinical ownership, privacy exposure, invalid eligibility, duplicated or partially committed operations and loss of provenance. All relevant policy decisions require approval before related acceptance tests can pass.

## 9\. Self-review and acceptance

| **Review criterion**         | **Disposition**                                                        |
| ---------------------------- | ---------------------------------------------------------------------- |
| Direct requirements mapped   | 16/16 mapped; verify approved baseline.                                |
| Use cases and paths          | 20 cases; 121 grouped scenario rows plus shared families.              |
| Fields / roles / transitions | Design-level coverage; expand fixtures against final schemas and RBAC. |
| Cross-module dependencies    | Listed; test real integrations.                                        |
| Policy gaps                  | Open; no invented acceptance results.                                  |
| Execution                    | Not run; no repository, schema, deployment or test verification.       |

Acceptance: approved scope and decisions; all direct requirement scenarios and relevant shared families pass with recorded evidence; no release-blocking defects; dependent workflows verified on synthetic staging.

# M5 — FHIR Repository and API

FYP-I | 5 direct baseline requirements | 14 use cases | Team review / Not run

## 1\. Module summary

**Purpose and scope:** Validated FHIR R4 exchange, typed-record mapping, repository consistency, export, scoped ingestion and repeat-safe import.

**Actors:** Patient; hospital system; clinical service; FHIR repository; MPI; consent; audit

**Dependencies:** M0–M4; M6; M7; M8; M9

**Inputs / outputs:** Inputs are the authenticated actor, approved request fields and applicable existing records; outputs are the committed domain result, permitted view, or explicit denial/error. Specific data and outcomes are defined in the use cases and field checks.

**Out of scope:** Later-phase functionality and unapproved business-policy changes. This chapter does not establish clinical, retention or operational policies that the source has not approved.

### Baseline requirements

| **Requirement** | **Exact V6 draft requirement**                                                                                                        | **Acceptance criterion**                                                                    |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| FR-034          | The system shall allow a patient to export their authorized PHR records as a FHIR R4 Bundle.                                          | Export validates against agreed FHIR profiles and contains only authorized patient records. |
| FR-087          | The system shall provide an HL7 FHIR R4 interface for authorized hospital-system integrations.                                        | Valid supported resource accepted through versioned API.                                    |
| FR-088          | The system shall accept FHIR submissions only when patient sharing authorization and client scope permit the submission.              | Unauthorized import rejected without record creation.                                       |
| FR-089          | The system shall authenticate hospital-system clients using scoped OAuth2 client credentials.                                         | Valid client scope allowed; revoked or incorrect credentials denied.                        |
| FR-113          | The system shall return the prior ingestion result for an identical request replay with the same organization-scoped idempotency key. | Duplicate retry adds no records; same key with changed payload rejected.                    |

### Core business rules

**BR-M5-01** Typed clinical tables are application source of truth.

**BR-M5-02** FHIR JSON written through one repository.

**BR-M5-03** Authenticate scoped client and check organization, MPI and consent independently.

**BR-M5-04** Identical organization-scoped replay returns prior permitted result, changed payload rejected.

**BR-M5-05** Preserve source and clinical meaning.

**BR-M5-06** Protect CNIC inside raw JSON.

**BR-M5-07** No unauthorized references or disclosures..

## 2\. Use case list

| **UC ID** | **Use case**                               | **Primary actor**      | **Priority** |
| --------- | ------------------------------------------ | ---------------------- | ------------ |
| UC-M5-01  | Authenticate hospital-system client        | Hospital system        | High         |
| UC-M5-02  | Validate FHIR request and resource         | FHIR service           | High         |
| UC-M5-03  | Resolve incoming patient identity          | FHIR/MPI service       | High         |
| UC-M5-04  | Verify submission authorization            | Consent service        | High         |
| UC-M5-05  | Enforce idempotent request processing      | FHIR service           | High         |
| UC-M5-06  | Map internal records to FHIR               | Repository service     | High         |
| UC-M5-07  | Map incoming FHIR to typed records         | FHIR service           | High         |
| UC-M5-08  | Persist authorized FHIR import             | Hospital system        | High         |
| UC-M5-09  | Maintain resource identity and versions    | Repository service     | High         |
| UC-M5-10  | Export authorized patient FHIR Bundle      | Patient                | High         |
| UC-M5-11  | Synchronize FHIR after clinical changes    | Repository service     | High         |
| UC-M5-12  | Synchronize FHIR after identity correction | MPI service            | High         |
| UC-M5-13  | Record exchange audit and notification     | System                 | High         |
| UC-M5-14  | Recover failed or interrupted exchange     | Hospital system/system | High         |

## 3\. Detailed use cases

### UC-M5-01 — Authenticate hospital-system client

**Primary actor:** Hospital system. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Authenticate hospital-system client when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Issued eligible client.

**Main flow:** 1. Validate client credentials and current organization. 2. check requested scope. 3. issue service token.

**Alternate flows (branch on stated condition):** Permitted subset of scopes; reuse valid token.

**Exception / error flows:** Wrong secret, revoked client, suspended org, excessive scope: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Wrong secret, revoked client, suspended org, excessive scope: deny.

**Business rules:** M5 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-089 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M5-02 — Validate FHIR request and resource

**Primary actor:** FHIR service. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Validate FHIR request and resource when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authenticated eligible client.

**Main flow:** 1. Parse JSON. 2. identify supported R4 resource. 3. validate profile, elements, references, codes and units. 4. return validated candidate.

**Alternate flows (branch on stated condition):** Individual resource; Bundle if supported; preserve permitted additional elements.

**Exception / error flows:** Malformed/unsupported/oversized input, invalid reference or validator failure: reject.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Malformed/unsupported/oversized input, invalid reference or validator failure: reject.

**Business rules:** M5 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-087, FR-088 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M5-03 — Resolve incoming patient identity

**Primary actor:** FHIR/MPI service. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Resolve incoming patient identity when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Valid identity evidence.

**Main flow:** 1. Extract subject and source namespace. 2. invoke MPI. 3. resolve canonical patient. 4. proceed to authorization.

**Alternate flows (branch on stated condition):** Ambiguous =\> review; unknown =\> approved creation policy.

**Exception / error flows:** Conflicts or MPI outage: no unsafe publication.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Conflicts or MPI outage: no unsafe publication.

**Business rules:** M5 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-037, FR-061, FR-110 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M5-04 — Verify submission authorization

**Primary actor:** Consent service. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Verify submission authorization when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Resolved identity and client.

**Main flow:** 1. Validate current org, scope, operation, patient consent and tenant. 2. record decision.

**Alternate flows (branch on stated condition):** Multiple grants: approved overlap rules; partial scope: explicit handling.

**Exception / error flows:** Expired/withdrawn grant, read-only, wrong org or unavailable policy: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Expired/withdrawn grant, read-only, wrong org or unavailable policy: deny.

**Business rules:** M5 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-088, FR-035, FR-090, FR-160 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M5-05 — Enforce idempotent request processing

**Primary actor:** FHIR service. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Enforce idempotent request processing when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authenticated request key.

**Main flow:** 1. Lookup organization-scoped key. 2. compare payload. 3. reserve processing. 4. commit result with import. 5. return authorized outcome.

**Alternate flows (branch on stated condition):** Identical committed replay: prior permitted result; processing: no duplicate execution.

**Exception / error flows:** Changed payload, invalid key, conflict or unknown outcome: reject/reconcile.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Changed payload, invalid key, conflict or unknown outcome: reject/reconcile.

**Business rules:** M5 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-113 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M5-06 — Map internal records to FHIR

**Primary actor:** Repository service. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Map internal records to FHIR when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Valid supported typed record.

**Main flow:** 1. Select mapper. 2. map identity, codes, units, values and references. 3. validate. 4. write through repository.

**Alternate flows (branch on stated condition):** Optional data absent: profile policy; supported categories mapped separately.

**Exception / error flows:** Missing mapper, incompatible value, bad reference: no invalid publication.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Missing mapper, incompatible value, bad reference: no invalid publication.

**Business rules:** M5 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-034 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M5-07 — Map incoming FHIR to typed records

**Primary actor:** FHIR service. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Map incoming FHIR to typed records when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Validated authorized resource.

**Main flow:** 1. Select inbound mapper. 2. map clinical fields, units, dates and references. 3. retain permitted source data. 4. prepare typed record.

**Alternate flows (branch on stated condition):** Extensions not in typed model: approved preservation; optional encounter.

**Exception / error flows:** Incompatible meaning, unrelated patient or unsupported value: explicit failure.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Incompatible meaning, unrelated patient or unsupported value: explicit failure.

**Business rules:** M5 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-087, FR-088 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M5-08 — Persist authorized FHIR import

**Primary actor:** Hospital system. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Persist authorized FHIR import when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Validated mapped authorized request.

**Main flow:** 1. Recheck context. 2. persist typed record and FHIR representation. 3. save request outcome and audit. 4. commit. 5. publish PHR.

**Alternate flows (branch on stated condition):** Recognized existing source resource: approved update policy.

**Exception / error flows:** Consent changes, typed/FHIR/request/audit write fails: rollback/recovery.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Consent changes, typed/FHIR/request/audit write fails: rollback/recovery.

**Business rules:** M5 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-087, FR-088, FR-113 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M5-09 — Maintain resource identity and versions

**Primary actor:** Repository service. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Maintain resource identity and versions when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Supported resource association.

**Main flow:** 1. Resolve type/ID and source namespace. 2. determine create/update. 3. apply version policy. 4. persist and maintain references.

**Alternate flows (branch on stated condition):** Identical recognized resource: duplicate policy; correction: approved new version.

**Exception / error flows:** Collision, stale update, unauthorized overwrite: reject.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Collision, stale update, unauthorized overwrite: reject.

**Business rules:** M5 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-087 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M5-10 — Export authorized patient FHIR Bundle

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Export authorized patient FHIR Bundle when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authenticated canonical patient.

**Main flow:** 1. Resolve authorized scope. 2. gather current resources. 3. assemble supported Bundle. 4. validate references. 5. recheck disclosure. 6. deliver and audit.

**Alternate flows (branch on stated condition):** Empty PHR: approved minimal export; mixed sources preserve provenance.

**Exception / error flows:** Unauthorized subject, stale resource, invalid bundle or generation failure: no misleading export.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unauthorized subject, stale resource, invalid bundle or generation failure: no misleading export.

**Business rules:** M5 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-034 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M5-11 — Synchronize FHIR after clinical changes

**Primary actor:** Repository service. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Synchronize FHIR after clinical changes when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authorized typed update.

**Main flow:** 1. Locate representation. 2. remap changed data. 3. preserve permitted source fields. 4. apply version and validate. 5. persist.

**Alternate flows (branch on stated condition):** Patient correction or provider authorized amendment.

**Exception / error flows:** Missing association, stale version, failed sync: explicit recovery.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Missing association, stale version, failed sync: explicit recovery.

**Business rules:** M5 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-034 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M5-12 — Synchronize FHIR after identity correction

**Primary actor:** MPI service. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Synchronize FHIR after identity correction when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authorized merge/undo/move.

**Main flow:** 1. Identify affected resources. 2. update approved subject/dependencies. 3. preserve original source. 4. validate and persist. 5. recheck access.

**Alternate flows (branch on stated condition):** Merge, reversal, individual record move.

**Exception / error flows:** Invalid references or partial correction: rollback/recover.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Invalid references or partial correction: rollback/recover.

**Business rules:** M5 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-034, FR-062, FR-111, FR-112 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M5-13 — Record exchange audit and notification

**Primary actor:** System. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Record exchange audit and notification when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Import/export attempt.

**Main flow:** 1. Record actual actor, subject and outcome. 2. initiate documented notification after committed import. 3. separate delivery from clinical result.

**Alternate flows (branch on stated condition):** Denied import audited; identical replay no duplicate clinical event.

**Exception / error flows:** Audit or notification failure: apply approved recovery.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Audit or notification failure: apply approved recovery.

**Business rules:** M5 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-105 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M5-14 — Recover failed or interrupted exchange

**Primary actor:** Hospital system/system. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Recover failed or interrupted exchange when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Uncertain prior request.

**Main flow:** 1. Authenticate. 2. locate scoped request. 3. compare payload. 4. determine commit. 5. return prior result or safely retry. 6. reconcile consistency.

**Alternate flows (branch on stated condition):** Rollback retry; committed response lost; unknown processing wait/reconcile under policy.

**Exception / error flows:** Changed request, revoked client or missing outcome: reject/recover.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Changed request, revoked client or missing outcome: reject/recover.

**Business rules:** M5 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-113 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

## 4\. Scenario matrix

IDs Rxxx are consolidation-specific. Grouped conditions should be executed as separate fixtures; shared test families U01–U14 apply independently. Any expected result dependent on an undefined policy is Blocked until approved.

| **Scenario ID** | **UC** | **Category**          | **Input / condition**                                                                             | **Expected result**                                                |
| --------------- | ------ | --------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| M5-R001         | 01     | Happy                 | Issued eligible client; valid input                                                               | Execute main flow; confirm actual authorized outcome.              |
| M5-R002         | 01     | Alternate             | Permitted subset of scopes; reuse valid token.                                                    | Apply alternate branch; no unintended effect.                      |
| M5-R003         | 01     | Negative / failure    | Wrong secret, revoked client, suspended org, excessive scope: deny.                               | Reject or recover without unauthorized or false successful result. |
| M5-R004         | 01     | Data / state          | Revoked client                                                                                    | Denied                                                             |
| M5-R005         | 01     | Data / state          | Scope manipulation                                                                                | Denied                                                             |
| M5-R006         | 01     | Concurrency           | Revocation overlaps token issuance                                                                | No unauthorized token use.                                         |
| M5-R007         | 02     | Happy                 | Authenticated eligible client; valid input                                                        | Execute main flow; confirm actual authorized outcome.              |
| M5-R008         | 02     | Alternate             | Individual resource; Bundle if supported; preserve permitted additional elements.                 | Apply alternate branch; no unintended effect.                      |
| M5-R009         | 02     | Negative / failure    | Malformed/unsupported/oversized input, invalid reference or validator failure: reject.            | Reject or recover without unauthorized or false successful result. |
| M5-R010         | 02     | Boundary / negative   | Missing resourceType                                                                              | Rejected                                                           |
| M5-R011         | 02     | Data / state          | Unsupported profile/code/unit                                                                     | Explicit rejection                                                 |
| M5-R012         | 02     | Data / state          | Mixed-validity Bundle                                                                             | Approved atomicity                                                 |
| M5-R013         | 02     | Data / state          | External URL                                                                                      | No unsafe fetch.                                                   |
| M5-R014         | 03     | Happy                 | Valid identity evidence; valid input                                                              | Execute main flow; confirm actual authorized outcome.              |
| M5-R015         | 03     | Alternate             | Ambiguous =\> review; unknown =\> approved creation policy.                                       | Apply alternate branch; no unintended effect.                      |
| M5-R016         | 03     | Negative / failure    | Conflicts or MPI outage: no unsafe publication.                                                   | Reject or recover without unauthorized or false successful result. |
| M5-R017         | 03     | Data / state          | Same MRN across facilities                                                                        | Correct issuer                                                     |
| M5-R018         | 03     | Data / state          | Conflicting identifiers                                                                           | Review                                                             |
| M5-R019         | 03     | Data / state          | Merged alias                                                                                      | Approved canonical resolution.                                     |
| M5-R020         | 04     | Happy                 | Resolved identity and client; valid input                                                         | Execute main flow; confirm actual authorized outcome.              |
| M5-R021         | 04     | Alternate             | Multiple grants: approved overlap rules; partial scope: explicit handling.                        | Apply alternate branch; no unintended effect.                      |
| M5-R022         | 04     | Negative / failure    | Expired/withdrawn grant, read-only, wrong org or unavailable policy: deny.                        | Reject or recover without unauthorized or false successful result. |
| M5-R023         | 04     | Security / permission | Valid token without consent                                                                       | Denied                                                             |
| M5-R024         | 04     | Data / state          | Read grant used to submit                                                                         | Denied                                                             |
| M5-R025         | 04     | Data / state          | Withdrawal during import                                                                          | M2 boundary.                                                       |
| M5-R026         | 05     | Happy                 | Authenticated request key; valid input                                                            | Execute main flow; confirm actual authorized outcome.              |
| M5-R027         | 05     | Alternate             | Identical committed replay: prior permitted result; processing: no duplicate execution.           | Apply alternate branch; no unintended effect.                      |
| M5-R028         | 05     | Negative / failure    | Changed payload, invalid key, conflict or unknown outcome: reject/reconcile.                      | Reject or recover without unauthorized or false successful result. |
| M5-R029         | 05     | Concurrency           | Parallel identical requests                                                                       | One effect                                                         |
| M5-R030         | 05     | Data / state          | Same key different payload                                                                        | Reject                                                             |
| M5-R031         | 05     | Data / state          | Same key different org                                                                            | Separate                                                           |
| M5-R032         | 05     | Data / state          | New key same resource                                                                             | Resource identity policy                                           |
| M5-R033         | 05     | Data / state          | Replay after revocation                                                                           | No protected disclosure.                                           |
| M5-R034         | 06     | Happy                 | Valid supported typed record; valid input                                                         | Execute main flow; confirm actual authorized outcome.              |
| M5-R035         | 06     | Alternate             | Optional data absent: profile policy; supported categories mapped separately.                     | Apply alternate branch; no unintended effect.                      |
| M5-R036         | 06     | Negative / failure    | Missing mapper, incompatible value, bad reference: no invalid publication.                        | Reject or recover without unauthorized or false successful result. |
| M5-R037         | 06     | Data / state          | BP both components                                                                                | Preserved                                                          |
| M5-R038         | 06     | Security / permission | Prescription vs self-report                                                                       | Distinct                                                           |
| M5-R039         | 06     | Data / state          | CNIC in raw JSON                                                                                  | Protected                                                          |
| M5-R040         | 06     | Data / state          | Consent mapper                                                                                    | No authority bypass.                                               |
| M5-R041         | 07     | Happy                 | Validated authorized resource; valid input                                                        | Execute main flow; confirm actual authorized outcome.              |
| M5-R042         | 07     | Alternate             | Extensions not in typed model: approved preservation; optional encounter.                         | Apply alternate branch; no unintended effect.                      |
| M5-R043         | 07     | Negative / failure    | Incompatible meaning, unrelated patient or unsupported value: explicit failure.                   | Reject or recover without unauthorized or false successful result. |
| M5-R044         | 07     | Data / state          | Historical event date                                                                             | Preserved                                                          |
| M5-R045         | 07     | Data / state          | Unit conversion                                                                                   | No distortion                                                      |
| M5-R046         | 07     | Data / state          | Additional patient info                                                                           | No unauthorized retention.                                         |
| M5-R047         | 08     | Happy                 | Validated mapped authorized request; valid input                                                  | Execute main flow; confirm actual authorized outcome.              |
| M5-R048         | 08     | Alternate             | Recognized existing source resource: approved update policy.                                      | Apply alternate branch; no unintended effect.                      |
| M5-R049         | 08     | Negative / failure    | Consent changes, typed/FHIR/request/audit write fails: rollback/recovery.                         | Reject or recover without unauthorized or false successful result. |
| M5-R050         | 08     | Failure / recovery    | FHIR write fails after typed write                                                                | No inconsistent success                                            |
| M5-R051         | 08     | Failure / recovery    | Outcome write fails                                                                               | No duplicate retry                                                 |
| M5-R052         | 08     | Data / state          | MPI changes mid-import                                                                            | Correct identity.                                                  |
| M5-R053         | 09     | Happy                 | Supported resource association; valid input                                                       | Execute main flow; confirm actual authorized outcome.              |
| M5-R054         | 09     | Alternate             | Identical recognized resource: duplicate policy; correction: approved new version.                | Apply alternate branch; no unintended effect.                      |
| M5-R055         | 09     | Negative / failure    | Collision, stale update, unauthorized overwrite: reject.                                          | Reject or recover without unauthorized or false successful result. |
| M5-R056         | 09     | Data / state          | Same resource ID different hospitals                                                              | Distinct                                                           |
| M5-R057         | 09     | Concurrency           | Parallel conflicting update                                                                       | No inconsistent overwrite                                          |
| M5-R058         | 09     | Data / state          | Old version                                                                                       | Policy TBD.                                                        |
| M5-R059         | 10     | Happy                 | Authenticated canonical patient; valid input                                                      | Execute main flow; confirm actual authorized outcome.              |
| M5-R060         | 10     | Alternate             | Empty PHR: approved minimal export; mixed sources preserve provenance.                            | Apply alternate branch; no unintended effect.                      |
| M5-R061         | 10     | Negative / failure    | Unauthorized subject, stale resource, invalid bundle or generation failure: no misleading export. | Reject or recover without unauthorized or false successful result. |
| M5-R062         | 10     | Security / permission | Another patient ID                                                                                | Denied                                                             |
| M5-R063         | 10     | Data / state          | Nested restricted reference                                                                       | No leak                                                            |
| M5-R064         | 10     | Data / state          | Withdrawal during generation                                                                      | No unauthorized output                                             |
| M5-R065         | 10     | Boundary / negative   | Missing resource                                                                                  | Explicit failure.                                                  |
| M5-R066         | 11     | Happy                 | Authorized typed update; valid input                                                              | Execute main flow; confirm actual authorized outcome.              |
| M5-R067         | 11     | Alternate             | Patient correction or provider authorized amendment.                                              | Apply alternate branch; no unintended effect.                      |
| M5-R068         | 11     | Negative / failure    | Missing association, stale version, failed sync: explicit recovery.                               | Reject or recover without unauthorized or false successful result. |
| M5-R069         | 11     | Data / state          | Corrected reading                                                                                 | Current export                                                     |
| M5-R070         | 11     | Data / state          | Inactivated record                                                                                | Approved status                                                    |
| M5-R071         | 11     | Failure / recovery    | Repository failure                                                                                | No stale representation asserted current.                          |
| M5-R072         | 12     | Happy                 | Authorized merge/undo/move; valid input                                                           | Execute main flow; confirm actual authorized outcome.              |
| M5-R073         | 12     | Alternate             | Merge, reversal, individual record move.                                                          | Apply alternate branch; no unintended effect.                      |
| M5-R074         | 12     | Negative / failure    | Invalid references or partial correction: rollback/recover.                                       | Reject or recover without unauthorized or false successful result. |
| M5-R075         | 12     | Security / permission | Old patient export after move                                                                     | Denied                                                             |
| M5-R076         | 12     | Data / state          | Encounter links                                                                                   | Consistent                                                         |
| M5-R077         | 12     | Data / state          | Undo                                                                                              | Exact restored associations.                                       |
| M5-R078         | 13     | Happy                 | Import/export attempt; valid input                                                                | Execute main flow; confirm actual authorized outcome.              |
| M5-R079         | 13     | Alternate             | Denied import audited; identical replay no duplicate clinical event.                              | Apply alternate branch; no unintended effect.                      |
| M5-R080         | 13     | Negative / failure    | Audit or notification failure: apply approved recovery.                                           | Reject or recover without unauthorized or false successful result. |
| M5-R081         | 13     | Failure / recovery    | Import rollback                                                                                   | No success audit                                                   |
| M5-R082         | 13     | Failure / recovery    | Notification fails                                                                                | Do not reimport                                                    |
| M5-R083         | 13     | Data / state          | Message content                                                                                   | Minimal protected data.                                            |
| M5-R084         | 14     | Happy                 | Uncertain prior request; valid input                                                              | Execute main flow; confirm actual authorized outcome.              |
| M5-R085         | 14     | Alternate             | Rollback retry; committed response lost; unknown processing wait/reconcile under policy.          | Apply alternate branch; no unintended effect.                      |
| M5-R086         | 14     | Negative / failure    | Changed request, revoked client or missing outcome: reject/recover.                               | Reject or recover without unauthorized or false successful result. |
| M5-R087         | 14     | Failure / recovery    | Restart after commit                                                                              | Prior result                                                       |
| M5-R088         | 14     | Failure / recovery    | Database timeout                                                                                  | No partial record                                                  |
| M5-R089         | 14     | Failure / recovery    | Hospital outage                                                                                   | Independent PHR continues.                                         |

## 5\. State and data checks

**Logical states and valid / invalid transitions:** Request received → processing → committed/rejected/failed; ambiguous identity review policy TBD; committed identical replay no new effect; changed replay invalid; resource create/update/version policy TBD; rollback or explicit recovery.

Physical enum values, transitions and API contracts must be verified against actual Prisma schema and code. Invalid transitions are rejected; undefined ones are blocked.

| **Field / group**                                                         | **Validation and boundary coverage**                                                                                       |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Client ID/secret/scope/org/status                                         | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| request key and payload comparison                                        | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| resourceType, resource ID, version, subject/encounter/source, JSONB, time | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| codes and UCUM units                                                      | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| profile-specific elements and Bundle references                           | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| requiredness depends on resource.                                         | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |

## 6\. Non-functional scenarios

| **NFR** | **Verification / target from V6**                                             |
| ------- | ----------------------------------------------------------------------------- |
| NFR-01  | Inspect endpoint configuration and reject plaintext requests                  |
| NFR-02  | Inspect data inventory against API and UI fields                              |
| NFR-03  | Inspect database, object storage, backup settings and key access              |
| NFR-04  | Run role/tenant/scope tests including service identities                      |
| NFR-05  | Normal and privileged app-role write/delete tests fail                        |
| NFR-06  | Validate representative export/import fixtures                                |
| NFR-07  | Inspect mapped code system and version; unknown code handled explicitly       |
| NFR-09  | Simulate external outage; PHR reads and manual entry still work               |
| NFR-10  | Inspect module boundaries and automated dependency checks                     |
| NFR-12  | Contract regression tests for existing version                                |
| NFR-17  | Perform restore drill; verify record integrity; target pending                |
| NFR-18  | Inspect backup schedule and simulate restore; target pending                  |
| NFR-19  | Scan repository/build; inspect secret store and rotation                      |
| NFR-22  | Demonstrate new tenant with isolated data                                     |
| NFR-23  | Security report and signed exception record; no clinical release on exception |
| NFR-28  | Inspect stored values and logs; secret key excluded from database and client  |

Module-specific latency, query and capacity targets not given in the SRS must be approved. No performance claim is made.

## 7\. Traceability matrix

| **Requirement** | **Use case(s)**                        | **Scenario range(s)**                              |
| --------------- | -------------------------------------- | -------------------------------------------------- |
| FR-034          | UC-M5-06, UC-M5-10, UC-M5-11, UC-M5-12 | M5-R034–040; M5-R059–065; M5-R066–071; M5-R072–077 |
| FR-087          | UC-M5-02, UC-M5-07, UC-M5-08, UC-M5-09 | M5-R007–013; M5-R041–046; M5-R047–052; M5-R053–058 |
| FR-088          | UC-M5-02, UC-M5-04, UC-M5-07, UC-M5-08 | M5-R007–013; M5-R020–025; M5-R041–046; M5-R047–052 |
| FR-089          | UC-M5-01                               | M5-R001–006                                        |
| FR-113          | UC-M5-05, UC-M5-08, UC-M5-14           | M5-R026–033; M5-R047–052; M5-R084–089              |

Cross-module links: FR-035, FR-037, FR-061, FR-062, FR-090, FR-105, FR-110, FR-111, FR-112, FR-160. Primary ownership remains with the SRS module. Review all proposed workflows for a dedicated FR if not explicitly established.

## 8\. Open questions / gaps / risks

| **Decision ID** | **Decision or unresolved risk**                                           | **Status** |
| --------------- | ------------------------------------------------------------------------- | ---------- |
| M5-G01          | Exact R4 profiles, resource operations and Bundle types/atomicity         | Open       |
| M5-G02          | Terminology and medication mappings                                       | Open       |
| M5-G03          | Extensions/source JSON privacy                                            | Open       |
| M5-G04          | External reference policy                                                 | Open       |
| M5-G05          | Resource namespace/version history/updates                                | Open       |
| M5-G06          | Key requiredness, format, retention, equivalence and in-progress recovery | Open       |
| M5-G07          | New or ambiguous patient import                                           | Open       |
| M5-G08          | Consent write boundary                                                    | Open       |
| M5-G09          | Export scope and empty behavior                                           | Open       |
| M5-G10          | Error format                                                              | Open       |
| M5-G11          | Notification policy                                                       | Open       |
| M5-G12          | Size/rate/performance limits                                              | Open       |
| M5-G13          | FHIR consistency after correction.                                        | Open       |

Critical risks are wrong clinical ownership, privacy exposure, invalid eligibility, duplicated or partially committed operations and loss of provenance. All relevant policy decisions require approval before related acceptance tests can pass.

## 9\. Self-review and acceptance

| **Review criterion**         | **Disposition**                                                        |
| ---------------------------- | ---------------------------------------------------------------------- |
| Direct requirements mapped   | 5/5 mapped; verify approved baseline.                                  |
| Use cases and paths          | 14 cases; 89 grouped scenario rows plus shared families.               |
| Fields / roles / transitions | Design-level coverage; expand fixtures against final schemas and RBAC. |
| Cross-module dependencies    | Listed; test real integrations.                                        |
| Policy gaps                  | Open; no invented acceptance results.                                  |
| Execution                    | Not run; no repository, schema, deployment or test verification.       |

Acceptance: approved scope and decisions; all direct requirement scenarios and relevant shared families pass with recorded evidence; no release-blocking defects; dependent workflows verified on synthetic staging.

# M6 — Clinical Documents

FYP-I | 3 direct baseline requirements | 11 use cases | Team review / Not run

## 1\. Module summary

**Purpose and scope:** Secure clinical report and prescription capture/upload, protected retrieval, metadata, removal and recovery.

**Actors:** Patient; clinical staff; authorized practitioner; storage/document service; MPI

**Dependencies:** M1–M5; M8; M9; M18 future OCR

**Inputs / outputs:** Inputs are the authenticated actor, approved request fields and applicable existing records; outputs are the committed domain result, permitted view, or explicit denial/error. Specific data and outcomes are defined in the use cases and field checks.

**Out of scope:** Later-phase functionality and unapproved business-policy changes. This chapter does not establish clinical, retention or operational policies that the source has not approved.

### Baseline requirements

| **Requirement** | **Exact V6 draft requirement**                                                                                                   | **Acceptance criterion**                                                           |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| FR-025          | The system shall allow a patient to upload a laboratory report in an approved file format.                                       | Approved file stored; rejected file inaccessible.                                  |
| FR-026          | The system shall allow a patient to capture or upload a prescription image or document.                                          | Camera/gallery or file upload produces document entry.                             |
| FR-086          | The system shall allow authorized organization clinical staff to upload patient documents under a valid ingestion authorization. | Valid file linked to correct patient and organization; unauthorized upload denied. |

### Core business rules

**BR-M6-01** Validate before publication.

**BR-M6-02** Protected object storage with metadata/key in database.

**BR-M6-03** Backend consent-checked serving.

**BR-M6-04** File ID/key is not authorization.

**BR-M6-05** Preserve source/uploader.

**BR-M6-06** No incomplete published document.

**BR-M6-07** Separate read/write/delete.

**BR-M6-08** P1 upload only, no OCR.

**BR-M6-09** Repeat-safe submission..

## 2\. Use case list

| **UC ID** | **Use case**                                    | **Primary actor**        | **Priority** |
| --------- | ----------------------------------------------- | ------------------------ | ------------ |
| UC-M6-01  | Upload laboratory report                        | Patient                  | High         |
| UC-M6-02  | Capture or upload prescription                  | Patient                  | High         |
| UC-M6-03  | Upload institutional patient document           | Clinical staff           | High         |
| UC-M6-04  | Validate clinical file and metadata             | System                   | High         |
| UC-M6-05  | Store file and publish metadata                 | System                   | High         |
| UC-M6-06  | List authorized clinical documents              | Patient/recipient        | High         |
| UC-M6-07  | View or retrieve protected document             | Patient/recipient        | High         |
| UC-M6-08  | Enforce document-access revocation              | System                   | High         |
| UC-M6-09  | Remove eligible document (policy pending)       | Patient/authorized actor | High         |
| UC-M6-10  | Recover interrupted or duplicate upload         | System                   | High         |
| UC-M6-11  | Synchronize documents after identity correction | MPI service              | High         |

## 3\. Detailed use cases

### UC-M6-01 — Upload laboratory report

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Upload laboratory report when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authenticated own PHR.

**Main flow:** 1. Select file and metadata. 2. validate. 3. resolve owner. 4. check request key. 5. store and publish. 6. refresh authorized views.

**Alternate flows (branch on stated condition):** Cancel or select another file; retry prior result.

**Exception / error flows:** Invalid type/size, network or metadata failure: no partial published report.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Invalid type/size, network or metadata failure: no partial published report.

**Business rules:** M6 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-025 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M6-02 — Capture or upload prescription

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Capture or upload prescription when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authenticated patient.

**Main flow:** 1. Select camera/gallery/file. 2. capture or choose. 3. validate. 4. store with correct type and owner. 5. display.

**Alternate flows (branch on stated condition):** Camera unavailable: supported alternative; retake/cancel.

**Exception / error flows:** Permission denied, corrupted image, storage failure: no false success.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Permission denied, corrupted image, storage failure: no false success.

**Business rules:** M6 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-026 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M6-03 — Upload institutional patient document

**Primary actor:** Clinical staff. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Upload institutional patient document when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Active membership and submission grant.

**Main flow:** 1. Resolve trusted org/staff/patient. 2. check consent. 3. validate file and encounter. 4. persist source metadata. 5. confirm.

**Alternate flows (branch on stated condition):** Standalone document where permitted; existing encounter.

**Exception / error flows:** Wrong patient/encounter, revoked membership or consent: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Wrong patient/encounter, revoked membership or consent: deny.

**Business rules:** M6 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-086 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M6-04 — Validate clinical file and metadata

**Primary actor:** System. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Validate clinical file and metadata when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authorized candidate.

**Main flow:** 1. Check file presence, actual format, MIME, size, metadata and approved malicious-file mechanism. 2. accept/reject/quarantine.

**Alternate flows (branch on stated condition):** Suspicious =\> quarantine per policy; optional metadata absent.

**Exception / error flows:** Corrupt, malicious, oversized or required validator unavailable: no publication.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Corrupt, malicious, oversized or required validator unavailable: no publication.

**Business rules:** M6 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-025, FR-026, FR-086 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M6-05 — Store file and publish metadata

**Primary actor:** System. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Store file and publish metadata when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Validated file.

**Main flow:** 1. Generate controlled key. 2. privately store complete object. 3. confirm integrity. 4. persist metadata/outcome/audit. 5. publish.

**Alternate flows (branch on stated condition):** Recover already committed request; controlled storage retry.

**Exception / error flows:** Object or DB failure: no inconsistent available entry.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Object or DB failure: no inconsistent available entry.

**Business rules:** M6 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-025, FR-026, FR-086 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M6-06 — List authorized clinical documents

**Primary actor:** Patient/recipient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** List authorized clinical documents when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Current read scope.

**Main flow:** 1. Resolve patient. 2. authorize. 3. retrieve available permitted metadata. 4. order and display source. 5. allow selection.

**Alternate flows (branch on stated condition):** No documents; scope excludes categories.

**Exception / error flows:** Unauthorized or failed query: no false empty/disclosure.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unauthorized or failed query: no false empty/disclosure.

**Business rules:** M6 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-025, FR-026 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M6-07 — View or retrieve protected document

**Primary actor:** Patient/recipient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** View or retrieve protected document when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Available document and read authorization.

**Main flow:** 1. Authenticate. 2. resolve document and current ownership. 3. check consent. 4. retrieve via backend. 5. recheck disclosure. 6. serve and audit.

**Alternate flows (branch on stated condition):** Supported image/PDF viewer; retry interruption.

**Exception / error flows:** Missing/corrupt object, revoked consent or storage outage: safe error.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Missing/corrupt object, revoked consent or storage outage: safe error.

**Business rules:** M6 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-025, FR-026, FR-086 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M6-08 — Enforce document-access revocation

**Primary actor:** System. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Enforce document-access revocation when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** M2 grant revoked or expired.

**Main flow:** 1. Identify affected access. 2. invalidate applicable cached authorization. 3. stop further affected disclosure. 4. audit.

**Alternate flows (branch on stated condition):** Previously delivered bytes cannot be recalled; other valid grants evaluated.

**Exception / error flows:** Old URLs, stream/cache failures: no stale bypass.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Old URLs, stream/cache failures: no stale bypass.

**Business rules:** M6 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-032, FR-127, FR-160 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M6-09 — Remove eligible document (policy pending)

**Primary actor:** Patient/authorized actor. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Remove eligible document (policy pending) when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Eligible document and removal authority.

**Main flow:** 1. Validate ownership, source and retention. 2. confirm. 3. apply approved removal. 4. synchronize references and audit.

**Alternate flows (branch on stated condition):** Cancel; retention blocks direct deletion =\> M2 request.

**Exception / error flows:** Unauthorized removal or storage/DB failure: no false success.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unauthorized removal or storage/DB failure: no false success.

**Business rules:** M6 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-153 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M6-10 — Recover interrupted or duplicate upload

**Primary actor:** System. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Recover interrupted or duplicate upload when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Prior uncertain request.

**Main flow:** 1. Authenticate. 2. compare request. 3. determine commit. 4. return prior result or retry. 5. reconcile orphan/missing object.

**Alternate flows (branch on stated condition):** Response lost after commit; rollback retry.

**Exception / error flows:** Changed file same key, revoked consent or cleanup failure: safe conflict/recovery.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Changed file same key, revoked consent or cleanup failure: safe conflict/recovery.

**Business rules:** M6 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-025, FR-026, FR-086 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M6-11 — Synchronize documents after identity correction

**Primary actor:** MPI service. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Synchronize documents after identity correction when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authorized M3 change.

**Main flow:** 1. Identify document and dependencies. 2. update ownership and applicable references. 3. preserve source. 4. recheck authorization.

**Alternate flows (branch on stated condition):** Merge, undo, move.

**Exception / error flows:** Invalid destination, encounter mismatch or partial failure: rollback/recovery.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Invalid destination, encounter mismatch or partial failure: rollback/recovery.

**Business rules:** M6 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-062, FR-111, FR-112 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

## 4\. Scenario matrix

IDs Rxxx are consolidation-specific. Grouped conditions should be executed as separate fixtures; shared test families U01–U14 apply independently. Any expected result dependent on an undefined policy is Blocked until approved.

| **Scenario ID** | **UC** | **Category**          | **Input / condition**                                                              | **Expected result**                                                |
| --------------- | ------ | --------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| M6-R001         | 01     | Happy                 | Authenticated own PHR; valid input                                                 | Execute main flow; confirm actual authorized outcome.              |
| M6-R002         | 01     | Alternate             | Cancel or select another file; retry prior result.                                 | Apply alternate branch; no unintended effect.                      |
| M6-R003         | 01     | Negative / failure    | Invalid type/size, network or metadata failure: no partial published report.       | Reject or recover without unauthorized or false successful result. |
| M6-R004         | 01     | Boundary / negative   | Empty file                                                                         | Rejected                                                           |
| M6-R005         | 01     | Security / permission | Other patient ID                                                                   | Denied                                                             |
| M6-R006         | 01     | Concurrency           | Double-click                                                                       | No duplicate                                                       |
| M6-R007         | 01     | Data / state          | Historical report date                                                             | Preserved under policy.                                            |
| M6-R008         | 02     | Happy                 | Authenticated patient; valid input                                                 | Execute main flow; confirm actual authorized outcome.              |
| M6-R009         | 02     | Alternate             | Camera unavailable: supported alternative; retake/cancel.                          | Apply alternate branch; no unintended effect.                      |
| M6-R010         | 02     | Negative / failure    | Permission denied, corrupted image, storage failure: no false success.             | Reject or recover without unauthorized or false successful result. |
| M6-R011         | 02     | Data / state          | Camera denied                                                                      | Clear feedback                                                     |
| M6-R012         | 02     | Data / state          | Retake                                                                             | Only selected file                                                 |
| M6-R013         | 02     | Data / state          | Prescription text                                                                  | No P1 automatic OCR.                                               |
| M6-R014         | 03     | Happy                 | Active membership and submission grant; valid input                                | Execute main flow; confirm actual authorized outcome.              |
| M6-R015         | 03     | Alternate             | Standalone document where permitted; existing encounter.                           | Apply alternate branch; no unintended effect.                      |
| M6-R016         | 03     | Negative / failure    | Wrong patient/encounter, revoked membership or consent: deny.                      | Reject or recover without unauthorized or false successful result. |
| M6-R017         | 03     | Data / state          | Read-only grant                                                                    | Denied                                                             |
| M6-R018         | 03     | Data / state          | Spoof source                                                                       | Trusted server attribution                                         |
| M6-R019         | 03     | Data / state          | Revocation during upload                                                           | M2 boundary.                                                       |
| M6-R020         | 04     | Happy                 | Authorized candidate; valid input                                                  | Execute main flow; confirm actual authorized outcome.              |
| M6-R021         | 04     | Alternate             | Suspicious =\> quarantine per policy; optional metadata absent.                    | Apply alternate branch; no unintended effect.                      |
| M6-R022         | 04     | Negative / failure    | Corrupt, malicious, oversized or required validator unavailable: no publication.   | Reject or recover without unauthorized or false successful result. |
| M6-R023         | 04     | Data / state          | Disguised executable                                                               | Reject/quarantine                                                  |
| M6-R024         | 04     | Boundary / negative   | Zero bytes and size boundary                                                       | Enforced                                                           |
| M6-R025         | 04     | Data / state          | Filename traversal                                                                 | No path control                                                    |
| M6-R026         | 04     | Data / state          | Encrypted PDF                                                                      | Policy TBD.                                                        |
| M6-R027         | 05     | Happy                 | Validated file; valid input                                                        | Execute main flow; confirm actual authorized outcome.              |
| M6-R028         | 05     | Alternate             | Recover already committed request; controlled storage retry.                       | Apply alternate branch; no unintended effect.                      |
| M6-R029         | 05     | Negative / failure    | Object or DB failure: no inconsistent available entry.                             | Reject or recover without unauthorized or false successful result. |
| M6-R030         | 05     | Failure / recovery    | File stored DB fails                                                               | Private orphan reconcile                                           |
| M6-R031         | 05     | Data / state          | DB row without file                                                                | Not available                                                      |
| M6-R032         | 05     | Data / state          | Same filename                                                                      | No overwrite                                                       |
| M6-R033         | 05     | Data / state          | Key collision                                                                      | No loss.                                                           |
| M6-R034         | 06     | Happy                 | Current read scope; valid input                                                    | Execute main flow; confirm actual authorized outcome.              |
| M6-R035         | 06     | Alternate             | No documents; scope excludes categories.                                           | Apply alternate branch; no unintended effect.                      |
| M6-R036         | 06     | Negative / failure    | Unauthorized or failed query: no false empty/disclosure.                           | Reject or recover without unauthorized or false successful result. |
| M6-R037         | 06     | Data / state          | Pending/rejected files                                                             | Excluded                                                           |
| M6-R038         | 06     | Security / permission | Other patient                                                                      | Denied                                                             |
| M6-R039         | 06     | Data / state          | Mixed sources                                                                      | Distinguished.                                                     |
| M6-R040         | 07     | Happy                 | Available document and read authorization; valid input                             | Execute main flow; confirm actual authorized outcome.              |
| M6-R041         | 07     | Alternate             | Supported image/PDF viewer; retry interruption.                                    | Apply alternate branch; no unintended effect.                      |
| M6-R042         | 07     | Negative / failure    | Missing/corrupt object, revoked consent or storage outage: safe error.             | Reject or recover without unauthorized or false successful result. |
| M6-R043         | 07     | Data / state          | Guess ID                                                                           | Denied                                                             |
| M6-R044         | 07     | Security / permission | Direct object URL                                                                  | No bypass                                                          |
| M6-R045         | 07     | Data / state          | Write-only grant                                                                   | No read                                                            |
| M6-R046         | 07     | Data / state          | Multi-page                                                                         | Complete rendering.                                                |
| M6-R047         | 08     | Happy                 | M2 grant revoked or expired; valid input                                           | Execute main flow; confirm actual authorized outcome.              |
| M6-R048         | 08     | Alternate             | Previously delivered bytes cannot be recalled; other valid grants evaluated.       | Apply alternate branch; no unintended effect.                      |
| M6-R049         | 08     | Negative / failure    | Old URLs, stream/cache failures: no stale bypass.                                  | Reject or recover without unauthorized or false successful result. |
| M6-R050         | 08     | Data / state          | Withdrawal during stream                                                           | Stop further affected output                                       |
| M6-R051         | 08     | Data / state          | Old link                                                                           | Denied                                                             |
| M6-R052         | 08     | Failure / recovery    | Cache failure                                                                      | No bypass.                                                         |
| M6-R053         | 09     | Happy                 | Eligible document and removal authority; valid input                               | Execute main flow; confirm actual authorized outcome.              |
| M6-R054         | 09     | Alternate             | Cancel; retention blocks direct deletion =\> M2 request.                           | Apply alternate branch; no unintended effect.                      |
| M6-R055         | 09     | Negative / failure    | Unauthorized removal or storage/DB failure: no false success.                      | Reject or recover without unauthorized or false successful result. |
| M6-R056         | 09     | Data / state          | Provider original                                                                  | No unauthorized permanent deletion                                 |
| M6-R057         | 09     | Data / state          | Read consent                                                                       | No delete right                                                    |
| M6-R058         | 09     | Concurrency           | Concurrent view/remove                                                             | Approved boundary                                                  |
| M6-R059         | 09     | Data / state          | Repeated remove                                                                    | No extra effect.                                                   |
| M6-R060         | 10     | Happy                 | Prior uncertain request; valid input                                               | Execute main flow; confirm actual authorized outcome.              |
| M6-R061         | 10     | Alternate             | Response lost after commit; rollback retry.                                        | Apply alternate branch; no unintended effect.                      |
| M6-R062         | 10     | Negative / failure    | Changed file same key, revoked consent or cleanup failure: safe conflict/recovery. | Reject or recover without unauthorized or false successful result. |
| M6-R063         | 10     | Concurrency           | Concurrent identical uploads                                                       | One effect                                                         |
| M6-R064         | 10     | Concurrency           | Cleanup overlaps retry                                                             | Do not delete valid object                                         |
| M6-R065         | 10     | Boundary / negative   | Missing object                                                                     | Controlled unavailable state.                                      |
| M6-R066         | 11     | Happy                 | Authorized M3 change; valid input                                                  | Execute main flow; confirm actual authorized outcome.              |
| M6-R067         | 11     | Alternate             | Merge, undo, move.                                                                 | Apply alternate branch; no unintended effect.                      |
| M6-R068         | 11     | Negative / failure    | Invalid destination, encounter mismatch or partial failure: rollback/recovery.     | Reject or recover without unauthorized or false successful result. |
| M6-R069         | 11     | Security / permission | Old owner                                                                          | Denied                                                             |
| M6-R070         | 11     | Data / state          | FHIR/Book of Life                                                                  | Correct associations                                               |
| M6-R071         | 11     | Data / state          | Existing consent                                                                   | No automatic transfer.                                             |

## 5\. State and data checks

**Logical states and valid / invalid transitions:** Selected → validating → uploading → metadata persistence → available; rejected/quarantined/failed/recovery required; removed only under approved retention; no access to pending or quarantined file.

Physical enum values, transitions and API contracts must be verified against actual Prisma schema and code. Invalid transitions are rejected; undefined ones are blocked.

| **Field / group**                                                     | **Validation and boundary coverage**                                                                                       |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Document ID/patient/encounter/type/file key/uploader/upload timestamp | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| trusted org                                                           | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| file actual type, MIME, extension, size, integrity, name              | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| optional title/date/description/checksum                              | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| request key                                                           | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| removal status/reason TBD.                                            | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |

## 6\. Non-functional scenarios

| **NFR** | **Verification / target from V6**                                             |
| ------- | ----------------------------------------------------------------------------- |
| NFR-01  | Inspect endpoint configuration and reject plaintext requests                  |
| NFR-02  | Inspect data inventory against API and UI fields                              |
| NFR-03  | Inspect database, object storage, backup settings and key access              |
| NFR-04  | Run role/tenant/scope tests including service identities                      |
| NFR-05  | Normal and privileged app-role write/delete tests fail                        |
| NFR-09  | Simulate external outage; PHR reads and manual entry still work               |
| NFR-10  | Inspect module boundaries and automated dependency checks                     |
| NFR-11  | Review screen fixtures for each supported form; no clipped text               |
| NFR-12  | Contract regression tests for existing version                                |
| NFR-17  | Perform restore drill; verify record integrity; target pending                |
| NFR-18  | Inspect backup schedule and simulate restore; target pending                  |
| NFR-19  | Scan repository/build; inspect secret store and rotation                      |
| NFR-22  | Demonstrate new tenant with isolated data                                     |
| NFR-23  | Security report and signed exception record; no clinical release on exception |
| NFR-30  | Unsupported, oversized and malicious fixture rejected or quarantined          |

Module-specific latency, query and capacity targets not given in the SRS must be approved. No performance claim is made.

## 7\. Traceability matrix

| **Requirement** | **Use case(s)**                                            | **Scenario range(s)**                                                        |
| --------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------- |
| FR-025          | UC-M6-01, UC-M6-04, UC-M6-05, UC-M6-06, UC-M6-07, UC-M6-10 | M6-R001–007; M6-R020–026; M6-R027–033; M6-R034–039; M6-R040–046; M6-R060–065 |
| FR-026          | UC-M6-02, UC-M6-04, UC-M6-05, UC-M6-06, UC-M6-07, UC-M6-10 | M6-R008–013; M6-R020–026; M6-R027–033; M6-R034–039; M6-R040–046; M6-R060–065 |
| FR-086          | UC-M6-03, UC-M6-04, UC-M6-05, UC-M6-07, UC-M6-10           | M6-R014–019; M6-R020–026; M6-R027–033; M6-R040–046; M6-R060–065              |

Cross-module links: FR-032, FR-062, FR-111, FR-112, FR-127, FR-153, FR-160. Primary ownership remains with the SRS module. Review all proposed workflows for a dedicated FR if not explicitly established.

## 8\. Open questions / gaps / risks

| **Decision ID** | **Decision or unresolved risk**                                | **Status** |
| --------------- | -------------------------------------------------------------- | ---------- |
| M6-G01          | File allowlists/size/page/image limits and malicious detection | Open       |
| M6-G02          | Password-protected files                                       | Open       |
| M6-G03          | Camera quality/cropping                                        | Open       |
| M6-G04          | Report date and categories                                     | Open       |
| M6-G05          | Conflicting patient details inside document                    | Open       |
| M6-G06          | Staff permissions and consent granularity                      | Open       |
| M6-G07          | Storage provider and private config                            | Open       |
| M6-G08          | Object/metadata consistency                                    | Open       |
| M6-G09          | Abandoned upload cleanup                                       | Open       |
| M6-G10          | Key/content duplicate rules                                    | Open       |
| M6-G11          | Metadata replacement                                           | Open       |
| M6-G12          | Deletion/retention                                             | Open       |
| M6-G13          | Cache/stream revocation                                        | Open       |
| M6-G14          | Viewer/download                                                | Open       |
| M6-G15          | FHIR DocumentReference                                         | Open       |
| M6-G16          | Coordinated backup and notification.                           | Open       |

Critical risks are wrong clinical ownership, privacy exposure, invalid eligibility, duplicated or partially committed operations and loss of provenance. All relevant policy decisions require approval before related acceptance tests can pass.

## 9\. Self-review and acceptance

| **Review criterion**         | **Disposition**                                                        |
| ---------------------------- | ---------------------------------------------------------------------- |
| Direct requirements mapped   | 3/3 mapped; verify approved baseline.                                  |
| Use cases and paths          | 11 cases; 71 grouped scenario rows plus shared families.               |
| Fields / roles / transitions | Design-level coverage; expand fixtures against final schemas and RBAC. |
| Cross-module dependencies    | Listed; test real integrations.                                        |
| Policy gaps                  | Open; no invented acceptance results.                                  |
| Execution                    | Not run; no repository, schema, deployment or test verification.       |

Acceptance: approved scope and decisions; all direct requirement scenarios and relevant shared families pass with recorded evidence; no release-blocking defects; dependent workflows verified on synthetic staging.

# M7 — Appointments

FYP-I | 8 direct baseline requirements | 16 use cases | Team review / Not run

## 1\. Module summary

**Purpose and scope:** Professional directory and role-specific availability, atomic booking, appointment views, cancellation and completion.

**Actors:** Patient; practitioner; organization; appointment service

**Dependencies:** M1 eligibility; M2; M3; M4; M5; M8; M9

**Inputs / outputs:** Inputs are the authenticated actor, approved request fields and applicable existing records; outputs are the committed domain result, permitted view, or explicit denial/error. Specific data and outcomes are defined in the use cases and field checks.

**Out of scope:** Later-phase functionality and unapproved business-policy changes. This chapter does not establish clinical, retention or operational policies that the source has not approved.

### Baseline requirements

| **Requirement** | **Exact V6 draft requirement**                                                                                                | **Acceptance criterion**                                                           |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| FR-054          | The system shall allow a patient to view a currently approved professional's public profile.                                  | Approved profile visible; suspended profile unavailable.                           |
| FR-055          | The system shall allow a patient to browse the directory of currently approved professionals.                                 | Only active approved providers listed.                                             |
| FR-056          | The system shall allow a patient to reserve an available appointment slot under the applicable clinical routing restrictions. | One of two simultaneous requests succeeds; high-risk route cannot bypass sign-off. |
| FR-070          | The system shall allow a health professional to define available non-overlapping appointment slots.                           | Overlapping slots rejected; valid slots visible for booking.                       |
| FR-072          | The system shall allow a health professional to view their own scheduled appointments.                                        | Only assigned appointments displayed.                                              |
| FR-116          | The system shall allow a patient to cancel an eligible appointment under the configured cancellation policy.                  | Cancellation updates state and releases eligible slot atomically.                  |
| FR-117          | The system shall allow the assigned practitioner to mark an eligible appointment as completed.                                | Only valid state transition succeeds; completion evidence supports later ratings.  |
| FR-171          | The system shall allow the assigned practitioner to cancel an eligible appointment under the configured cancellation policy.  | State and slot updated atomically; patient sees cancellation.                      |

### Core business rules

**BR-M7-01** Only approved active professionals.

**BR-M7-02** Slots non-overlapping.

**BR-M7-03** One exclusive slot one active reservation.

**BR-M7-04** Booking and cancellation atomic.

**BR-M7-05** Current role/tenant eligibility.

**BR-M7-06** Cancellation releases only eligible slot.

**BR-M7-07** No automatic clinical consent or completed encounter.

**BR-M7-08** P2 high-risk routing separate..

## 2\. Use case list

| **UC ID** | **Use case**                                          | **Primary actor**               | **Priority** |
| --------- | ----------------------------------------------------- | ------------------------------- | ------------ |
| UC-M7-01  | Browse practitioner directory                         | Patient                         | High         |
| UC-M7-02  | View professional profile                             | Patient                         | High         |
| UC-M7-03  | Create availability slots                             | Practitioner                    | High         |
| UC-M7-04  | Modify or withdraw availability (proposed)            | Practitioner                    | High         |
| UC-M7-05  | View available appointment slots                      | Patient                         | High         |
| UC-M7-06  | Book appointment                                      | Patient                         | High         |
| UC-M7-07  | View own appointments                                 | Patient                         | High         |
| UC-M7-08  | View assigned appointment schedule                    | Practitioner                    | High         |
| UC-M7-09  | Cancel as patient                                     | Patient                         | High         |
| UC-M7-10  | Cancel as practitioner                                | Practitioner                    | High         |
| UC-M7-11  | Reschedule appointment (proposed)                     | Patient/authorized practitioner | High         |
| UC-M7-12  | Complete appointment                                  | Assigned practitioner           | High         |
| UC-M7-13  | Associate clinical encounter                          | Authorized clinician            | High         |
| UC-M7-14  | Enforce practitioner/organization eligibility changes | System                          | High         |
| UC-M7-15  | Recover interrupted or duplicate booking              | System                          | High         |
| UC-M7-16  | Synchronize appointment references and dependent data | System                          | High         |

## 3\. Detailed use cases

### UC-M7-01 — Browse practitioner directory

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Browse practitioner directory when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Applicable directory access.

**Main flow:** 1. Retrieve current approved active profiles. 2. apply supported search. 3. show eligible roles.

**Alternate flows (branch on stated condition):** No matches; multiple affiliations displayed under policy.

**Exception / error flows:** Stale or failed eligibility: no ineligible results.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Stale or failed eligibility: no ineligible results.

**Business rules:** M7 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-055 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M7-02 — View professional profile

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** View professional profile when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Eligible professional.

**Main flow:** 1. Resolve practitioner. 2. check eligibility. 3. retrieve approved public details and affiliations. 4. display.

**Alternate flows (branch on stated condition):** Independent or several roles; optional info missing.

**Exception / error flows:** Invalid ID, suspended practitioner, private credential request: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Invalid ID, suspended practitioner, private credential request: deny.

**Business rules:** M7 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-054 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M7-03 — Create availability slots

**Primary actor:** Practitioner. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Create availability slots when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Approved eligible role.

**Main flow:** 1. Select role. 2. enter start/end. 3. validate duration/time. 4. check overlap and booking conflicts. 5. persist.

**Alternate flows (branch on stated condition):** Independent or affiliated role; bulk only if approved.

**Exception / error flows:** Past/invalid/overlapping slot or wrong role: reject.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Past/invalid/overlapping slot or wrong role: reject.

**Business rules:** M7 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-070 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M7-04 — Modify or withdraw availability (proposed)

**Primary actor:** Practitioner. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Modify or withdraw availability (proposed) when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Own eligible slot.

**Main flow:** 1. Check ownership and booking. 2. validate change and overlap. 3. persist permitted edit/withdrawal.

**Alternate flows (branch on stated condition):** Booked slot requires approved cancellation/rescheduling.

**Exception / error flows:** Concurrent booking, wrong actor or failed write: preserve consistent state.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Concurrent booking, wrong actor or failed write: preserve consistent state.

**Business rules:** M7 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-070 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M7-05 — View available appointment slots

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** View available appointment slots when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Eligible selected role.

**Main flow:** 1. Check current practitioner/org. 2. retrieve available future eligible slots. 3. display selection.

**Alternate flows (branch on stated condition):** No slots; another affiliation selected.

**Exception / error flows:** Failed retrieval or stale eligibility: no false availability.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Failed retrieval or stale eligibility: no false availability.

**Business rules:** M7 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-056, FR-070 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M7-06 — Book appointment

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Book appointment when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Eligible patient and slot.

**Main flow:** 1. Resolve authenticated patient and trusted slot. 2. revalidate role/time/conflicts. 3. reserve and create atomically. 4. confirm committed result. 5. synchronize views.

**Alternate flows (branch on stated condition):** Slot taken: refresh; identical retry: prior outcome; P2 routing restrictions when applicable.

**Exception / error flows:** Invalid slot, suspension, concurrent booking or transaction failure: reject/rollback.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Invalid slot, suspension, concurrent booking or transaction failure: reject/rollback.

**Business rules:** M7 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-056 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M7-07 — View own appointments

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** View own appointments when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authenticated patient.

**Main flow:** 1. Retrieve own appointments. 2. group/order by approved time/status. 3. show details and permitted actions.

**Alternate flows (branch on stated condition):** Empty list; past/upcoming.

**Exception / error flows:** Wrong owner or failure: deny/error.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Wrong owner or failure: deny/error.

**Business rules:** M7 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-056, FR-116 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M7-08 — View assigned appointment schedule

**Primary actor:** Practitioner. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** View assigned appointment schedule when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Eligible role.

**Main flow:** 1. Resolve practitioner and permitted affiliations. 2. retrieve assigned schedule. 3. display permitted patient information and actions.

**Alternate flows (branch on stated condition):** Select eligible organization; empty schedule.

**Exception / error flows:** Wrong doctor, revoked affiliation or unavailable data: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Wrong doctor, revoked affiliation or unavailable data: deny.

**Business rules:** M7 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-072 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M7-09 — Cancel as patient

**Primary actor:** Patient. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Cancel as patient when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Own eligible appointment.

**Main flow:** 1. Check ownership/state/cutoff. 2. confirm. 3. atomically cancel and release eligible slot. 4. update views.

**Alternate flows (branch on stated condition):** Cancel action abandoned; repeated cancellation resolves prior state.

**Exception / error flows:** Completed/late/unauthorized request or failed transaction: reject.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Completed/late/unauthorized request or failed transaction: reject.

**Business rules:** M7 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-116 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M7-10 — Cancel as practitioner

**Primary actor:** Practitioner. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Cancel as practitioner when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Assigned eligible appointment.

**Main flow:** 1. Check assignment and current role. 2. apply cancellation policy. 3. record reason as required. 4. update appointment and slot atomically.

**Alternate flows (branch on stated condition):** Already cancelled by patient; unavailable practitioner may not reopen slot.

**Exception / error flows:** Wrong doctor, invalid state or failed persistence: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Wrong doctor, invalid state or failed persistence: deny.

**Business rules:** M7 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-171 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M7-11 — Reschedule appointment (proposed)

**Primary actor:** Patient/authorized practitioner. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Reschedule appointment (proposed) when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Eligible original and replacement.

**Main flow:** 1. Verify ownership. 2. select replacement. 3. validate both. 4. atomically reserve replacement and release original. 5. preserve change history.

**Alternate flows (branch on stated condition):** Cancel rescheduling; unavailable replacement: keep original.

**Exception / error flows:** Conflicting operation, invalid original or DB failure: no lost original booking.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Conflicting operation, invalid original or DB failure: no lost original booking.

**Business rules:** M7 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-056, FR-116 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M7-12 — Complete appointment

**Primary actor:** Assigned practitioner. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Complete appointment when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Eligible assigned booking.

**Main flow:** 1. Verify assignment/state and completion criteria. 2. record actual completion. 3. update views/evidence.

**Alternate flows (branch on stated condition):** Already completed: no repeat; encounter association where applicable.

**Exception / error flows:** Cancelled, premature, unauthorized or failed write: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Cancelled, premature, unauthorized or failed write: deny.

**Business rules:** M7 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-117 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M7-13 — Associate clinical encounter

**Primary actor:** Authorized clinician. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Associate clinical encounter when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authorized actual visit.

**Main flow:** 1. Identify appointment. 2. verify patient and practitioner. 3. validate encounter. 4. associate and synchronize.

**Alternate flows (branch on stated condition):** Walk-in without appointment; approved correction.

**Exception / error flows:** Wrong subject/role, cancelled appointment as fabricated visit: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Wrong subject/role, cancelled appointment as fabricated visit: deny.

**Business rules:** M7 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-085, FR-117 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M7-14 — Enforce practitioner/organization eligibility changes

**Primary actor:** System. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Enforce practitioner/organization eligibility changes when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Status or affiliation changes.

**Main flow:** 1. Reassess roles and slots. 2. block new bookings. 3. identify existing confirmed bookings. 4. apply approved resolution.

**Alternate flows (branch on stated condition):** Other role remains eligible; reactivation reassesses old slots.

**Exception / error flows:** Stale eligibility or dependency failure: no unsafe booking.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Stale eligibility or dependency failure: no unsafe booking.

**Business rules:** M7 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-069, FR-083, FR-101, FR-056 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M7-15 — Recover interrupted or duplicate booking

**Primary actor:** System. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Recover interrupted or duplicate booking when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Uncertain operation.

**Main flow:** 1. Authenticate. 2. determine actual committed outcome. 3. verify current permission. 4. return prior result or retry safely. 5. reconcile.

**Alternate flows (branch on stated condition):** Committed response lost or rolled-back operation.

**Exception / error flows:** Changed key/payload, unknown state, unavailable DB: no duplicate effect.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Changed key/payload, unknown state, unavailable DB: no duplicate effect.

**Business rules:** M7 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-056, FR-116, FR-171 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M7-16 — Synchronize appointment references and dependent data

**Primary actor:** System. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Synchronize appointment references and dependent data when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Valid booking or correction.

**Main flow:** 1. Update applicable patient/role/slot relationships and FHIR/encounter references. 2. preserve history. 3. verify authorization.

**Alternate flows (branch on stated condition):** Merge/undo; lifecycle change.

**Exception / error flows:** Dependent sync failure or invalid association: controlled recovery.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Dependent sync failure or invalid association: controlled recovery.

**Business rules:** M7 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-061, FR-111, FR-112, FR-056, FR-117 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

## 4\. Scenario matrix

IDs Rxxx are consolidation-specific. Grouped conditions should be executed as separate fixtures; shared test families U01–U14 apply independently. Any expected result dependent on an undefined policy is Blocked until approved.

| **Scenario ID** | **UC** | **Category**          | **Input / condition**                                                                         | **Expected result**                                                |
| --------------- | ------ | --------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| M7-R001         | 01     | Happy                 | Applicable directory access; valid input                                                      | Execute main flow; confirm actual authorized outcome.              |
| M7-R002         | 01     | Alternate             | No matches; multiple affiliations displayed under policy.                                     | Apply alternate branch; no unintended effect.                      |
| M7-R003         | 01     | Negative / failure    | Stale or failed eligibility: no ineligible results.                                           | Reject or recover without unauthorized or false successful result. |
| M7-R004         | 01     | Data / state          | Pending/rejected/suspended excluded                                                           | Correct listing                                                    |
| M7-R005         | 01     | Data / state          | Filter manipulation                                                                           | No bypass                                                          |
| M7-R006         | 01     | Failure / recovery    | Failure                                                                                       | Not false empty.                                                   |
| M7-R007         | 02     | Happy                 | Eligible professional; valid input                                                            | Execute main flow; confirm actual authorized outcome.              |
| M7-R008         | 02     | Alternate             | Independent or several roles; optional info missing.                                          | Apply alternate branch; no unintended effect.                      |
| M7-R009         | 02     | Negative / failure    | Invalid ID, suspended practitioner, private credential request: deny.                         | Reject or recover without unauthorized or false successful result. |
| M7-R010         | 02     | Security / permission | Private evidence                                                                              | Not exposed                                                        |
| M7-R011         | 02     | Data / state          | Revoked affiliation                                                                           | Unavailable                                                        |
| M7-R012         | 02     | Boundary / negative   | Missing fee                                                                                   | Not fabricated.                                                    |
| M7-R013         | 03     | Happy                 | Approved eligible role; valid input                                                           | Execute main flow; confirm actual authorized outcome.              |
| M7-R014         | 03     | Alternate             | Independent or affiliated role; bulk only if approved.                                        | Apply alternate branch; no unintended effect.                      |
| M7-R015         | 03     | Negative / failure    | Past/invalid/overlapping slot or wrong role: reject.                                          | Reject or recover without unauthorized or false successful result. |
| M7-R016         | 03     | Boundary / negative   | Zero/reversed interval                                                                        | Reject                                                             |
| M7-R017         | 03     | Concurrency           | Partial/contained/identical overlap                                                           | Reject                                                             |
| M7-R018         | 03     | Data / state          | Adjacent                                                                                      | Boundary policy                                                    |
| M7-R019         | 03     | Data / state          | Cross-org same practitioner                                                                   | Proposed conflict check                                            |
| M7-R020         | 03     | Concurrency           | Parallel creation                                                                             | No prohibited overlap.                                             |
| M7-R021         | 04     | Happy                 | Own eligible slot; valid input                                                                | Execute main flow; confirm actual authorized outcome.              |
| M7-R022         | 04     | Alternate             | Booked slot requires approved cancellation/rescheduling.                                      | Apply alternate branch; no unintended effect.                      |
| M7-R023         | 04     | Negative / failure    | Concurrent booking, wrong actor or failed write: preserve consistent state.                   | Reject or recover without unauthorized or false successful result. |
| M7-R024         | 04     | Data / state          | Edit booked time                                                                              | No silent change                                                   |
| M7-R025         | 04     | Data / state          | Booking vs withdrawal                                                                         | One consistent result                                              |
| M7-R026         | 04     | Data / state          | Failed edit                                                                                   | Original preserved.                                                |
| M7-R027         | 05     | Happy                 | Eligible selected role; valid input                                                           | Execute main flow; confirm actual authorized outcome.              |
| M7-R028         | 05     | Alternate             | No slots; another affiliation selected.                                                       | Apply alternate branch; no unintended effect.                      |
| M7-R029         | 05     | Negative / failure    | Failed retrieval or stale eligibility: no false availability.                                 | Reject or recover without unauthorized or false successful result. |
| M7-R030         | 05     | Data / state          | Booked/past slots                                                                             | Excluded                                                           |
| M7-R031         | 05     | Data / state          | Suspended doctor                                                                              | No bookable slot                                                   |
| M7-R032         | 05     | Data / state          | Viewing                                                                                       | Does not reserve.                                                  |
| M7-R033         | 06     | Happy                 | Eligible patient and slot; valid input                                                        | Execute main flow; confirm actual authorized outcome.              |
| M7-R034         | 06     | Alternate             | Slot taken: refresh; identical retry: prior outcome; P2 routing restrictions when applicable. | Apply alternate branch; no unintended effect.                      |
| M7-R035         | 06     | Negative / failure    | Invalid slot, suspension, concurrent booking or transaction failure: reject/rollback.         | Reject or recover without unauthorized or false successful result. |
| M7-R036         | 06     | Concurrency           | Two patients same slot                                                                        | Exactly one succeeds                                               |
| M7-R037         | 06     | Concurrency           | Double-click/two devices                                                                      | One effect                                                         |
| M7-R038         | 06     | Failure / recovery    | Slot update fails                                                                             | No orphan                                                          |
| M7-R039         | 06     | Security / permission | Forged fee/time                                                                               | Trusted values                                                     |
| M7-R040         | 06     | Data / state          | Booking                                                                                       | No clinical access.                                                |
| M7-R041         | 07     | Happy                 | Authenticated patient; valid input                                                            | Execute main flow; confirm actual authorized outcome.              |
| M7-R042         | 07     | Alternate             | Empty list; past/upcoming.                                                                    | Apply alternate branch; no unintended effect.                      |
| M7-R043         | 07     | Negative / failure    | Wrong owner or failure: deny/error.                                                           | Reject or recover without unauthorized or false successful result. |
| M7-R044         | 07     | Security / permission | Another patient ID                                                                            | Denied                                                             |
| M7-R045         | 07     | Data / state          | Cancellation/completion                                                                       | Visible                                                            |
| M7-R046         | 07     | Data / state          | Failed query                                                                                  | Not empty.                                                         |
| M7-R047         | 08     | Happy                 | Eligible role; valid input                                                                    | Execute main flow; confirm actual authorized outcome.              |
| M7-R048         | 08     | Alternate             | Select eligible organization; empty schedule.                                                 | Apply alternate branch; no unintended effect.                      |
| M7-R049         | 08     | Negative / failure    | Wrong doctor, revoked affiliation or unavailable data: deny.                                  | Reject or recover without unauthorized or false successful result. |
| M7-R050         | 08     | Data / state          | Another doctor's booking                                                                      | Denied                                                             |
| M7-R051         | 08     | Data / state          | Cross-tenant data                                                                             | No leak                                                            |
| M7-R052         | 08     | Security / permission | Full PHR without consent                                                                      | Denied.                                                            |
| M7-R053         | 09     | Happy                 | Own eligible appointment; valid input                                                         | Execute main flow; confirm actual authorized outcome.              |
| M7-R054         | 09     | Alternate             | Cancel action abandoned; repeated cancellation resolves prior state.                          | Apply alternate branch; no unintended effect.                      |
| M7-R055         | 09     | Negative / failure    | Completed/late/unauthorized request or failed transaction: reject.                            | Reject or recover without unauthorized or false successful result. |
| M7-R056         | 09     | Boundary / negative   | Cutoff before/at/after                                                                        | Configured policy                                                  |
| M7-R057         | 09     | Concurrency           | Double cancel                                                                                 | No second release                                                  |
| M7-R058         | 09     | Data / state          | Cancel vs completion                                                                          | One valid state                                                    |
| M7-R059         | 09     | Data / state          | Old cancel retry after rebooking                                                              | Do not release new booking.                                        |
| M7-R060         | 10     | Happy                 | Assigned eligible appointment; valid input                                                    | Execute main flow; confirm actual authorized outcome.              |
| M7-R061         | 10     | Alternate             | Already cancelled by patient; unavailable practitioner may not reopen slot.                   | Apply alternate branch; no unintended effect.                      |
| M7-R062         | 10     | Negative / failure    | Wrong doctor, invalid state or failed persistence: deny.                                      | Reject or recover without unauthorized or false successful result. |
| M7-R063         | 10     | Data / state          | Both parties cancel                                                                           | One effect                                                         |
| M7-R064         | 10     | Data / state          | Doctor unavailable                                                                            | Reopening policy                                                   |
| M7-R065         | 10     | Security / permission | Wrong role                                                                                    | Denied.                                                            |
| M7-R066         | 11     | Happy                 | Eligible original and replacement; valid input                                                | Execute main flow; confirm actual authorized outcome.              |
| M7-R067         | 11     | Alternate             | Cancel rescheduling; unavailable replacement: keep original.                                  | Apply alternate branch; no unintended effect.                      |
| M7-R068         | 11     | Negative / failure    | Conflicting operation, invalid original or DB failure: no lost original booking.              | Reject or recover without unauthorized or false successful result. |
| M7-R069         | 11     | Data / state          | Replacement already taken                                                                     | Original preserved                                                 |
| M7-R070         | 11     | Data / state          | Same slot                                                                                     | No unintended change                                               |
| M7-R071         | 11     | Concurrency           | Concurrent reschedules                                                                        | One valid booking                                                  |
| M7-R072         | 11     | Data / state          | Different doctor/org                                                                          | Policy TBD.                                                        |
| M7-R073         | 12     | Happy                 | Eligible assigned booking; valid input                                                        | Execute main flow; confirm actual authorized outcome.              |
| M7-R074         | 12     | Alternate             | Already completed: no repeat; encounter association where applicable.                         | Apply alternate branch; no unintended effect.                      |
| M7-R075         | 12     | Negative / failure    | Cancelled, premature, unauthorized or failed write: deny.                                     | Reject or recover without unauthorized or false successful result. |
| M7-R076         | 12     | Data / state          | Patient/unassigned doctor                                                                     | Denied                                                             |
| M7-R077         | 12     | Data / state          | Time elapsed alone                                                                            | Not completed                                                      |
| M7-R078         | 12     | Data / state          | No-show                                                                                       | Policy TBD                                                         |
| M7-R079         | 12     | Data / state          | Cancel vs complete                                                                            | One outcome.                                                       |
| M7-R080         | 13     | Happy                 | Authorized actual visit; valid input                                                          | Execute main flow; confirm actual authorized outcome.              |
| M7-R081         | 13     | Alternate             | Walk-in without appointment; approved correction.                                             | Apply alternate branch; no unintended effect.                      |
| M7-R082         | 13     | Negative / failure    | Wrong subject/role, cancelled appointment as fabricated visit: deny.                          | Reject or recover without unauthorized or false successful result. |
| M7-R083         | 13     | Data / state          | Cancelled booking                                                                             | No fabricated encounter                                            |
| M7-R084         | 13     | Data / state          | Mismatched patient                                                                            | Rejected                                                           |
| M7-R085         | 13     | Data / state          | Booking alone                                                                                 | No clinical permission.                                            |
| M7-R086         | 14     | Happy                 | Status or affiliation changes; valid input                                                    | Execute main flow; confirm actual authorized outcome.              |
| M7-R087         | 14     | Alternate             | Other role remains eligible; reactivation reassesses old slots.                               | Apply alternate branch; no unintended effect.                      |
| M7-R088         | 14     | Negative / failure    | Stale eligibility or dependency failure: no unsafe booking.                                   | Reject or recover without unauthorized or false successful result. |
| M7-R089         | 14     | Data / state          | Doctor suspended                                                                              | No new slots                                                       |
| M7-R090         | 14     | Data / state          | One hospital revoked                                                                          | Other roles preserved                                              |
| M7-R091         | 14     | Data / state          | Existing appointment                                                                          | Resolution policy TBD.                                             |
| M7-R092         | 15     | Happy                 | Uncertain operation; valid input                                                              | Execute main flow; confirm actual authorized outcome.              |
| M7-R093         | 15     | Alternate             | Committed response lost or rolled-back operation.                                             | Apply alternate branch; no unintended effect.                      |
| M7-R094         | 15     | Negative / failure    | Changed key/payload, unknown state, unavailable DB: no duplicate effect.                      | Reject or recover without unauthorized or false successful result. |
| M7-R095         | 15     | Failure / recovery    | Restart                                                                                       | Actual result recovered                                            |
| M7-R096         | 15     | Data / state          | Orphan reservation                                                                            | Reconcile                                                          |
| M7-R097         | 15     | Data / state          | Confirmed appointment marked free                                                             | Protect reservation.                                               |
| M7-R098         | 16     | Happy                 | Valid booking or correction; valid input                                                      | Execute main flow; confirm actual authorized outcome.              |
| M7-R099         | 16     | Alternate             | Merge/undo; lifecycle change.                                                                 | Apply alternate branch; no unintended effect.                      |
| M7-R100         | 16     | Negative / failure    | Dependent sync failure or invalid association: controlled recovery.                           | Reject or recover without unauthorized or false successful result. |
| M7-R101         | 16     | Data / state          | Cancelled FHIR appointment                                                                    | Correct status                                                     |
| M7-R102         | 16     | Data / state          | MPI reversal                                                                                  | Restored ownership                                                 |
| M7-R103         | 16     | Data / state          | Fee changes                                                                                   | Historical policy.                                                 |

## 5\. State and data checks

**Logical states and valid / invalid transitions:** Slot available → booked → released/closed; withdrawal/expiry proposed; appointment confirmed → cancelled/completed; rescheduled/no-show/pending/in-progress/expired policies TBD; cancelled cannot complete; completed cannot ordinarily cancel.

Physical enum values, transitions and API contracts must be verified against actual Prisma schema and code. Invalid transitions are rejected; undefined ones are blocked.

| **Field / group**                                                      | **Validation and boundary coverage**                                                                                       |
| ---------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Slot ID, role/organization, start/end, time zone, duration, is\_booked | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| appointment ID, patient/role/slot/status/type/time/source              | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| fee and currency policy                                                | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| cancellation reason/actor/time                                         | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| completion evidence                                                    | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| request key                                                            | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| replacement slot.                                                      | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |

## 6\. Non-functional scenarios

| **NFR** | **Verification / target from V6**                                             |
| ------- | ----------------------------------------------------------------------------- |
| NFR-01  | Inspect endpoint configuration and reject plaintext requests                  |
| NFR-02  | Inspect data inventory against API and UI fields                              |
| NFR-03  | Inspect database, object storage, backup settings and key access              |
| NFR-04  | Run role/tenant/scope tests including service identities                      |
| NFR-05  | Normal and privileged app-role write/delete tests fail                        |
| NFR-06  | Validate representative export/import fixtures                                |
| NFR-10  | Inspect module boundaries and automated dependency checks                     |
| NFR-11  | Review screen fixtures for each supported form; no clipped text               |
| NFR-12  | Contract regression tests for existing version                                |
| NFR-17  | Perform restore drill; verify record integrity; target pending                |
| NFR-18  | Inspect backup schedule and simulate restore; target pending                  |
| NFR-19  | Scan repository/build; inspect secret store and rotation                      |
| NFR-22  | Demonstrate new tenant with isolated data                                     |
| NFR-23  | Security report and signed exception record; no clinical release on exception |

Module-specific latency, query and capacity targets not given in the SRS must be approved. No performance claim is made.

## 7\. Traceability matrix

| **Requirement** | **Use case(s)**                                                      | **Scenario range(s)**                                                                     |
| --------------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| FR-054          | UC-M7-02                                                             | M7-R007–012                                                                               |
| FR-055          | UC-M7-01                                                             | M7-R001–006                                                                               |
| FR-056          | UC-M7-05, UC-M7-06, UC-M7-07, UC-M7-11, UC-M7-14, UC-M7-15, UC-M7-16 | M7-R027–032; M7-R033–040; M7-R041–046; M7-R066–072; M7-R086–091; M7-R092–097; M7-R098–103 |
| FR-070          | UC-M7-03, UC-M7-04, UC-M7-05                                         | M7-R013–020; M7-R021–026; M7-R027–032                                                     |
| FR-072          | UC-M7-08                                                             | M7-R047–052                                                                               |
| FR-116          | UC-M7-07, UC-M7-09, UC-M7-11, UC-M7-15                               | M7-R041–046; M7-R053–059; M7-R066–072; M7-R092–097                                        |
| FR-117          | UC-M7-12, UC-M7-13, UC-M7-16                                         | M7-R073–079; M7-R080–085; M7-R098–103                                                     |
| FR-171          | UC-M7-10, UC-M7-15                                                   | M7-R060–065; M7-R092–097                                                                  |

Cross-module links: FR-061, FR-069, FR-083, FR-085, FR-101, FR-111, FR-112. Primary ownership remains with the SRS module. Review all proposed workflows for a dedicated FR if not explicitly established.

## 8\. Open questions / gaps / risks

| **Decision ID** | **Decision or unresolved risk**                               | **Status** |
| --------------- | ------------------------------------------------------------- | ---------- |
| M7-G01          | Public directory/search/profile                               | Open       |
| M7-G02          | Duration/horizon/buffer/adjacent slots and cross-role overlap | Open       |
| M7-G03          | Patient overlapping reservations                              | Open       |
| M7-G04          | Booking cutoff/holds/acceptance                               | Open       |
| M7-G05          | P1 consultation types                                         | Open       |
| M7-G06          | Price snapshots                                               | Open       |
| M7-G07          | Cancellation deadline/reason/reopening                        | Open       |
| M7-G08          | Safe rescheduling scope                                       | Open       |
| M7-G09          | No-show/completion criteria                                   | Open       |
| M7-G10          | Receptionist/delegation                                       | Open       |
| M7-G11          | Suspension/affiliation existing bookings                      | Open       |
| M7-G12          | Encounter                                                     | Open       |
| M7-G13          | Idempotency and time zones                                    | Open       |
| M7-G14          | Notifications and FHIR mapping.                               | Open       |

Critical risks are wrong clinical ownership, privacy exposure, invalid eligibility, duplicated or partially committed operations and loss of provenance. All relevant policy decisions require approval before related acceptance tests can pass.

## 9\. Self-review and acceptance

| **Review criterion**         | **Disposition**                                                        |
| ---------------------------- | ---------------------------------------------------------------------- |
| Direct requirements mapped   | 8/8 mapped; verify approved baseline.                                  |
| Use cases and paths          | 16 cases; 103 grouped scenario rows plus shared families.              |
| Fields / roles / transitions | Design-level coverage; expand fixtures against final schemas and RBAC. |
| Cross-module dependencies    | Listed; test real integrations.                                        |
| Policy gaps                  | Open; no invented acceptance results.                                  |
| Execution                    | Not run; no repository, schema, deployment or test verification.       |

Acceptance: approved scope and decisions; all direct requirement scenarios and relevant shared families pass with recorded evidence; no release-blocking defects; dependent workflows verified on synthetic staging.

# M8 — Organization Integration

FYP-I | 9 direct baseline requirements | 21 use cases | Team review / Not run

## 1\. Module summary

**Purpose and scope:** Organization registration and approval, scoped staff workspace, affiliations, authorized institutional records and API exchange.

**Actors:** Representative; org admin; staff; practitioner; patient; platform admin; hospital system; QA

**Dependencies:** M0–M7; M9

**Inputs / outputs:** Inputs are the authenticated actor, approved request fields and applicable existing records; outputs are the committed domain result, permitted view, or explicit denial/error. Specific data and outcomes are defined in the use cases and field checks.

**Out of scope:** Later-phase functionality and unapproved business-policy changes. This chapter does not establish clinical, retention or operational policies that the source has not approved.

### Baseline requirements

| **Requirement** | **Exact V6 draft requirement**                                                                                                            | **Acceptance criterion**                                                                              |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| FR-079          | The system shall provide a role-restricted organization portal for hospital and clinic staff.                                             | Staff see organization workspace; unauthorized user denied.                                           |
| FR-081          | The system shall allow an authorized representative to submit an organization registration for approval.                                  | Organization created pending; cannot ingest before approval.                                          |
| FR-082          | The system shall allow an organization administrator to invite a professional to affiliate with their organization.                       | Invitation recorded for intended recipient only.                                                      |
| FR-083          | The system shall allow an organization administrator to revoke a professional's affiliation.                                              | Revoked membership loses organization access.                                                         |
| FR-085          | The system shall allow authorized organization clinical staff to submit structured patient records under a valid ingestion authorization. | Record saved with patient, organization and author provenance; unauthorized write denied.             |
| FR-161          | The system shall allow an organization administrator to assign approved staff roles to active members.                                    | Least-privilege role applied; non-admin denied.                                                       |
| FR-162          | The system shall allow an organization administrator to revoke an issued API client credential.                                           | Revoked credential cannot obtain or use access under revocation policy.                               |
| FR-172          | The system shall allow an organization administrator to issue a scoped API client credential.                                             | Secret returned once; scope enforced; credential issuance audited.                                    |
| FR-177          | The system shall allow an organization administrator to accept or decline a pending affiliation request.                                  | Accepted membership becomes active only when prerequisite checks pass; decline does not grant access. |

### Core business rules

**BR-M8-01** Approved organization is not patient consent.

**BR-M8-02** Individual accounts and tenant-scoped memberships.

**BR-M8-03** Staff roles least privilege.

**BR-M8-04** Affiliation does not replace credential verification.

**BR-M8-05** Read/write consent separate.

**BR-M8-06** Preserve source and author.

**BR-M8-07** Secret shown once and hashed.

**BR-M8-08** Revocation independent.

**BR-M8-09** Synthetic Demo Hospital X must exchange through API..

## 2\. Use case list

| **UC ID** | **Use case**                                     | **Primary actor**      | **Priority** |
| --------- | ------------------------------------------------ | ---------------------- | ------------ |
| UC-M8-01  | Register organization                            | Representative         | High         |
| UC-M8-02  | Complete verification and activation             | Platform admin         | High         |
| UC-M8-03  | Access organization workspace                    | Organization member    | High         |
| UC-M8-04  | View organization dashboard                      | Org admin              | High         |
| UC-M8-05  | Add and onboard staff member (policy pending)    | Org admin              | High         |
| UC-M8-06  | Assign or modify staff roles                     | Org admin              | High         |
| UC-M8-07  | Remove or deactivate staff membership (proposed) | Org admin              | High         |
| UC-M8-08  | Invite practitioner to affiliate                 | Org admin              | High         |
| UC-M8-09  | Request organization affiliation                 | Practitioner           | High         |
| UC-M8-10  | Resolve pending affiliation                      | Org admin/practitioner | High         |
| UC-M8-11  | Revoke practitioner affiliation                  | Org admin              | High         |
| UC-M8-12  | Select and resolve patient identity              | Clinical staff         | High         |
| UC-M8-13  | View applicable patient authorizations           | Org staff              | High         |
| UC-M8-14  | Submit structured clinical record                | Clinical staff         | High         |
| UC-M8-15  | Upload institutional document                    | Clinical staff         | High         |
| UC-M8-16  | Issue scoped API client credentials              | Org admin              | High         |
| UC-M8-17  | Manage and revoke API clients                    | Org admin              | High         |
| UC-M8-18  | Exchange clinical data through FHIR              | Hospital system        | High         |
| UC-M8-19  | Demonstrate Demo Hospital X integration          | QA team                | High         |
| UC-M8-20  | Import and verify synthetic fixtures             | QA team                | High         |
| UC-M8-21  | Enforce suspension and reactivation              | System                 | High         |

## 3\. Detailed use cases

### UC-M8-01 — Register organization

**Primary actor:** Representative. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Register organization when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authorized registration context.

**Main flow:** 1. Enter details and evidence. 2. validate representative. 3. check duplicates. 4. submit pending application. 5. route review.

**Alternate flows (branch on stated condition):** Existing institution: approved membership/duplicate workflow; cancel.

**Exception / error flows:** Invalid evidence or persistence failure: no active organization.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Invalid evidence or persistence failure: no active organization.

**Business rules:** M8 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-081 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M8-02 — Complete verification and activation

**Primary actor:** Platform admin. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Complete verification and activation when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Pending application.

**Main flow:** 1. Review evidence. 2. record decision. 3. activate eligible organization and initial admin consistently. 4. audit.

**Alternate flows (branch on stated condition):** Reject with reason; incomplete evidence remains non-operational.

**Exception / error flows:** Unauthorized reviewer or partial activation: deny/recover.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unauthorized reviewer or partial activation: deny/recover.

**Business rules:** M8 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-081, FR-099, FR-100 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M8-03 — Access organization workspace

**Primary actor:** Organization member. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Access organization workspace when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Eligible individual membership.

**Main flow:** 1. Authenticate. 2. check org and role. 3. establish trusted tenant. 4. expose permitted functions.

**Alternate flows (branch on stated condition):** Several orgs: approved context selector.

**Exception / error flows:** Pending/suspended org, revoked member or forged context: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Pending/suspended org, revoked member or forged context: deny.

**Business rules:** M8 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-079 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M8-04 — View organization dashboard

**Primary actor:** Org admin. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** View organization dashboard when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Dashboard privilege.

**Main flow:** 1. Retrieve permitted organization metadata and counts. 2. display scoped results and actions.

**Alternate flows (branch on stated condition):** Empty newly approved institution; restricted sections hidden.

**Exception / error flows:** Cross-tenant filter or query failure: deny/error.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Cross-tenant filter or query failure: deny/error.

**Business rules:** M8 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-079 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M8-05 — Add and onboard staff member (policy pending)

**Primary actor:** Org admin. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Add and onboard staff member (policy pending) when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Approved org and onboarding authority.

**Main flow:** 1. Identify intended user. 2. check membership. 3. initiate approved onboarding. 4. verify individual account. 5. activate eligible membership. 6. assign approved roles.

**Alternate flows (branch on stated condition):** Existing account reused; incomplete onboarding remains inactive.

**Exception / error flows:** Wrong recipient, duplicate, partial account/member save: deny/recover.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Wrong recipient, duplicate, partial account/member save: deny/recover.

**Business rules:** M8 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-161 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M8-06 — Assign or modify staff roles

**Primary actor:** Org admin. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Assign or modify staff roles when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Active target and assignment permission.

**Main flow:** 1. Check target and allowed roles. 2. validate eligibility. 3. persist assignment. 4. enforce current permission. 5. audit.

**Alternate flows (branch on stated condition):** Replace/remove role under approved policy.

**Exception / error flows:** Unknown role, escalation, cross-tenant edit: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unknown role, escalation, cross-tenant edit: deny.

**Business rules:** M8 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-161 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M8-07 — Remove or deactivate staff membership (proposed)

**Primary actor:** Org admin. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Remove or deactivate staff membership (proposed) when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Eligible removal target.

**Main flow:** 1. Check scope and restrictions. 2. revoke membership. 3. enforce access. 4. preserve author history.

**Alternate flows (branch on stated condition):** Other memberships retained; last-admin continuity policy.

**Exception / error flows:** Unauthorized or conflicting change: deny/recover.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unauthorized or conflicting change: deny/recover.

**Business rules:** M8 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-161 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M8-08 — Invite practitioner to affiliate

**Primary actor:** Org admin. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Invite practitioner to affiliate when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Approved org.

**Main flow:** 1. Identify intended practitioner. 2. check relationship. 3. create pending invitation. 4. await approved response.

**Alternate flows (branch on stated condition):** Existing active/pending relationship: return state or apply repeat policy.

**Exception / error flows:** Invalid recipient, other tenant or persistence failure: no access.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Invalid recipient, other tenant or persistence failure: no access.

**Business rules:** M8 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-082 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M8-09 — Request organization affiliation

**Primary actor:** Practitioner. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Request organization affiliation when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Professional registration or approved context.

**Main flow:** 1. Select eligible org. 2. validate relationship. 3. submit pending request. 4. route to authorized admin.

**Alternate flows (branch on stated condition):** During verified onboarding; independent practitioner adds affiliation.

**Exception / error flows:** Unknown/suspended org, duplicate or failure: no active affiliation.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unknown/suspended org, duplicate or failure: no active affiliation.

**Business rules:** M8 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-064 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M8-10 — Resolve pending affiliation

**Primary actor:** Org admin/practitioner. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Resolve pending affiliation when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Valid pending request/invitation.

**Main flow:** 1. Check intended responder and current states. 2. record acceptance/decline. 3. activate only once all checks pass.

**Alternate flows (branch on stated condition):** Practitioner invitation response proposed; acceptance before verification remains non-operational.

**Exception / error flows:** Wrong actor, stale invitation, conflicting decisions: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Wrong actor, stale invitation, conflicting decisions: deny.

**Business rules:** M8 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-177, FR-082 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M8-11 — Revoke practitioner affiliation

**Primary actor:** Org admin. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Revoke practitioner affiliation when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Existing scoped affiliation.

**Main flow:** 1. Verify authority. 2. revoke role. 3. restrict affected access/slots. 4. preserve history. 5. apply existing-booking policy.

**Alternate flows (branch on stated condition):** Other affiliations remain; prior clinical originals retained.

**Exception / error flows:** Cross-tenant revocation or failed write: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Cross-tenant revocation or failed write: deny.

**Business rules:** M8 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-083 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M8-12 — Select and resolve patient identity

**Primary actor:** Clinical staff. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Select and resolve patient identity when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Patient-discovery privilege.

**Main flow:** 1. Accept approved search evidence. 2. resolve MPI. 3. validate identity and current consent. 4. establish patient context.

**Alternate flows (branch on stated condition):** Ambiguous =\> review; unknown =\> approved new-patient policy.

**Exception / error flows:** Unrestricted directory, conflicting evidence or unavailable MPI: no unsafe link.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unrestricted directory, conflicting evidence or unavailable MPI: no unsafe link.

**Business rules:** M8 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-085 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M8-13 — View applicable patient authorizations

**Primary actor:** Org staff. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** View applicable patient authorizations when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Scoped consent-view privilege.

**Main flow:** 1. Retrieve grants for trusted org. 2. display scope/purpose/expiry and state. 3. evaluate current authorization before use.

**Alternate flows (branch on stated condition):** None or expired grants shown accurately.

**Exception / error flows:** Other org or unavailable consent: no false grant.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Other org or unavailable consent: no false grant.

**Business rules:** M8 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-084 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M8-14 — Submit structured clinical record

**Primary actor:** Clinical staff. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Submit structured clinical record when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Eligible staff, org, patient and submission grant.

**Main flow:** 1. Resolve trusted context. 2. select supported category. 3. validate fields/codes/units and encounter. 4. persist with provenance. 5. FHIR/audit. 6. publish.

**Alternate flows (branch on stated condition):** Another permitted category; standalone or encounter-linked.

**Exception / error flows:** Invalid data, consent, wrong patient or partial persistence: deny/recover.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Invalid data, consent, wrong patient or partial persistence: deny/recover.

**Business rules:** M8 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-085 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M8-15 — Upload institutional document

**Primary actor:** Clinical staff. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Upload institutional document when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Current submission and upload permission.

**Main flow:** 1. Resolve patient/org. 2. validate file. 3. call M6. 4. preserve provenance. 5. confirm committed result.

**Alternate flows (branch on stated condition):** Lab report or prescription; optional eligible encounter.

**Exception / error flows:** Invalid file, membership revoked or storage failure: no publication.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Invalid file, membership revoked or storage failure: no publication.

**Business rules:** M8 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-086 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M8-16 — Issue scoped API client credentials

**Primary actor:** Org admin. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Issue scoped API client credentials when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Eligible org and issuance privilege.

**Main flow:** 1. Validate scope. 2. generate client ID/secret. 3. store protected hash and metadata. 4. audit. 5. show raw secret once.

**Alternate flows (branch on stated condition):** Smaller approved scope; client authenticates via M5.

**Exception / error flows:** Excess scope, cross-tenant or issuance failure: deny/recover.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Excess scope, cross-tenant or issuance failure: deny/recover.

**Business rules:** M8 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-172 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M8-17 — Manage and revoke API clients

**Primary actor:** Org admin. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Manage and revoke API clients when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Own client and management privilege.

**Main flow:** 1. List permitted metadata. 2. select client. 3. validate authority. 4. revoke. 5. enforce revocation. 6. audit.

**Alternate flows (branch on stated condition):** Already revoked: state unchanged; rotation proposed.

**Exception / error flows:** Other tenant or failed revocation: deny/error.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Other tenant or failed revocation: deny/error.

**Business rules:** M8 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-162 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M8-18 — Exchange clinical data through FHIR

**Primary actor:** Hospital system. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Exchange clinical data through FHIR when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Eligible scoped client and patient grant.

**Main flow:** 1. Authenticate. 2. check key. 3. validate. 4. MPI and consent. 5. persist through M5. 6. audit. 7. return outcome.

**Alternate flows (branch on stated condition):** Identical replay; ambiguous review.

**Exception / error flows:** Invalid resource, revoked scope, missing grant or failure: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Invalid resource, revoked scope, missing grant or failure: deny.

**Business rules:** M8 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-087, FR-088, FR-089, FR-113 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M8-19 — Demonstrate Demo Hospital X integration

**Primary actor:** QA team. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Demonstrate Demo Hospital X integration when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Isolated simulated hospital with own DB.

**Main flow:** 1. Establish test org/credentials and synthetic patient grants. 2. send real FHIR API requests. 3. verify PHR, source, repeat safety and audit.

**Alternate flows (branch on stated condition):** Withdraw consent or revoke client and test rejection.

**Exception / error flows:** Disconnected or unsupported import: record failure.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Disconnected or unsupported import: record failure.

**Business rules:** M8 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-087, FR-088, FR-089, FR-113 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M8-20 — Import and verify synthetic fixtures

**Primary actor:** QA team. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Import and verify synthetic fixtures when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Isolated synthetic dataset.

**Main flow:** 1. Select Synthea resources. 2. validate supported scope. 3. prepare expected associations. 4. import. 5. compare observed values and audit.

**Alternate flows (branch on stated condition):** Unsupported resources explicitly exclude/reject.

**Exception / error flows:** Wrong environment, real data, invalid mapping: stop test.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Wrong environment, real data, invalid mapping: stop test.

**Business rules:** M8 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-087, FR-113 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M8-21 — Enforce suspension and reactivation

**Primary actor:** System. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Enforce suspension and reactivation when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Authorized M9 status change.

**Main flow:** 1. Reassess org, members, clients and roles. 2. restrict new operations/slots. 3. preserve histories. 4. recheck on reactivation.

**Alternate flows (branch on stated condition):** Independent unrelated roles retained.

**Exception / error flows:** Stale status or dependency failure: no bypass.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Stale status or dependency failure: no bypass.

**Business rules:** M8 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-101, FR-090, FR-160 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

## 4\. Scenario matrix

IDs Rxxx are consolidation-specific. Grouped conditions should be executed as separate fixtures; shared test families U01–U14 apply independently. Any expected result dependent on an undefined policy is Blocked until approved.

| **Scenario ID** | **UC** | **Category**          | **Input / condition**                                                                              | **Expected result**                                                |
| --------------- | ------ | --------------------- | -------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| M8-R001         | 01     | Happy                 | Authorized registration context; valid input                                                       | Execute main flow; confirm actual authorized outcome.              |
| M8-R002         | 01     | Alternate             | Existing institution: approved membership/duplicate workflow; cancel.                              | Apply alternate branch; no unintended effect.                      |
| M8-R003         | 01     | Negative / failure    | Invalid evidence or persistence failure: no active organization.                                   | Reject or recover without unauthorized or false successful result. |
| M8-R004         | 01     | Data / state          | Repeated registration                                                                              | No unintended duplicate                                            |
| M8-R005         | 01     | Data / state          | Same name distinct org                                                                             | Do not merge solely by name                                        |
| M8-R006         | 01     | Security / permission | Self-approved payload                                                                              | Denied.                                                            |
| M8-R007         | 02     | Happy                 | Pending application; valid input                                                                   | Execute main flow; confirm actual authorized outcome.              |
| M8-R008         | 02     | Alternate             | Reject with reason; incomplete evidence remains non-operational.                                   | Apply alternate branch; no unintended effect.                      |
| M8-R009         | 02     | Negative / failure    | Unauthorized reviewer or partial activation: deny/recover.                                         | Reject or recover without unauthorized or false successful result. |
| M8-R010         | 02     | Security / permission | Self-approval                                                                                      | Denied                                                             |
| M8-R011         | 02     | Concurrency           | Approve/reject race                                                                                | One outcome                                                        |
| M8-R012         | 02     | Failure / recovery    | Initial admin save fails                                                                           | No partial activation.                                             |
| M8-R013         | 03     | Happy                 | Eligible individual membership; valid input                                                        | Execute main flow; confirm actual authorized outcome.              |
| M8-R014         | 03     | Alternate             | Several orgs: approved context selector.                                                           | Apply alternate branch; no unintended effect.                      |
| M8-R015         | 03     | Negative / failure    | Pending/suspended org, revoked member or forged context: deny.                                     | Reject or recover without unauthorized or false successful result. |
| M8-R016         | 03     | Data / state          | Patient without membership                                                                         | Denied                                                             |
| M8-R017         | 03     | Security / permission | Old token after revocation                                                                         | Denied                                                             |
| M8-R018         | 03     | Data / state          | Tenant switch                                                                                      | No data leak.                                                      |
| M8-R019         | 04     | Happy                 | Dashboard privilege; valid input                                                                   | Execute main flow; confirm actual authorized outcome.              |
| M8-R020         | 04     | Alternate             | Empty newly approved institution; restricted sections hidden.                                      | Apply alternate branch; no unintended effect.                      |
| M8-R021         | 04     | Negative / failure    | Cross-tenant filter or query failure: deny/error.                                                  | Reject or recover without unauthorized or false successful result. |
| M8-R022         | 04     | Data / state          | Other org counts                                                                                   | Not exposed                                                        |
| M8-R023         | 04     | Data / state          | Failed query                                                                                       | Not fabricated                                                     |
| M8-R024         | 04     | Data / state          | Clinical dashboard data                                                                            | Separate authority.                                                |
| M8-R025         | 05     | Happy                 | Approved org and onboarding authority; valid input                                                 | Execute main flow; confirm actual authorized outcome.              |
| M8-R026         | 05     | Alternate             | Existing account reused; incomplete onboarding remains inactive.                                   | Apply alternate branch; no unintended effect.                      |
| M8-R027         | 05     | Negative / failure    | Wrong recipient, duplicate, partial account/member save: deny/recover.                             | Reject or recover without unauthorized or false successful result. |
| M8-R028         | 05     | Concurrency           | Same user added by two admins                                                                      | One membership                                                     |
| M8-R029         | 05     | Data / state          | Abandoned invite                                                                                   | No active access                                                   |
| M8-R030         | 05     | Data / state          | Shared credentials                                                                                 | Not allowed.                                                       |
| M8-R031         | 06     | Happy                 | Active target and assignment permission; valid input                                               | Execute main flow; confirm actual authorized outcome.              |
| M8-R032         | 06     | Alternate             | Replace/remove role under approved policy.                                                         | Apply alternate branch; no unintended effect.                      |
| M8-R033         | 06     | Negative / failure    | Unknown role, escalation, cross-tenant edit: deny.                                                 | Reject or recover without unauthorized or false successful result. |
| M8-R034         | 06     | Data / state          | Assign platform admin                                                                              | Denied                                                             |
| M8-R035         | 06     | Data / state          | Clinical role without qualification                                                                | Approved eligibility required                                      |
| M8-R036         | 06     | Data / state          | Downgrade old session                                                                              | Restriction enforced.                                              |
| M8-R037         | 07     | Happy                 | Eligible removal target; valid input                                                               | Execute main flow; confirm actual authorized outcome.              |
| M8-R038         | 07     | Alternate             | Other memberships retained; last-admin continuity policy.                                          | Apply alternate branch; no unintended effect.                      |
| M8-R039         | 07     | Negative / failure    | Unauthorized or conflicting change: deny/recover.                                                  | Reject or recover without unauthorized or false successful result. |
| M8-R040         | 07     | Security / permission | Old token                                                                                          | Denied                                                             |
| M8-R041         | 07     | Data / state          | Staff authored records                                                                             | Retained                                                           |
| M8-R042         | 07     | Data / state          | Last admin removal                                                                                 | Approved continuity policy.                                        |
| M8-R043         | 08     | Happy                 | Approved org; valid input                                                                          | Execute main flow; confirm actual authorized outcome.              |
| M8-R044         | 08     | Alternate             | Existing active/pending relationship: return state or apply repeat policy.                         | Apply alternate branch; no unintended effect.                      |
| M8-R045         | 08     | Negative / failure    | Invalid recipient, other tenant or persistence failure: no access.                                 | Reject or recover without unauthorized or false successful result. |
| M8-R046         | 08     | Data / state          | Duplicate invitations                                                                              | Consistent state                                                   |
| M8-R047         | 08     | Security / permission | Wrong recipient                                                                                    | Denied                                                             |
| M8-R048         | 08     | Data / state          | Invitation alone                                                                                   | No active role.                                                    |
| M8-R049         | 09     | Happy                 | Professional registration or approved context; valid input                                         | Execute main flow; confirm actual authorized outcome.              |
| M8-R050         | 09     | Alternate             | During verified onboarding; independent practitioner adds affiliation.                             | Apply alternate branch; no unintended effect.                      |
| M8-R051         | 09     | Negative / failure    | Unknown/suspended org, duplicate or failure: no active affiliation.                                | Reject or recover without unauthorized or false successful result. |
| M8-R052         | 09     | Data / state          | Pending practitioner requests                                                                      | No professional login                                              |
| M8-R053         | 09     | Data / state          | Independent practice                                                                               | Preserved                                                          |
| M8-R054         | 09     | Data / state          | Suspended org                                                                                      | No active role.                                                    |
| M8-R055         | 10     | Happy                 | Valid pending request/invitation; valid input                                                      | Execute main flow; confirm actual authorized outcome.              |
| M8-R056         | 10     | Alternate             | Practitioner invitation response proposed; acceptance before verification remains non-operational. | Apply alternate branch; no unintended effect.                      |
| M8-R057         | 10     | Negative / failure    | Wrong actor, stale invitation, conflicting decisions: deny.                                        | Reject or recover without unauthorized or false successful result. |
| M8-R058         | 10     | Data / state          | Accept unapproved professional                                                                     | No operational access                                              |
| M8-R059         | 10     | Concurrency           | Invite/request race                                                                                | One active relationship                                            |
| M8-R060         | 10     | Data / state          | Decline                                                                                            | No access.                                                         |
| M8-R061         | 11     | Happy                 | Existing scoped affiliation; valid input                                                           | Execute main flow; confirm actual authorized outcome.              |
| M8-R062         | 11     | Alternate             | Other affiliations remain; prior clinical originals retained.                                      | Apply alternate branch; no unintended effect.                      |
| M8-R063         | 11     | Negative / failure    | Cross-tenant revocation or failed write: deny.                                                     | Reject or recover without unauthorized or false successful result. |
| M8-R064         | 11     | Concurrency           | Doctor in two orgs                                                                                 | Only targeted role revoked                                         |
| M8-R065         | 11     | Data / state          | Upcoming appointments                                                                              | M7 policy                                                          |
| M8-R066         | 11     | Data / state          | Historical prescriptions                                                                           | Preserved.                                                         |
| M8-R067         | 12     | Happy                 | Patient-discovery privilege; valid input                                                           | Execute main flow; confirm actual authorized outcome.              |
| M8-R068         | 12     | Alternate             | Ambiguous =\> review; unknown =\> approved new-patient policy.                                     | Apply alternate branch; no unintended effect.                      |
| M8-R069         | 12     | Negative / failure    | Unrestricted directory, conflicting evidence or unavailable MPI: no unsafe link.                   | Reject or recover without unauthorized or false successful result. |
| M8-R070         | 12     | Concurrency           | Same MRN at two orgs                                                                               | Issuer distinction                                                 |
| M8-R071         | 12     | Security / permission | Wrong patient                                                                                      | No record                                                          |
| M8-R072         | 12     | Data / state          | All patients search                                                                                | Denied.                                                            |
| M8-R073         | 13     | Happy                 | Scoped consent-view privilege; valid input                                                         | Execute main flow; confirm actual authorized outcome.              |
| M8-R074         | 13     | Alternate             | None or expired grants shown accurately.                                                           | Apply alternate branch; no unintended effect.                      |
| M8-R075         | 13     | Negative / failure    | Other org or unavailable consent: no false grant.                                                  | Reject or recover without unauthorized or false successful result. |
| M8-R076         | 13     | Security / permission | Staff self-grants                                                                                  | Denied                                                             |
| M8-R077         | 13     | Data / state          | Read/write distinct                                                                                | Correct                                                            |
| M8-R078         | 13     | Data / state          | Withdrawn grant                                                                                    | Ineffective.                                                       |
| M8-R079         | 14     | Happy                 | Eligible staff, org, patient and submission grant; valid input                                     | Execute main flow; confirm actual authorized outcome.              |
| M8-R080         | 14     | Alternate             | Another permitted category; standalone or encounter-linked.                                        | Apply alternate branch; no unintended effect.                      |
| M8-R081         | 14     | Negative / failure    | Invalid data, consent, wrong patient or partial persistence: deny/recover.                         | Reject or recover without unauthorized or false successful result. |
| M8-R082         | 14     | Data / state          | Admin without clinical role                                                                        | Denied                                                             |
| M8-R083         | 14     | Security / permission | Forged author                                                                                      | Rejected                                                           |
| M8-R084         | 14     | Data / state          | Consent withdrawn                                                                                  | M2 boundary                                                        |
| M8-R085         | 14     | Concurrency           | Double submit                                                                                      | No duplicate.                                                      |
| M8-R086         | 15     | Happy                 | Current submission and upload permission; valid input                                              | Execute main flow; confirm actual authorized outcome.              |
| M8-R087         | 15     | Alternate             | Lab report or prescription; optional eligible encounter.                                           | Apply alternate branch; no unintended effect.                      |
| M8-R088         | 15     | Negative / failure    | Invalid file, membership revoked or storage failure: no publication.                               | Reject or recover without unauthorized or false successful result. |
| M8-R089         | 15     | Data / state          | Malicious file                                                                                     | Rejected/quarantined                                               |
| M8-R090         | 15     | Failure / recovery    | File stored metadata fails                                                                         | Recover                                                            |
| M8-R091         | 15     | Data / state          | Patient view                                                                                       | Correct source.                                                    |
| M8-R092         | 16     | Happy                 | Eligible org and issuance privilege; valid input                                                   | Execute main flow; confirm actual authorized outcome.              |
| M8-R093         | 16     | Alternate             | Smaller approved scope; client authenticates via M5.                                               | Apply alternate branch; no unintended effect.                      |
| M8-R094         | 16     | Negative / failure    | Excess scope, cross-tenant or issuance failure: deny/recover.                                      | Reject or recover without unauthorized or false successful result. |
| M8-R095         | 16     | Security / permission | Read raw secret again                                                                              | Denied                                                             |
| M8-R096         | 16     | Security / permission | Secret in logs                                                                                     | Prohibited                                                         |
| M8-R097         | 16     | Failure / recovery    | Lost issuance response                                                                             | Secure recovery policy.                                            |
| M8-R098         | 17     | Happy                 | Own client and management privilege; valid input                                                   | Execute main flow; confirm actual authorized outcome.              |
| M8-R099         | 17     | Alternate             | Already revoked: state unchanged; rotation proposed.                                               | Apply alternate branch; no unintended effect.                      |
| M8-R100         | 17     | Negative / failure    | Other tenant or failed revocation: deny/error.                                                     | Reject or recover without unauthorized or false successful result. |
| M8-R101         | 17     | Security / permission | Old token                                                                                          | Approved revocation boundary                                       |
| M8-R102         | 17     | Data / state          | Reactivate org                                                                                     | Revoked client stays revoked                                       |
| M8-R103         | 17     | Concurrency           | Concurrent token issuance                                                                          | No unsafe access.                                                  |
| M8-R104         | 18     | Happy                 | Eligible scoped client and patient grant; valid input                                              | Execute main flow; confirm actual authorized outcome.              |
| M8-R105         | 18     | Alternate             | Identical replay; ambiguous review.                                                                | Apply alternate branch; no unintended effect.                      |
| M8-R106         | 18     | Negative / failure    | Invalid resource, revoked scope, missing grant or failure: deny.                                   | Reject or recover without unauthorized or false successful result. |
| M8-R107         | 18     | Security / permission | Valid token without consent                                                                        | Denied                                                             |
| M8-R108         | 18     | Data / state          | Altered key replay                                                                                 | Reject                                                             |
| M8-R109         | 18     | Failure / recovery    | Hospital outage                                                                                    | Independent PHR works.                                             |
| M8-R110         | 19     | Happy                 | Isolated simulated hospital with own DB; valid input                                               | Execute main flow; confirm actual authorized outcome.              |
| M8-R111         | 19     | Alternate             | Withdraw consent or revoke client and test rejection.                                              | Apply alternate branch; no unintended effect.                      |
| M8-R112         | 19     | Negative / failure    | Disconnected or unsupported import: record failure.                                                | Reject or recover without unauthorized or false successful result. |
| M8-R113         | 19     | Security / permission | Direct DB insert                                                                                   | Not interoperability evidence                                      |
| M8-R114         | 19     | Data / state          | Repeat request                                                                                     | No duplicate                                                       |
| M8-R115         | 19     | Security / permission | Wrong patient                                                                                      | Test fails.                                                        |
| M8-R116         | 20     | Happy                 | Isolated synthetic dataset; valid input                                                            | Execute main flow; confirm actual authorized outcome.              |
| M8-R117         | 20     | Alternate             | Unsupported resources explicitly exclude/reject.                                                   | Apply alternate branch; no unintended effect.                      |
| M8-R118         | 20     | Negative / failure    | Wrong environment, real data, invalid mapping: stop test.                                          | Reject or recover without unauthorized or false successful result. |
| M8-R119         | 20     | Data / state          | Real patient dataset                                                                               | Not used                                                           |
| M8-R120         | 20     | Data / state          | Production target                                                                                  | Proposed isolation guard                                           |
| M8-R121         | 20     | Data / state          | Similar demographics                                                                               | No false merge.                                                    |
| M8-R122         | 21     | Happy                 | Authorized M9 status change; valid input                                                           | Execute main flow; confirm actual authorized outcome.              |
| M8-R123         | 21     | Alternate             | Independent unrelated roles retained.                                                              | Apply alternate branch; no unintended effect.                      |
| M8-R124         | 21     | Negative / failure    | Stale status or dependency failure: no bypass.                                                     | Reject or recover without unauthorized or false successful result. |
| M8-R125         | 21     | Security / permission | Suspended hospital old token                                                                       | Denied                                                             |
| M8-R126         | 21     | Data / state          | Revoked staff/client after reactivation                                                            | Still revoked                                                      |
| M8-R127         | 21     | Data / state          | Prior patient records                                                                              | Retained.                                                          |

## 5\. State and data checks

**Logical states and valid / invalid transitions:** Organization pending → approved/rejected; approved → suspended → eligible approved; membership pending/active/revoked proposed; affiliation request/invitation → accepted/declined → active only after checks → revoked; API client active/revoked; reactivation cannot restore independently revoked relationships.

Physical enum values, transitions and API contracts must be verified against actual Prisma schema and code. Invalid transitions are rejected; undefined ones are blocked.

| **Field / group**                                               | **Validation and boundary coverage**                                                                                       |
| --------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Organization ID/name/type/parent/status/representative/evidence | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| user/membership/role/status                                     | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| invitation recipient/decision/time                              | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| practitioner role specialty/language/fee                        | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| client ID/hash/org/scopes/status                                | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| clinical patient/author/source/encounter/category               | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| FHIR and document validation.                                   | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |

## 6\. Non-functional scenarios

| **NFR** | **Verification / target from V6**                                             |
| ------- | ----------------------------------------------------------------------------- |
| NFR-01  | Inspect endpoint configuration and reject plaintext requests                  |
| NFR-02  | Inspect data inventory against API and UI fields                              |
| NFR-03  | Inspect database, object storage, backup settings and key access              |
| NFR-04  | Run role/tenant/scope tests including service identities                      |
| NFR-05  | Normal and privileged app-role write/delete tests fail                        |
| NFR-06  | Validate representative export/import fixtures                                |
| NFR-07  | Inspect mapped code system and version; unknown code handled explicitly       |
| NFR-09  | Simulate external outage; PHR reads and manual entry still work               |
| NFR-10  | Inspect module boundaries and automated dependency checks                     |
| NFR-11  | Review screen fixtures for each supported form; no clipped text               |
| NFR-12  | Contract regression tests for existing version                                |
| NFR-17  | Perform restore drill; verify record integrity; target pending                |
| NFR-18  | Inspect backup schedule and simulate restore; target pending                  |
| NFR-19  | Scan repository/build; inspect secret store and rotation                      |
| NFR-22  | Demonstrate new tenant with isolated data                                     |
| NFR-23  | Security report and signed exception record; no clinical release on exception |
| NFR-28  | Inspect stored values and logs; secret key excluded from database and client  |
| NFR-30  | Unsupported, oversized and malicious fixture rejected or quarantined          |

Module-specific latency, query and capacity targets not given in the SRS must be approved. No performance claim is made.

## 7\. Traceability matrix

| **Requirement** | **Use case(s)**              | **Scenario range(s)**                 |
| --------------- | ---------------------------- | ------------------------------------- |
| FR-079          | UC-M8-03, UC-M8-04           | M8-R013–018; M8-R019–024              |
| FR-081          | UC-M8-01, UC-M8-02           | M8-R001–006; M8-R007–012              |
| FR-082          | UC-M8-08, UC-M8-10           | M8-R043–048; M8-R055–060              |
| FR-083          | UC-M8-11                     | M8-R061–066                           |
| FR-085          | UC-M8-12, UC-M8-14           | M8-R067–072; M8-R079–085              |
| FR-161          | UC-M8-05, UC-M8-06, UC-M8-07 | M8-R025–030; M8-R031–036; M8-R037–042 |
| FR-162          | UC-M8-17                     | M8-R098–103                           |
| FR-172          | UC-M8-16                     | M8-R092–097                           |
| FR-177          | UC-M8-10                     | M8-R055–060                           |

Cross-module links: FR-064, FR-084, FR-086, FR-087, FR-088, FR-089, FR-090, FR-099, FR-100, FR-101, FR-113, FR-160. Primary ownership remains with the SRS module. Review all proposed workflows for a dedicated FR if not explicitly established.

## 8\. Open questions / gaps / risks

| **Decision ID** | **Decision or unresolved risk**                                 | **Status** |
| --------------- | --------------------------------------------------------------- | ---------- |
| M8-G01          | Registration fields, licence and representative proof           | Open       |
| M8-G02          | Duplicate institution and branches                              | Open       |
| M8-G03          | First/last admin and transfer                                   | Open       |
| M8-G04          | Staff onboarding/role catalogue/clinical qualifications/removal | Open       |
| M8-G05          | Invitations expiry, acceptance and rejoining                    | Open       |
| M8-G06          | Independent practice                                            | Open       |
| M8-G07          | Patient discovery/unknown identity and consent requests         | Open       |
| M8-G08          | Clinical correction                                             | Open       |
| M8-G09          | API scope/rotation/revocation                                   | Open       |
| M8-G10          | Dashboard                                                       | Open       |
| M8-G11          | Suspension/closure and existing appointments                    | Open       |
| M8-G12          | Notification                                                    | Open       |
| M8-G13          | Demo Hospital X scope and Synthea dataset                       | Open       |
| M8-G14          | Audit/performance.                                              | Open       |

Critical risks are wrong clinical ownership, privacy exposure, invalid eligibility, duplicated or partially committed operations and loss of provenance. All relevant policy decisions require approval before related acceptance tests can pass.

## 9\. Self-review and acceptance

| **Review criterion**         | **Disposition**                                                        |
| ---------------------------- | ---------------------------------------------------------------------- |
| Direct requirements mapped   | 9/9 mapped; verify approved baseline.                                  |
| Use cases and paths          | 21 cases; 127 grouped scenario rows plus shared families.              |
| Fields / roles / transitions | Design-level coverage; expand fixtures against final schemas and RBAC. |
| Cross-module dependencies    | Listed; test real integrations.                                        |
| Policy gaps                  | Open; no invented acceptance results.                                  |
| Execution                    | Not run; no repository, schema, deployment or test verification.       |

Acceptance: approved scope and decisions; all direct requirement scenarios and relevant shared families pass with recorded evidence; no release-blocking defects; dependent workflows verified on synthetic staging.

# M9 — Admin Tools and Control Plane

FYP-I | 5 direct baseline requirements | 21 use cases | Team review / Not run

## 1\. Module summary

**Purpose and scope:** Restricted administrative portal, MFA, professional verification, registration decisions, account/organization management, flags, audit and identity-review UI.

**Actors:** Platform admin; credential verifier; identity reviewer; audit reviewer; configuration admin; affected users

**Dependencies:** M1–M8; M10

**Inputs / outputs:** Inputs are the authenticated actor, approved request fields and applicable existing records; outputs are the committed domain result, permitted view, or explicit denial/error. Specific data and outcomes are defined in the use cases and field checks.

**Out of scope:** Later-phase functionality and unapproved business-policy changes. This chapter does not establish clinical, retention or operational policies that the source has not approved.

### Baseline requirements

| **Requirement** | **Exact V6 draft requirement**                                                                                      | **Acceptance criterion**                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| FR-098          | The system shall allow a credential verifier to record the verification outcome of submitted professional evidence. | Decision and reviewer recorded with reason.                           |
| FR-099          | The system shall allow an authorized administrator to approve an eligible pending registration.                     | Approved status recorded; required checks must pass.                  |
| FR-100          | The system shall allow an authorized administrator to reject a pending registration with a reason.                  | Rejected account remains excluded from directory/access.              |
| FR-101          | The system shall allow an authorized administrator to suspend or reactivate user accounts under the account policy. | Suspended user loses protected access; action logged.                 |
| FR-103          | The system shall allow authorized administrators to manage approved feature flags.                                  | Flag change is audited; mandatory safety controls cannot be disabled. |

### Core business rules

**BR-M9-01** MFA required.

**BR-M9-02** Backend checks every action.

**BR-M9-03** OTP is not approval.

**BR-M9-04** Verify evidence before approval.

**BR-M9-05** Rejection reason.

**BR-M9-06** Suspend current protected access.

**BR-M9-07** Reactivation checks independent revocations.

**BR-M9-08** No unrestricted clinical access.

**BR-M9-09** Approved flags only, mandatory safeguards protected.

**BR-M9-10** Audit immutable.

**BR-M9-11** Identity corrections via M3..

## 2\. Use case list

| **UC ID** | **Use case**                                  | **Primary actor**   | **Priority** |
| --------- | --------------------------------------------- | ------------------- | ------------ |
| UC-M9-01  | Authenticate administrator with MFA           | Platform admin      | High         |
| UC-M9-02  | Access restricted admin workspace             | Admin               | High         |
| UC-M9-03  | List practitioner registrations               | Credential verifier | High         |
| UC-M9-04  | Review professional evidence                  | Credential verifier | High         |
| UC-M9-05  | Record credential verification outcome        | Credential verifier | High         |
| UC-M9-06  | Approve practitioner registration             | Authorized admin    | High         |
| UC-M9-07  | Reject practitioner registration              | Authorized admin    | High         |
| UC-M9-08  | Review and resolve organization registration  | Authorized admin    | High         |
| UC-M9-09  | List and inspect user accounts                | Account admin       | High         |
| UC-M9-10  | Suspend user account                          | Authorized admin    | High         |
| UC-M9-11  | Reactivate user account                       | Authorized admin    | High         |
| UC-M9-12  | Suspend or reactivate organization            | Authorized admin    | High         |
| UC-M9-13  | View approved feature flags                   | Config admin        | High         |
| UC-M9-14  | Modify approved feature flag                  | Config admin        | High         |
| UC-M9-15  | Search and inspect audit records              | Audit reviewer      | High         |
| UC-M9-16  | Review duplicate patient identities           | Identity reviewer   | High         |
| UC-M9-17  | Execute authorized patient merge              | Identity reviewer   | High         |
| UC-M9-18  | Reverse approved patient merge                | Identity reviewer   | High         |
| UC-M9-19  | Move incorrectly linked clinical record       | Identity reviewer   | High         |
| UC-M9-20  | Inspect identity correction history           | Identity reviewer   | High         |
| UC-M9-21  | Recover interrupted administrative operations | System              | High         |

## 3\. Detailed use cases

### UC-M9-01 — Authenticate administrator with MFA

**Primary actor:** Platform admin. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Authenticate administrator with MFA when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Provisioned admin with MFA.

**Main flow:** 1. Verify credentials and status. 2. initiate MFA. 3. verify factor. 4. issue restricted session.

**Alternate flows (branch on stated condition):** Expired challenge: approved retry.

**Exception / error flows:** Non-admin, failed MFA, suspended admin or service outage: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Non-admin, failed MFA, suspended admin or service outage: deny.

**Business rules:** M9 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-097 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M9-02 — Access restricted admin workspace

**Primary actor:** Admin. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Access restricted admin workspace when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** MFA-authenticated session.

**Main flow:** 1. Validate current session and permissions. 2. expose permitted sections. 3. enforce API independently.

**Alternate flows (branch on stated condition):** Limited admin sees subset; permission change restricts active session.

**Exception / error flows:** Invalid token, revoked role or direct unauthorized request: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Invalid token, revoked role or direct unauthorized request: deny.

**Business rules:** M9 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-097, FR-160 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M9-03 — List practitioner registrations

**Primary actor:** Credential verifier. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** List practitioner registrations when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Verification privileges.

**Main flow:** 1. Retrieve permitted applications. 2. filter status/search. 3. display accurate queue. 4. select.

**Alternate flows (branch on stated condition):** No matching items; large list bounded.

**Exception / error flows:** Invalid filter or retrieval failure: safe error.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Invalid filter or retrieval failure: safe error.

**Business rules:** M9 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-098 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M9-04 — Review professional evidence

**Primary actor:** Credential verifier. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Review professional evidence when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Existing submitted application.

**Main flow:** 1. Verify scope. 2. retrieve protected documents. 3. inspect qualifications and identity against approved criteria. 4. identify conflicts.

**Alternate flows (branch on stated condition):** Missing or conflicting evidence: unresolved/reject per policy.

**Exception / error flows:** Corrupted file, changed evidence or storage failure: no approval.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Corrupted file, changed evidence or storage failure: no approval.

**Business rules:** M9 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-098 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M9-05 — Record credential verification outcome

**Primary actor:** Credential verifier. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Record credential verification outcome when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Reviewed evidence.

**Main flow:** 1. Select outcome and reason. 2. revalidate evidence. 3. persist attributable decision. 4. audit.

**Alternate flows (branch on stated condition):** Satisfactory, failed or unresolved under policy.

**Exception / error flows:** Unauthorized actor, missing reason, conflicting decision or write failure: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unauthorized actor, missing reason, conflicting decision or write failure: deny.

**Business rules:** M9 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-098 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M9-06 — Approve practitioner registration

**Primary actor:** Authorized admin. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Approve practitioner registration when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Eligible pending application.

**Main flow:** 1. Check permission, OTP and evidence verification. 2. validate current state. 3. commit approval and activation. 4. audit. 5. reassess directory.

**Alternate flows (branch on stated condition):** Already approved: return actual state.

**Exception / error flows:** Missing verification, conflicting decision or activation failure: no partial approval.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Missing verification, conflicting decision or activation failure: no partial approval.

**Business rules:** M9 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-099 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M9-07 — Reject practitioner registration

**Primary actor:** Authorized admin. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Reject practitioner registration when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Pending application.

**Main flow:** 1. Verify permission. 2. enter reason. 3. revalidate pending status. 4. commit. 5. audit. 6. block login/directory.

**Alternate flows (branch on stated condition):** Cancel; already rejected: resolve state.

**Exception / error flows:** Missing reason, approved target or concurrent approval: reject request.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Missing reason, approved target or concurrent approval: reject request.

**Business rules:** M9 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-100 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M9-08 — Review and resolve organization registration

**Primary actor:** Authorized admin. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Review and resolve organization registration when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Pending institution.

**Main flow:** 1. Review evidence and representative. 2. record decision. 3. activate eligible initial admin if approved. 4. audit.

**Alternate flows (branch on stated condition):** Reject with reason; insufficient evidence non-operational.

**Exception / error flows:** Self-approval, duplicate or activation failure: deny/recover.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Self-approval, duplicate or activation failure: deny/recover.

**Business rules:** M9 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-099, FR-100 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M9-09 — List and inspect user accounts

**Primary actor:** Account admin. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** List and inspect user accounts when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Account management scope.

**Main flow:** 1. Retrieve permitted metadata. 2. filter. 3. show roles/status and approved account details.

**Alternate flows (branch on stated condition):** No matches; dual-role account displayed accurately.

**Exception / error flows:** Unauthorized scope or DB failure: deny/error.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unauthorized scope or DB failure: deny/error.

**Business rules:** M9 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-101 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M9-10 — Suspend user account

**Primary actor:** Authorized admin. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Suspend user account when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Eligible account target.

**Main flow:** 1. Check authority. 2. record reason per policy. 3. commit suspension. 4. enforce active session and dependent restrictions. 5. audit.

**Alternate flows (branch on stated condition):** Already suspended; dual-role scope depends on approved policy.

**Exception / error flows:** Prohibited target, concurrent action or write failure: no false success.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Prohibited target, concurrent action or write failure: no false success.

**Business rules:** M9 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-101 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M9-11 — Reactivate user account

**Primary actor:** Authorized admin. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Reactivate user account when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Suspended eligible account.

**Main flow:** 1. Review current prerequisites. 2. commit authorized reactivation. 3. reassess roles/memberships. 4. audit.

**Alternate flows (branch on stated condition):** Ineligible =\> remain suspended; revoked roles remain revoked.

**Exception / error flows:** Rejected application, conflicting suspension, DB failure: deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Rejected application, conflicting suspension, DB failure: deny.

**Business rules:** M9 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-101 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M9-12 — Suspend or reactivate organization

**Primary actor:** Authorized admin. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Suspend or reactivate organization when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Eligible institutional target.

**Main flow:** 1. Validate transition. 2. commit. 3. enforce dependent org/role/client and appointment restrictions. 4. preserve history. 5. audit.

**Alternate flows (branch on stated condition):** Other affiliations remain; reactivation reassesses independently.

**Exception / error flows:** Unauthorized self-reactivation or partial enforcement: deny/recover.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unauthorized self-reactivation or partial enforcement: deny/recover.

**Business rules:** M9 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-101 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M9-13 — View approved feature flags

**Primary actor:** Config admin. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** View approved feature flags when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Configuration read privilege.

**Main flow:** 1. Retrieve approved flag catalogue and effective values. 2. distinguish protected settings.

**Alternate flows (branch on stated condition):** No configurable flags; protected controls read-only if approved.

**Exception / error flows:** Unauthorized or unavailable configuration: deny/error.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unauthorized or unavailable configuration: deny/error.

**Business rules:** M9 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-103 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M9-14 — Modify approved feature flag

**Primary actor:** Config admin. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Modify approved feature flag when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Valid configurable key.

**Main flow:** 1. Check authority, key/value and dependencies. 2. commit. 3. record old/new and actor. 4. verify effective behavior.

**Alternate flows (branch on stated condition):** Already effective: no extra effect; protected setting: reject.

**Exception / error flows:** Unknown key, invalid value, concurrent update or propagation failure: deny/recover.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unknown key, invalid value, concurrent update or propagation failure: deny/recover.

**Business rules:** M9 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-103 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M9-15 — Search and inspect audit records

**Primary actor:** Audit reviewer. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Search and inspect audit records when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Scoped audit privilege.

**Main flow:** 1. Validate query. 2. retrieve permitted masked metadata. 3. audit search.

**Alternate flows (branch on stated condition):** No matches; exclude out-of-scope rows.

**Exception / error flows:** Invalid range, unauthorized or failed query: error/deny.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Invalid range, unauthorized or failed query: error/deny.

**Business rules:** M9 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-104, FR-105 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M9-16 — Review duplicate patient identities

**Primary actor:** Identity reviewer. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Review duplicate patient identities when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Pending MPI task.

**Main flow:** 1. Retrieve evidence. 2. revalidate states. 3. review. 4. route to merge or separate/unresolved workflow.

**Alternate flows (branch on stated condition):** Different patients: keep separate; insufficient evidence: defer.

**Exception / error flows:** Unauthorized or stale task: deny/review.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unauthorized or stale task: deny/review.

**Business rules:** M9 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-037, FR-111 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M9-17 — Execute authorized patient merge

**Primary actor:** Identity reviewer. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Execute authorized patient merge when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Confirmed eligible duplicate.

**Main flow:** 1. Select source/target. 2. verify conflicts and authority. 3. invoke M3. 4. show committed outcome/history.

**Alternate flows (branch on stated condition):** Dual-active conflict blocked; identifier conflict review.

**Exception / error flows:** Self-merge, concurrent stale task or transaction failure: rollback.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Self-merge, concurrent stale task or transaction failure: rollback.

**Business rules:** M9 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-111 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M9-18 — Reverse approved patient merge

**Primary actor:** Identity reviewer. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Reverse approved patient merge when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Eligible recorded history.

**Main flow:** 1. Retrieve mapping. 2. verify later changes and reason. 3. invoke M3 reversal. 4. confirm restoration/history.

**Alternate flows (branch on stated condition):** Later conflict=\>Explicit failure; already reversed=\>No repeat.

**Exception / error flows:** Missing map, unauthorized or dependency failure: rollback.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Missing map, unauthorized or dependency failure: rollback.

**Business rules:** M9 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-112 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M9-19 — Move incorrectly linked clinical record

**Primary actor:** Identity reviewer. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Move incorrectly linked clinical record when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Verified destination.

**Main flow:** 1. Select record/current/destination. 2. validate dependencies and reason. 3. invoke M3. 4. confirm consistent associations.

**Alternate flows (branch on stated condition):** Encounter cascade under policy; uncertain destination: no move.

**Exception / error flows:** Wrong patient, unauthorized or failed reassignment: deny/rollback.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Wrong patient, unauthorized or failed reassignment: deny/rollback.

**Business rules:** M9 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-062 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M9-20 — Inspect identity correction history

**Primary actor:** Identity reviewer. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Inspect identity correction history when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Scoped history privilege.

**Main flow:** 1. Retrieve participants, decision, reviewer and reversal state. 2. display permitted history.

**Alternate flows (branch on stated condition):** No history; reversed merge shows both events.

**Exception / error flows:** Unauthorized or unavailable: deny/error.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Unauthorized or unavailable: deny/error.

**Business rules:** M9 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-173 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

### UC-M9-21 — Recover interrupted administrative operations

**Primary actor:** System. Secondary: relevant services and affected actors listed in module scope.

**Description / trigger:** Recover interrupted administrative operations when the actor initiates the applicable operation or the system receives its triggering event.

**Preconditions:** Uncertain prior operation.

**Main flow:** 1. Authenticate. 2. determine persisted outcome. 3. recheck permission. 4. return existing result or safe retry. 5. reconcile audit/dependencies.

**Alternate flows (branch on stated condition):** Response lost after commit; rollback retry.

**Exception / error flows:** Changed request, revoked permission or unknown outcome: deny/recover.

**Postconditions:** Success — intended authorized outcome is committed or accurately displayed; failure — Changed request, revoked permission or unknown outcome: deny/recover.

**Business rules:** M9 rules above; current authorization, valid state, data integrity and applicable audit.

**Requirement links:** FR-098, FR-099, FR-100, FR-101, FR-103 (direct or supporting). Proposed functions require approval; a supporting link is not a standalone FR.

## 4\. Scenario matrix

IDs Rxxx are consolidation-specific. Grouped conditions should be executed as separate fixtures; shared test families U01–U14 apply independently. Any expected result dependent on an undefined policy is Blocked until approved.

| **Scenario ID** | **UC** | **Category**          | **Input / condition**                                                                  | **Expected result**                                                |
| --------------- | ------ | --------------------- | -------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| M9-R001         | 01     | Happy                 | Provisioned admin with MFA; valid input                                                | Execute main flow; confirm actual authorized outcome.              |
| M9-R002         | 01     | Alternate             | Expired challenge: approved retry.                                                     | Apply alternate branch; no unintended effect.                      |
| M9-R003         | 01     | Negative / failure    | Non-admin, failed MFA, suspended admin or service outage: deny.                        | Reject or recover without unauthorized or false successful result. |
| M9-R004         | 01     | Data / state          | Skip MFA                                                                               | Denied                                                             |
| M9-R005         | 01     | Data / state          | Reused factor                                                                          | Denied                                                             |
| M9-R006         | 01     | Data / state          | Ordinary user                                                                          | Denied                                                             |
| M9-R007         | 01     | Failure / recovery    | MFA outage                                                                             | No bypass.                                                         |
| M9-R008         | 02     | Happy                 | MFA-authenticated session; valid input                                                 | Execute main flow; confirm actual authorized outcome.              |
| M9-R009         | 02     | Alternate             | Limited admin sees subset; permission change restricts active session.                 | Apply alternate branch; no unintended effect.                      |
| M9-R010         | 02     | Negative / failure    | Invalid token, revoked role or direct unauthorized request: deny.                      | Reject or recover without unauthorized or false successful result. |
| M9-R011         | 02     | Data / state          | Credential verifier edits flag                                                         | Denied without privilege                                           |
| M9-R012         | 02     | Security / permission | Old token after role removal                                                           | Denied                                                             |
| M9-R013         | 02     | Data / state          | Browser cache after logout                                                             | No leak.                                                           |
| M9-R014         | 03     | Happy                 | Verification privileges; valid input                                                   | Execute main flow; confirm actual authorized outcome.              |
| M9-R015         | 03     | Alternate             | No matching items; large list bounded.                                                 | Apply alternate branch; no unintended effect.                      |
| M9-R016         | 03     | Negative / failure    | Invalid filter or retrieval failure: safe error.                                       | Reject or recover without unauthorized or false successful result. |
| M9-R017         | 03     | Data / state          | Abandoned OTP                                                                          | No permanent application                                           |
| M9-R018         | 03     | Data / state          | Pending and approved                                                                   | Correct grouping                                                   |
| M9-R019         | 03     | Failure / recovery    | Failure                                                                                | Not empty.                                                         |
| M9-R020         | 04     | Happy                 | Existing submitted application; valid input                                            | Execute main flow; confirm actual authorized outcome.              |
| M9-R021         | 04     | Alternate             | Missing or conflicting evidence: unresolved/reject per policy.                         | Apply alternate branch; no unintended effect.                      |
| M9-R022         | 04     | Negative / failure    | Corrupted file, changed evidence or storage failure: no approval.                      | Reject or recover without unauthorized or false successful result. |
| M9-R023         | 04     | Data / state          | Duplicate licence                                                                      | Review policy                                                      |
| M9-R024         | 04     | Boundary / negative   | Expired credential                                                                     | Approved rule                                                      |
| M9-R025         | 04     | Data / state          | Another applicant file                                                                 | Denied.                                                            |
| M9-R026         | 05     | Happy                 | Reviewed evidence; valid input                                                         | Execute main flow; confirm actual authorized outcome.              |
| M9-R027         | 05     | Alternate             | Satisfactory, failed or unresolved under policy.                                       | Apply alternate branch; no unintended effect.                      |
| M9-R028         | 05     | Negative / failure    | Unauthorized actor, missing reason, conflicting decision or write failure: deny.       | Reject or recover without unauthorized or false successful result. |
| M9-R029         | 05     | Data / state          | Evidence changed mid-review                                                            | Recheck                                                            |
| M9-R030         | 05     | Concurrency           | Two verifiers disagree                                                                 | Approved conflict rule                                             |
| M9-R031         | 05     | Security / permission | Practitioner self-verifies                                                             | Denied.                                                            |
| M9-R032         | 06     | Happy                 | Eligible pending application; valid input                                              | Execute main flow; confirm actual authorized outcome.              |
| M9-R033         | 06     | Alternate             | Already approved: return actual state.                                                 | Apply alternate branch; no unintended effect.                      |
| M9-R034         | 06     | Negative / failure    | Missing verification, conflicting decision or activation failure: no partial approval. | Reject or recover without unauthorized or false successful result. |
| M9-R035         | 06     | Data / state          | OTP only                                                                               | Denied                                                             |
| M9-R036         | 06     | Concurrency           | Approve/reject race                                                                    | One decision                                                       |
| M9-R037         | 06     | Data / state          | Approved                                                                               | Login eligible                                                     |
| M9-R038         | 06     | Data / state          | Failed activation                                                                      | Consistent rollback.                                               |
| M9-R039         | 07     | Happy                 | Pending application; valid input                                                       | Execute main flow; confirm actual authorized outcome.              |
| M9-R040         | 07     | Alternate             | Cancel; already rejected: resolve state.                                               | Apply alternate branch; no unintended effect.                      |
| M9-R041         | 07     | Negative / failure    | Missing reason, approved target or concurrent approval: reject request.                | Reject or recover without unauthorized or false successful result. |
| M9-R042         | 07     | Boundary / negative   | Reason empty                                                                           | Denied                                                             |
| M9-R043         | 07     | Data / state          | Already approved                                                                       | Use suspension policy                                              |
| M9-R044         | 07     | Data / state          | Corrected resubmission same contact                                                    | Approved retry flow.                                               |
| M9-R045         | 08     | Happy                 | Pending institution; valid input                                                       | Execute main flow; confirm actual authorized outcome.              |
| M9-R046         | 08     | Alternate             | Reject with reason; insufficient evidence non-operational.                             | Apply alternate branch; no unintended effect.                      |
| M9-R047         | 08     | Negative / failure    | Self-approval, duplicate or activation failure: deny/recover.                          | Reject or recover without unauthorized or false successful result. |
| M9-R048         | 08     | Data / state          | Pending hospital creates client                                                        | Denied                                                             |
| M9-R049         | 08     | Data / state          | Conflicting reviewers                                                                  | One decision                                                       |
| M9-R050         | 08     | Failure / recovery    | Initial admin failure                                                                  | No partial activation.                                             |
| M9-R051         | 09     | Happy                 | Account management scope; valid input                                                  | Execute main flow; confirm actual authorized outcome.              |
| M9-R052         | 09     | Alternate             | No matches; dual-role account displayed accurately.                                    | Apply alternate branch; no unintended effect.                      |
| M9-R053         | 09     | Negative / failure    | Unauthorized scope or DB failure: deny/error.                                          | Reject or recover without unauthorized or false successful result. |
| M9-R054         | 09     | Security / permission | Secrets                                                                                | Excluded                                                           |
| M9-R055         | 09     | Data / state          | Clinical history without authority                                                     | Denied                                                             |
| M9-R056         | 09     | Data / state          | Failed search                                                                          | Not empty.                                                         |
| M9-R057         | 10     | Happy                 | Eligible account target; valid input                                                   | Execute main flow; confirm actual authorized outcome.              |
| M9-R058         | 10     | Alternate             | Already suspended; dual-role scope depends on approved policy.                         | Apply alternate branch; no unintended effect.                      |
| M9-R059         | 10     | Negative / failure    | Prohibited target, concurrent action or write failure: no false success.               | Reject or recover without unauthorized or false successful result. |
| M9-R060         | 10     | Security / permission | Old access/refresh token                                                               | Denied affected access                                             |
| M9-R061         | 10     | Data / state          | Doctor slots                                                                           | No new bookings                                                    |
| M9-R062         | 10     | Data / state          | Prior records                                                                          | Preserved                                                          |
| M9-R063         | 10     | Data / state          | Last admin                                                                             | Continuity policy.                                                 |
| M9-R064         | 11     | Happy                 | Suspended eligible account; valid input                                                | Execute main flow; confirm actual authorized outcome.              |
| M9-R065         | 11     | Alternate             | Ineligible =\> remain suspended; revoked roles remain revoked.                         | Apply alternate branch; no unintended effect.                      |
| M9-R066         | 11     | Negative / failure    | Rejected application, conflicting suspension, DB failure: deny.                        | Reject or recover without unauthorized or false successful result. |
| M9-R067         | 11     | Data / state          | Never-approved applicant                                                               | No bypass                                                          |
| M9-R068         | 11     | Data / state          | Revoked affiliation                                                                    | Still revoked                                                      |
| M9-R069         | 11     | Data / state          | Old revoked session                                                                    | No automatic restoration.                                          |
| M9-R070         | 12     | Happy                 | Eligible institutional target; valid input                                             | Execute main flow; confirm actual authorized outcome.              |
| M9-R071         | 12     | Alternate             | Other affiliations remain; reactivation reassesses independently.                      | Apply alternate branch; no unintended effect.                      |
| M9-R072         | 12     | Negative / failure    | Unauthorized self-reactivation or partial enforcement: deny/recover.                   | Reject or recover without unauthorized or false successful result. |
| M9-R073         | 12     | Security / permission | Old staff/API token                                                                    | Denied                                                             |
| M9-R074         | 12     | Data / state          | Patient history                                                                        | Retained                                                           |
| M9-R075         | 12     | Data / state          | Revoked client after reactivate                                                        | Still revoked.                                                     |
| M9-R076         | 13     | Happy                 | Configuration read privilege; valid input                                              | Execute main flow; confirm actual authorized outcome.              |
| M9-R077         | 13     | Alternate             | No configurable flags; protected controls read-only if approved.                       | Apply alternate branch; no unintended effect.                      |
| M9-R078         | 13     | Negative / failure    | Unauthorized or unavailable configuration: deny/error.                                 | Reject or recover without unauthorized or false successful result. |
| M9-R079         | 13     | Security / permission | Secrets                                                                                | Excluded                                                           |
| M9-R080         | 13     | Failure / recovery    | Query failure                                                                          | No fabricated defaults                                             |
| M9-R081         | 13     | Security / permission | Unprivileged reviewer                                                                  | Denied.                                                            |
| M9-R082         | 14     | Happy                 | Valid configurable key; valid input                                                    | Execute main flow; confirm actual authorized outcome.              |
| M9-R083         | 14     | Alternate             | Already effective: no extra effect; protected setting: reject.                         | Apply alternate branch; no unintended effect.                      |
| M9-R084         | 14     | Negative / failure    | Unknown key, invalid value, concurrent update or propagation failure: deny/recover.    | Reject or recover without unauthorized or false successful result. |
| M9-R085         | 14     | Data / state          | Disable consent/audit/mandatory P2 crisis gate                                         | Denied                                                             |
| M9-R086         | 14     | Security / permission | Direct API after feature disabled                                                      | Policy enforced                                                    |
| M9-R087         | 14     | Data / state          | Maintenance mode                                                                       | Approved scope TBD.                                                |
| M9-R088         | 15     | Happy                 | Scoped audit privilege; valid input                                                    | Execute main flow; confirm actual authorized outcome.              |
| M9-R089         | 15     | Alternate             | No matches; exclude out-of-scope rows.                                                 | Apply alternate branch; no unintended effect.                      |
| M9-R090         | 15     | Negative / failure    | Invalid range, unauthorized or failed query: error/deny.                               | Reject or recover without unauthorized or false successful result. |
| M9-R091         | 15     | Data / state          | Search itself                                                                          | Logged                                                             |
| M9-R092         | 15     | Data / state          | Update/delete                                                                          | Denied                                                             |
| M9-R093         | 15     | Security / permission | Secret/PHI                                                                             | Protected.                                                         |
| M9-R094         | 16     | Happy                 | Pending MPI task; valid input                                                          | Execute main flow; confirm actual authorized outcome.              |
| M9-R095         | 16     | Alternate             | Different patients: keep separate; insufficient evidence: defer.                       | Apply alternate branch; no unintended effect.                      |
| M9-R096         | 16     | Negative / failure    | Unauthorized or stale task: deny/review.                                               | Reject or recover without unauthorized or false successful result. |
| M9-R097         | 16     | Data / state          | Ordinary admin                                                                         | Denied                                                             |
| M9-R098         | 16     | Data / state          | Task resolved elsewhere                                                                | Refresh                                                            |
| M9-R099         | 16     | Data / state          | Conflicting evidence                                                                   | No unsafe merge.                                                   |
| M9-R100         | 17     | Happy                 | Confirmed eligible duplicate; valid input                                              | Execute main flow; confirm actual authorized outcome.              |
| M9-R101         | 17     | Alternate             | Dual-active conflict blocked; identifier conflict review.                              | Apply alternate branch; no unintended effect.                      |
| M9-R102         | 17     | Negative / failure    | Self-merge, concurrent stale task or transaction failure: rollback.                    | Reject or recover without unauthorized or false successful result. |
| M9-R103         | 17     | Data / state          | Dual-active                                                                            | Block                                                              |
| M9-R104         | 17     | Concurrency           | Double-click                                                                           | One merge                                                          |
| M9-R105         | 17     | Failure / recovery    | Partial update failure                                                                 | No success.                                                        |
| M9-R106         | 18     | Happy                 | Eligible recorded history; valid input                                                 | Execute main flow; confirm actual authorized outcome.              |
| M9-R107         | 18     | Alternate             | Later conflict=\>Explicit failure; already reversed=\>No repeat.                       | Apply alternate branch; no unintended effect.                      |
| M9-R108         | 18     | Negative / failure    | Missing map, unauthorized or dependency failure: rollback.                             | Reject or recover without unauthorized or false successful result. |
| M9-R109         | 18     | Data / state          | Undo exact mapping                                                                     | Restored                                                           |
| M9-R110         | 18     | Concurrency           | Concurrent undo                                                                        | One                                                                |
| M9-R111         | 18     | Data / state          | New later records                                                                      | Policy/conflict.                                                   |
| M9-R112         | 19     | Happy                 | Verified destination; valid input                                                      | Execute main flow; confirm actual authorized outcome.              |
| M9-R113         | 19     | Alternate             | Encounter cascade under policy; uncertain destination: no move.                        | Apply alternate branch; no unintended effect.                      |
| M9-R114         | 19     | Negative / failure    | Wrong patient, unauthorized or failed reassignment: deny/rollback.                     | Reject or recover without unauthorized or false successful result. |
| M9-R115         | 19     | Security / permission | Old patient document access                                                            | Denied                                                             |
| M9-R116         | 19     | Failure / recovery    | FHIR correction fails                                                                  | Recovery                                                           |
| M9-R117         | 19     | Data / state          | Ordinary admin                                                                         | Denied.                                                            |
| M9-R118         | 20     | Happy                 | Scoped history privilege; valid input                                                  | Execute main flow; confirm actual authorized outcome.              |
| M9-R119         | 20     | Alternate             | No history; reversed merge shows both events.                                          | Apply alternate branch; no unintended effect.                      |
| M9-R120         | 20     | Negative / failure    | Unauthorized or unavailable: deny/error.                                               | Reject or recover without unauthorized or false successful result. |
| M9-R121         | 20     | Data / state          | History tamper                                                                         | Denied                                                             |
| M9-R122         | 20     | Data / state          | Merge/undo                                                                             | Both attributable                                                  |
| M9-R123         | 20     | Security / permission | Wrong scope                                                                            | No exposure.                                                       |
| M9-R124         | 21     | Happy                 | Uncertain prior operation; valid input                                                 | Execute main flow; confirm actual authorized outcome.              |
| M9-R125         | 21     | Alternate             | Response lost after commit; rollback retry.                                            | Apply alternate branch; no unintended effect.                      |
| M9-R126         | 21     | Negative / failure    | Changed request, revoked permission or unknown outcome: deny/recover.                  | Reject or recover without unauthorized or false successful result. |
| M9-R127         | 21     | Data / state          | Repeated approval                                                                      | One effect                                                         |
| M9-R128         | 21     | Failure / recovery    | Flag timeout                                                                           | Read actual state                                                  |
| M9-R129         | 21     | Failure / recovery    | Restart mid-merge                                                                      | Resolve before retry                                               |
| M9-R130         | 21     | Failure / recovery    | Audit failure                                                                          | Approved policy.                                                   |

## 5\. State and data checks

**Logical states and valid / invalid transitions:** Application pending → approved/rejected; active account → suspended → eligible active; organization equivalent; verification status distinct from account; feature flag approved value changes; merge committed/reversed; invalid self-approval, bypass, contradictory decisions or audit edits.

Physical enum values, transitions and API contracts must be verified against actual Prisma schema and code. Invalid transitions are rejected; undefined ones are blocked.

| **Field / group**                                                                     | **Validation and boundary coverage**                                                                                       |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Admin login/MFA/session/permission                                                    | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| application/practitioner/evidence ID, verification outcome, reviewer, reason and time | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| account/org status and target                                                         | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| flag key/value/previous/actor/time                                                    | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| audit filters/scope                                                                   | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| MPI source/target/map/reason                                                          | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |
| exact enums and limits TBD.                                                           | Positive fixture; null/empty, malformed, min/max (where applicable), unauthorized modification and failure; apply U01–U05. |

## 6\. Non-functional scenarios

| **NFR** | **Verification / target from V6**                                             |
| ------- | ----------------------------------------------------------------------------- |
| NFR-01  | Inspect endpoint configuration and reject plaintext requests                  |
| NFR-02  | Inspect data inventory against API and UI fields                              |
| NFR-03  | Inspect database, object storage, backup settings and key access              |
| NFR-04  | Run role/tenant/scope tests including service identities                      |
| NFR-05  | Normal and privileged app-role write/delete tests fail                        |
| NFR-10  | Inspect module boundaries and automated dependency checks                     |
| NFR-11  | Review screen fixtures for each supported form; no clipped text               |
| NFR-12  | Contract regression tests for existing version                                |
| NFR-17  | Perform restore drill; verify record integrity; target pending                |
| NFR-18  | Inspect backup schedule and simulate restore; target pending                  |
| NFR-19  | Scan repository/build; inspect secret store and rotation                      |
| NFR-23  | Security report and signed exception record; no clinical release on exception |
| NFR-28  | Inspect stored values and logs; secret key excluded from database and client  |
| NFR-30  | Unsupported, oversized and malicious fixture rejected or quarantined          |

Module-specific latency, query and capacity targets not given in the SRS must be approved. No performance claim is made.

## 7\. Traceability matrix

| **Requirement** | **Use case(s)**                                  | **Scenario range(s)**                                           |
| --------------- | ------------------------------------------------ | --------------------------------------------------------------- |
| FR-098          | UC-M9-03, UC-M9-04, UC-M9-05, UC-M9-21           | M9-R014–019; M9-R020–025; M9-R026–031; M9-R124–130              |
| FR-099          | UC-M9-06, UC-M9-08, UC-M9-21                     | M9-R032–038; M9-R045–050; M9-R124–130                           |
| FR-100          | UC-M9-07, UC-M9-08, UC-M9-21                     | M9-R039–044; M9-R045–050; M9-R124–130                           |
| FR-101          | UC-M9-09, UC-M9-10, UC-M9-11, UC-M9-12, UC-M9-21 | M9-R051–056; M9-R057–063; M9-R064–069; M9-R070–075; M9-R124–130 |
| FR-103          | UC-M9-13, UC-M9-14, UC-M9-21                     | M9-R076–081; M9-R082–087; M9-R124–130                           |

Cross-module links: FR-037, FR-062, FR-097, FR-104, FR-105, FR-111, FR-112, FR-160, FR-173. Primary ownership remains with the SRS module. Review all proposed workflows for a dedicated FR if not explicitly established.

## 8\. Open questions / gaps / risks

| **Decision ID** | **Decision or unresolved risk**                                 | **Status** |
| --------------- | --------------------------------------------------------------- | ---------- |
| M9-G01          | Admin provisioning and granular roles                           | Open       |
| M9-G02          | MFA recovery                                                    | Open       |
| M9-G03          | Professional evidence/issuers/expiry and verification authority | Open       |
| M9-G04          | Verifier vs approver separation                                 | Open       |
| M9-G05          | Application status and rejected resubmission                    | Open       |
| M9-G06          | Evidence changes                                                | Open       |
| M9-G07          | Organization proof/initial admin                                | Open       |
| M9-G08          | Account vs role suspension and old tokens                       | Open       |
| M9-G09          | Last admin                                                      | Open       |
| M9-G10          | Existing appointments                                           | Open       |
| M9-G11          | Flags and maintenance behavior/propagation                      | Open       |
| M9-G12          | Audit scope/masking/retention/failure                           | Open       |
| M9-G13          | MPI privileges                                                  | Open       |
| M9-G14          | Communication and recovery.                                     | Open       |

Critical risks are wrong clinical ownership, privacy exposure, invalid eligibility, duplicated or partially committed operations and loss of provenance. All relevant policy decisions require approval before related acceptance tests can pass.

## 9\. Self-review and acceptance

| **Review criterion**         | **Disposition**                                                        |
| ---------------------------- | ---------------------------------------------------------------------- |
| Direct requirements mapped   | 5/5 mapped; verify approved baseline.                                  |
| Use cases and paths          | 21 cases; 130 grouped scenario rows plus shared families.              |
| Fields / roles / transitions | Design-level coverage; expand fixtures against final schemas and RBAC. |
| Cross-module dependencies    | Listed; test real integrations.                                        |
| Policy gaps                  | Open; no invented acceptance results.                                  |
| Execution                    | Not run; no repository, schema, deployment or test verification.       |

Acceptance: approved scope and decisions; all direct requirement scenarios and relevant shared families pass with recorded evidence; no release-blocking defects; dependent workflows verified on synthetic staging.

# M10 — Application Polish and Technical QA

FYP-I cross-module quality gate | No new major business functionality | Not run

## 1\. Scope and acceptance approach

Verify the integrated patient mobile application, practitioner interfaces, organization portal, separate admin portal and backend. Retain working features; fix only confirmed gaps. Use the existing stack and tooling; inspect actual scripts and avoid unnecessary installations or infrastructure. The original M10 plan calls for localization, RTL, offline indication, secure token storage and staging smoke testing. Offline ICE is optional; Roman Urdu UI scope requires a decision. Full offline synchronization, AI and later-phase features are excluded.

## 2\. Technical and usability checklist

### UI/UX and navigation

| **Check ID** | **Verification item**                                                                                                               | **Status** |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Q-01.01      | Consistent typography, spacing, buttons, forms, tables, dialogs and navigation across clients.                                      | Not run    |
| Q-01.02      | Supported mobile and desktop widths: no clipping, overflow or overlap; accessible contrast, readable text and keyboard interaction. | Not run    |
| Q-01.03      | Correct role-aware navigation, refresh/back behavior, direct URLs and screen transitions.                                           | Not run    |
| Q-01.04      | Required labels, input keyboard types, field-specific errors, password visibility where supported, and form recovery.               | Not run    |
| Q-01.05      | Loading, empty, failure, success and cancellation states distinguish actual outcomes.                                               | Not run    |
| Q-01.06      | Duplicate submission prevention and confirmation of destructive actions.                                                            | Not run    |
| Q-01.07      | Consistent dates, time zones, currency, clinical units, and patient-versus-provider provenance.                                     | Not run    |
| Q-01.08      | All enabled actions perform real operations; no mock data, unfinished controls or development-only UI in release.                   | Not run    |

### Localization and connectivity

| **Check ID** | **Verification item**                                                                                                                                                                                             | **Status** |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Q-02.01      | English and Urdu strings complete; Urdu RTL; Roman Urdu LTR wherever approved.                                                                                                                                    | Not run    |
| Q-02.02      | No missing translation keys, placeholder leakage or clipped long text; mixed Urdu/English numbers and IDs correct.                                                                                                | Not run    |
| Q-02.03      | Language preference and entered form data retained appropriately across language changes.                                                                                                                         | Not run    |
| Q-02.04      | Offline indicator, weak/unstable connectivity and safe retry; no unsupported offline writes.                                                                                                                      | Not run    |
| Q-02.05      | Authenticated ICE card: optional offline cache only under approved encryption, staleness, account-switch and logout policy.                                                                                       | Not run    |
| Q-02.06      | Connection drops at login, OTP, PHR write, booking, upload, export and administrative operations do not falsely succeed.                                                                                          | Not run    |
| Q-02.07      | App closes or restarts during processing: determine actual committed outcome.                                                                                                                                     | Not run    |
| Q-02.08      | Hospital API and storage outage isolated from independent PHR functions; expired tokens handled without refresh loops.                                                                                            | Not run    |
| Q-02.09      | Safe API errors: 400 validation, 401 authentication, 403 permissions, 404 unavailable, 409 conflict, 413 file limit, 422 if contract supports, 429 limit, 500/503 safe general error; no stack traces or secrets. | Not run    |

### Authentication, security and privacy

| **Check ID** | **Verification item**                                                                                                                              | **Status** |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Q-03.01      | OTP before permanent patient/practitioner registration; abandoned OTP does not permanently block contact reuse; invalid/expired/reused OTP denied. | Not run    |
| Q-03.02      | Practitioner approval required before professional login; pending/rejected/suspended directory and booking restrictions.                           | Not run    |
| Q-03.03      | Admin MFA enforced at API; no incomplete MFA session; secure account recovery and role provisioning.                                               | Not run    |
| Q-03.04      | Password hashes, scoped service credentials, secret returned once, safe token storage, refresh, logout and revocation.                             | Not run    |
| Q-03.05      | Current role/membership/account status enforced even with stale tokens; dual-role switching and tenant switching no leakage.                       | Not run    |
| Q-03.06      | Every protected endpoint uses central authorization; deny forged IDs, protected fields, scope/tenant/purpose errors.                               | Not run    |
| Q-03.07      | Read vs submission grants separate; expiry, withdrawal and in-flight disclosure verified.                                                          | Not run    |
| Q-03.08      | RLS and parallel connection contexts prevent cross-tenant/patient leakage; protected identifier keyed hashing throughout logs and JSON.            | Not run    |
| Q-03.09      | Private object storage and backend-only retrieval; reject/quarantine unsupported, oversized and malicious files.                                   | Not run    |
| Q-03.10      | TLS, approved encryption at rest, dependency and secret review; no real patient data in tests.                                                     | Not run    |
| Q-03.11      | Injection fixtures, privilege escalation, audit tampering and unsafe feature-flag changes denied.                                                  | Not run    |
| Q-03.12      | Inspect browser/mobile caches, temporary files, logs, exports and backup handling for sensitive data.                                              | Not run    |

### Backend (NestJS, Prisma, PostgreSQL)

| **Check ID** | **Verification item**                                                                                               | **Status** |
| ------------ | ------------------------------------------------------------------------------------------------------------------- | ---------- |
| Q-04.01      | Production build, TypeScript, lint and relevant unit/integration/E2E suites pass.                                   | Not run    |
| Q-04.02      | DTOs and clinical validation conform to approved fields/units; safe consistent error envelope.                      | Not run    |
| Q-04.03      | Module services and repository boundaries documented; one FHIR writer and central policy.                           | Not run    |
| Q-04.04      | Migrations apply to clean and existing isolated test database; constraints, indexes and foreign keys verified.      | Not run    |
| Q-04.05      | Atomic booking/identity/clinical writes; object-store reconciliation; request-key uniqueness and payload conflicts. | Not run    |
| Q-04.06      | Audit attribution, RLS, bounded queries and current eligibility verified directly.                                  | Not run    |
| Q-04.07      | Environment separation, configuration and health endpoint accurate; dependency review and no unnecessary services.  | Not run    |

### Flutter application

| **Check ID** | **Verification item**                                                                                 | **Status** |
| ------------ | ----------------------------------------------------------------------------------------------------- | ---------- |
| Q-05.01      | Flutter analysis, tests and supported release build pass; actual runtime on device/emulator.          | Not run    |
| Q-05.02      | Feature-first boundaries, Riverpod state and GoRouter route protections; no stale role/account data.  | Not run    |
| Q-05.03      | Real API integration, secure token handling, logout, refresh and session restoration.                 | Not run    |
| Q-05.04      | Camera/gallery permission, background/foreground lifecycle and recovery; no unhandled runtime errors. | Not run    |
| Q-05.05      | English/Urdu/RTL and supported devices verified.                                                      | Not run    |

### Next.js doctor, organization and admin portals

| **Check ID** | **Verification item**                                                                                   | **Status** |
| ------------ | ------------------------------------------------------------------------------------------------------- | ---------- |
| Q-06.01      | Production builds, lint/type checks and actual browser execution pass.                                  | Not run    |
| Q-06.02      | Doctor/organization/admin route guards and API authorization; session refresh/logout verified.          | Not run    |
| Q-06.03      | Direct URL, page refresh, navigation, forms, table search/filter/pagination and responsive layout work. | Not run    |
| Q-06.04      | Tenant selection and role changes clear stale context; no secrets in browser bundles/cache.             | Not run    |
| Q-06.05      | Actual browser journeys use backend data; no unresolved application runtime errors.                     | Not run    |

### Release and evidence

| **Check ID** | **Verification item**                                                                                                                                                           | **Status** |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| Q-07.01      | All applicable approved P1 FRs and NFRs tested; relevant U01–U14 fixtures instantiated.                                                                                         | Not run    |
| Q-07.02      | High-severity security findings block release except formally authorized synthetic-only exception under NFR-23; critical patient-safety/ownership defects block affected route. | Not run    |
| Q-07.03      | Integrated staging smoke, restore drill, measured performance and test evidence recorded.                                                                                       | Not run    |
| Q-07.04      | Existing reviewed PR/branch workflow used; no direct unauthorized promotion; confirm actual integration policy.                                                                 | Not run    |
| Q-07.05      | No claim of clinical or commercial production readiness from a successful synthetic demo.                                                                                       | Not run    |

## 3\. Suggested verification commands

Inspect existing package scripts and environment before running. Commands below are examples for the reported stack, not verified repository commands. Do not install tools or alter live databases solely to run this checklist.

| **Component**            | **Suggested command / check**                                                                  |
| ------------------------ | ---------------------------------------------------------------------------------------------- |
| Backend                  | npm run lint; npm run build; npm test; npm run test:e2e (if configured)                        |
| Prisma                   | npx prisma validate; npx prisma migrate status (isolated database; use existing installed CLI) |
| Flutter                  | flutter analyze; flutter test; flutter build apk --release (if Android target approved)        |
| Doctor / org / admin web | npm run lint; npm run build; configured type-check and E2E scripts                             |
| Browser E2E              | npx playwright test only if already configured; verify actual supported browsers               |

## 4\. Integrated end-to-end regression matrix

| **Test ID** | **Modules** | **Journey / condition**                                       | **Expected result**                            |
| ----------- | ----------- | ------------------------------------------------------------- | ---------------------------------------------- |
| E2E-01      | M1          | Patient registration → OTP → login → profile                  | Verified patient account works                 |
| E2E-02      | M1          | Abandoned OTP → same-contact registration retry               | No permanent duplicate identifier blockage     |
| E2E-03      | M1/M9       | Practitioner registration → OTP → evidence → approval → login | Professional login only after approval         |
| E2E-04      | M1/M9       | Professional rejection → login attempt                        | Denied                                         |
| E2E-05      | M1          | Dual-role account → switch role                               | Correct role without second account            |
| E2E-06      | M4          | BP/glucose/weight → histories and BMI                         | Values/units/time/calculation correct          |
| E2E-07      | M4          | Condition/allergy → summary/ICE                               | Accurate available data; no fabricated absence |
| E2E-08      | M4          | Medication → adherence → history                              | Correct occurrence and source                  |
| E2E-09      | M4/M6       | Report upload → viewer → timeline                             | Complete authorized document                   |
| E2E-10      | M6          | Prescription capture → upload → retrieval                     | Stored file correct                            |
| E2E-11      | M2/M4/M6    | Grant read consent → practitioner view                        | Only authorized categories                     |
| E2E-12      | M2/M4/M6    | Withdraw consent → subsequent retrieval                       | Affected access denied                         |
| E2E-13      | M2/M6       | Withdraw during active retrieval                              | Approved disclosure boundary enforced          |
| E2E-14      | M7          | Availability → independent patient booking                    | Atomic confirmation                            |
| E2E-15      | M7          | Two patients reserve same slot simultaneously                 | Exactly one succeeds                           |
| E2E-16      | M7          | Cancel → another patient reserves released eligible slot      | No incorrect release                           |
| E2E-17      | M4/M7       | Assigned practitioner completes actual consultation           | Valid completion evidence                      |
| E2E-18      | M1/M8/M9    | Organization registration → approval → access                 | Eligible organization activated                |
| E2E-19      | M1/M8       | Staff onboarding → assign role → individual login             | Correct scoped membership                      |
| E2E-20      | M1/M8       | Practitioner requests affiliation → organization accepts      | Active only after prerequisites                |
| E2E-21      | M7/M8       | Revoke affiliation → old access/booking                       | Affected privileges denied                     |
| E2E-22      | M2/M3/M4/M8 | Submission grant → hospital adds clinical data                | Correct PHR/source/author                      |
| E2E-23      | M6/M8       | Institution uploads report → patient retrieves                | Correct provenance and authorization           |
| E2E-24      | M1/M5/M8    | Issue API client → authenticate                               | Scoped service token                           |
| E2E-25      | M2–M5/M8    | Demo Hospital X FHIR import → patient PHR                     | Actual separate-system exchange                |
| E2E-26      | M5/M8       | Identical import replay                                       | No duplicate effect                            |
| E2E-27      | M5/M8       | Changed payload same key                                      | Reject conflict                                |
| E2E-28      | M3–M5       | Patient authorized FHIR export                                | Valid R4 Bundle                                |
| E2E-29      | M3/M5/M9    | Ambiguous import → review                                     | No incorrect automatic attribution             |
| E2E-30      | M3–M6/M9    | Review duplicate → merge → combined history                   | Correct canonical ownership                    |
| E2E-31      | M3–M6/M9    | Undo merge → separate histories                               | Mapped associations restored                   |
| E2E-32      | M2–M6/M9    | Move incorrect record → verify both owners                    | Correct ownership; old access denied           |
| E2E-33      | M1/M7/M9    | Suspend doctor → old session/booking                          | Affected access and new booking denied         |
| E2E-34      | M1/M5/M8/M9 | Suspend hospital → staff/API attempts                         | Institutional restrictions enforced            |
| E2E-35      | M8/M9       | Reactivate hospital with revoked credentials                  | Independently revoked credentials stay revoked |
| E2E-36      | M9          | Change approved flag → direct API behavior                    | Effective backend setting                      |
| E2E-37      | M2/M9       | Patient access log → audit reviewer search                    | Scoped accurate evidence                       |
| E2E-38      | M4/M5/M8    | Hospital outage → manual PHR entry                            | Independent functionality works                |
| E2E-39      | M1–M6       | Logout A → login B on same device                             | No cross-account leakage                       |
| E2E-40      | M0–M9       | Restore staging backup → PHR and dependent records            | Consistent recovery                            |

These 40 journeys supplement the module-specific scenario rows. Tests depending on an unresolved business policy remain Blocked until approved. All are Not Run in this review.

## 5\. Non-functional requirements — complete P1 baseline

| **ID / type**           | **V6 draft requirement**                                                                                                                                           | **Verification / target**                                                     |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- |
| NFR-01 Security         | The system shall encrypt protected traffic in transit using TLS 1.2 or higher.                                                                                     | Inspect endpoint configuration and reject plaintext requests                  |
| NFR-02 Privacy          | The system shall restrict personal data collection to fields in the approved purpose-specific data inventory.                                                      | Inspect data inventory against API and UI fields                              |
| NFR-03 Security         | The system shall encrypt protected persistent data and backups at rest with approved key management.                                                               | Inspect database, object storage, backup settings and key access              |
| NFR-04 Access control   | The system shall deny protected requests by default unless the central authorization policy permits them.                                                          | Run role/tenant/scope tests including service identities                      |
| NFR-05 Audit integrity  | The system shall restrict audit event modification and deletion to the approved retention mechanism.                                                               | Normal and privileged app-role write/delete tests fail                        |
| NFR-06 Interoperability | The system shall validate exchanged clinical resources against the agreed FHIR R4 profiles.                                                                        | Validate representative export/import fixtures                                |
| NFR-07 Terminology      | The system shall encode supported clinical concepts using approved LOINC and ICD-10 codes and licensed SNOMED CT where applicable.                                 | Inspect mapped code system and version; unknown code handled explicitly       |
| NFR-08 Performance      | The system shall return normal PHR read responses within a proposed p95 of 2 seconds at 50 concurrent synthetic users on agreed staging infrastructure.            | Load test for 15 minutes; report dataset, hardware and p95; target pending    |
| NFR-09 Availability     | The system shall maintain independent PHR functions during an external hospital API outage.                                                                        | Simulate external outage; PHR reads and manual entry still work               |
| NFR-10 Maintainability  | The system shall expose module dependencies through documented service or API contracts.                                                                           | Inspect module boundaries and automated dependency checks                     |
| NFR-11 Localization     | The system shall support English and Urdu UI including right-to-left layouts and Roman Urdu intake.                                                                | Review screen fixtures for each supported form; no clipped text               |
| NFR-12 API stability    | The system shall publish breaking external API changes under a new API version.                                                                                    | Contract regression tests for existing version                                |
| NFR-17 Resilience       | The system shall restore the staging PHR database from a tested encrypted backup within a proposed 4-hour recovery target.                                         | Perform restore drill; verify record integrity; target pending                |
| NFR-18 Resilience       | The system shall limit staging recovery point loss to a proposed 24 hours.                                                                                         | Inspect backup schedule and simulate restore; target pending                  |
| NFR-19 Security         | The system shall keep deployment secrets out of source code and client bundles.                                                                                    | Scan repository/build; inspect secret store and rotation                      |
| NFR-22 Scalability      | The system shall support onboarding an additional organization without modification of existing organization records or core schema.                               | Demonstrate new tenant with isolated data                                     |
| NFR-23 Security         | The system shall prevent release with unresolved high-severity security findings unless formally risk-accepted by designated authority for synthetic-only testing. | Security report and signed exception record; no clinical release on exception |
| NFR-28 Privacy          | The system shall store national identity numbers using approved keyed hashing rather than plaintext storage in the identity registry.                              | Inspect stored values and logs; secret key excluded from database and client  |
| NFR-30 Security         | The system shall validate uploaded file types and sizes against approved allowlists before making them accessible.                                                 | Unsupported, oversized and malicious fixture rejected or quarantined          |

The proposed PHR-read target is p95 ≤ 2 seconds at 50 concurrent synthetic users over 15 minutes on agreed staging infrastructure. Proposed restoration target is 4 hours; proposed recovery-point loss is 24 hours. Do not apply these to unrelated endpoints or claim they are measured. Other load, upload, FHIR, directory and audit thresholds require approval.

## 6\. Testing levels and defect management

| **Level**               | **Evidence required**                                                       |
| ----------------------- | --------------------------------------------------------------------------- |
| Unit                    | Validation, calculations, business rules, state transitions                 |
| Integration             | Real isolated DB, RLS, storage, FHIR, consent and identity links            |
| E2E                     | Complete supported mobile/web/admin journeys and API exchange               |
| Security                | Negative roles/scopes/tenant, tampered inputs, privacy and revocation races |
| Concurrency / recovery  | Parallel requests, interruption, retry, rollback and restore                |
| Regression / acceptance | Re-run affected module and integrated journeys after every correction       |

| **Severity** | **Example and proposed gate**                                                                         |
| ------------ | ----------------------------------------------------------------------------------------------------- |
| Critical     | Wrong patient ownership, authentication bypass or clinical-data leakage: block release.               |
| High         | Double booking, failed consent withdrawal or incomplete clinical persistence: block affected release. |
| Medium       | Recoverable non-critical workflow/display defect: review and prioritize.                              |
| Low          | Minor cosmetic issue: record and resolve appropriately.                                               |

Execution record: test ID, requirement, module, environment, commit/build, synthetic fixture, expected result, actual result, Pass/Fail/Blocked/Not Run, evidence, defect reference and verifier. A test is not passed merely because its scenario exists.

## 7\. Release workflow

1\. Inspect approved requirements and actual code. 2. Reproduce confirmed defects and add regression coverage. 3. Make the minimum necessary correction using the approved member branch. 4. Run targeted tests and cross-module regression. 5. Review the PR through the agreed team process. 6. Integrate and deploy to isolated staging. 7. Execute actual E2E, security, load and smoke checks. 8. Record evidence and obtain approval before release promotion. The older plan prescribes a 10-minute staging smoke run, but the actual branch and release policy must be confirmed.

## 8\. Open QA decisions

| **Decision** | **Required clarification**                                          |
| ------------ | ------------------------------------------------------------------- |
| M10-G01      | Full Roman Urdu UI versus intake-only scope                         |
| M10-G02      | Supported Android/iOS devices, web browsers and screen sizes        |
| M10-G03      | Offline ICE and protected local-cache policy                        |
| M10-G04      | Approved performance, file/query limits and test coverage           |
| M10-G05      | Accessibility criteria and exact release/branch policy              |
| M10-G06      | Backup/recovery targets and isolated staging readiness              |
| M10-G07      | All critical unresolved M1–M9 business decisions and actual results |

## 9\. Final acceptance

All mandatory approved FRs and NFRs pass with evidence; all enabled client journeys work with actual backend; no prohibited unresolved security or data-integrity defect; reviewed PRs and staging smoke pass; approved gaps and known limitations recorded. No execution has been performed for this document.

# Appendix A — Consolidated functional traceability

The primary module comes from the V6 phase/trace field. Supporting links in other chapters do not replace direct ownership. All rows start Not Run. Scenario ranges are local to this consolidation; refer to the earlier chat for historical IDs.

| **FR** | **Owner** | **Primary use cases**                                                | **Scenario ranges**                                                                       | **Status** |
| ------ | --------- | -------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ---------- |
| FR-001 | M1        | UC-M1-01, UC-M1-02, UC-M1-03                                         | M1-R001–007; M1-R008–014; M1-R015–021                                                     | Not run    |
| FR-002 | M1        | UC-M1-04, UC-M1-16, UC-M1-17, UC-M1-18                               | M1-R022–028; M1-R100–105; M1-R106–111; M1-R112–117                                        | Not run    |
| FR-003 | M1        | UC-M1-05                                                             | M1-R029–035                                                                               | Not run    |
| FR-004 | M4        | UC-M4-01                                                             | M4-R001–006                                                                               | Not run    |
| FR-005 | M4        | UC-M4-02                                                             | M4-R007–012                                                                               | Not run    |
| FR-006 | M4        | UC-M4-03                                                             | M4-R013–018                                                                               | Not run    |
| FR-007 | M4        | UC-M4-04                                                             | M4-R019–024                                                                               | Not run    |
| FR-017 | M4        | UC-M4-06                                                             | M4-R031–036                                                                               | Not run    |
| FR-018 | M4        | UC-M4-07, UC-M4-19                                                   | M4-R037–042; M4-R110–115                                                                  | Not run    |
| FR-019 | M4        | UC-M4-09                                                             | M4-R049–054                                                                               | Not run    |
| FR-020 | M4        | UC-M4-10                                                             | M4-R055–060                                                                               | Not run    |
| FR-021 | M4        | UC-M4-11                                                             | M4-R061–066                                                                               | Not run    |
| FR-022 | M4        | UC-M4-12                                                             | M4-R067–073                                                                               | Not run    |
| FR-025 | M6        | UC-M6-01, UC-M6-04, UC-M6-05, UC-M6-06, UC-M6-07, UC-M6-10           | M6-R001–007; M6-R020–026; M6-R027–033; M6-R034–039; M6-R040–046; M6-R060–065              | Not run    |
| FR-026 | M6        | UC-M6-02, UC-M6-04, UC-M6-05, UC-M6-06, UC-M6-07, UC-M6-10           | M6-R008–013; M6-R020–026; M6-R027–033; M6-R034–039; M6-R040–046; M6-R060–065              | Not run    |
| FR-028 | M4        | UC-M4-14, UC-M4-15, UC-M4-16, UC-M4-19, UC-M4-20                     | M4-R080–085; M4-R086–091; M4-R092–097; M4-R110–115; M4-R116–121                           | Not run    |
| FR-029 | M4        | UC-M4-17, UC-M4-20                                                   | M4-R098–103; M4-R116–121                                                                  | Not run    |
| FR-030 | M4        | UC-M4-18, UC-M4-20                                                   | M4-R104–109; M4-R116–121                                                                  | Not run    |
| FR-031 | M2        | UC-M2-01, UC-M2-02, UC-M2-04                                         | M2-R001–007; M2-R008–013; M2-R020–025                                                     | Not run    |
| FR-032 | M2        | UC-M2-02, UC-M2-03                                                   | M2-R008–013; M2-R014–019                                                                  | Not run    |
| FR-033 | M2        | UC-M2-11                                                             | M2-R064–069                                                                               | Not run    |
| FR-034 | M5        | UC-M5-06, UC-M5-10, UC-M5-11, UC-M5-12                               | M5-R034–040; M5-R059–065; M5-R066–071; M5-R072–077                                        | Not run    |
| FR-035 | M2        | UC-M2-05                                                             | M2-R026–031                                                                               | Not run    |
| FR-037 | M3        | UC-M3-03, UC-M3-04, UC-M3-05                                         | M3-R013–019; M3-R020–025; M3-R026–031                                                     | Not run    |
| FR-054 | M7        | UC-M7-02                                                             | M7-R007–012                                                                               | Not run    |
| FR-055 | M7        | UC-M7-01                                                             | M7-R001–006                                                                               | Not run    |
| FR-056 | M7        | UC-M7-05, UC-M7-06, UC-M7-07, UC-M7-11, UC-M7-14, UC-M7-15, UC-M7-16 | M7-R027–032; M7-R033–040; M7-R041–046; M7-R066–072; M7-R086–091; M7-R092–097; M7-R098–103 | Not run    |
| FR-061 | M3        | UC-M3-01, UC-M3-03, UC-M3-06                                         | M3-R001–006; M3-R013–019; M3-R032–039                                                     | Not run    |
| FR-062 | M3        | UC-M3-08, UC-M3-10                                                   | M3-R047–053; M3-R060–066                                                                  | Not run    |
| FR-063 | M1        | UC-M1-02, UC-M1-03, UC-M1-06                                         | M1-R008–014; M1-R015–021; M1-R036–042                                                     | Not run    |
| FR-064 | M1        | UC-M1-07                                                             | M1-R043–048                                                                               | Not run    |
| FR-065 | M1        | UC-M1-02, UC-M1-09, UC-M1-16, UC-M1-17, UC-M1-18                     | M1-R008–014; M1-R056–062; M1-R100–105; M1-R106–111; M1-R112–117                           | Not run    |
| FR-066 | M1        | UC-M1-06, UC-M1-07, UC-M1-08                                         | M1-R036–042; M1-R043–048; M1-R049–055                                                     | Not run    |
| FR-067 | M1        | UC-M1-10                                                             | M1-R063–068                                                                               | Not run    |
| FR-068 | M1        | UC-M1-11                                                             | M1-R069–074                                                                               | Not run    |
| FR-069 | M1        | UC-M1-09, UC-M1-11, UC-M1-12                                         | M1-R056–062; M1-R069–074; M1-R075–080                                                     | Not run    |
| FR-070 | M7        | UC-M7-03, UC-M7-04, UC-M7-05                                         | M7-R013–020; M7-R021–026; M7-R027–032                                                     | Not run    |
| FR-072 | M7        | UC-M7-08                                                             | M7-R047–052                                                                               | Not run    |
| FR-079 | M8        | UC-M8-03, UC-M8-04                                                   | M8-R013–018; M8-R019–024                                                                  | Not run    |
| FR-080 | M1        | UC-M1-13, UC-M1-16, UC-M1-17, UC-M1-18                               | M1-R081–086; M1-R100–105; M1-R106–111; M1-R112–117                                        | Not run    |
| FR-081 | M8        | UC-M8-01, UC-M8-02                                                   | M8-R001–006; M8-R007–012                                                                  | Not run    |
| FR-082 | M8        | UC-M8-08, UC-M8-10                                                   | M8-R043–048; M8-R055–060                                                                  | Not run    |
| FR-083 | M8        | UC-M8-11                                                             | M8-R061–066                                                                               | Not run    |
| FR-084 | M2        | UC-M2-08                                                             | M2-R045–050                                                                               | Not run    |
| FR-085 | M8        | UC-M8-12, UC-M8-14                                                   | M8-R067–072; M8-R079–085                                                                  | Not run    |
| FR-086 | M6        | UC-M6-03, UC-M6-04, UC-M6-05, UC-M6-07, UC-M6-10                     | M6-R014–019; M6-R020–026; M6-R027–033; M6-R040–046; M6-R060–065                           | Not run    |
| FR-087 | M5        | UC-M5-02, UC-M5-07, UC-M5-08, UC-M5-09                               | M5-R007–013; M5-R041–046; M5-R047–052; M5-R053–058                                        | Not run    |
| FR-088 | M5        | UC-M5-02, UC-M5-04, UC-M5-07, UC-M5-08                               | M5-R007–013; M5-R020–025; M5-R041–046; M5-R047–052                                        | Not run    |
| FR-089 | M5        | UC-M5-01                                                             | M5-R001–006                                                                               | Not run    |
| FR-090 | M2        | UC-M2-06, UC-M2-07                                                   | M2-R032–038; M2-R039–044                                                                  | Not run    |
| FR-097 | M1        | UC-M1-16, UC-M1-17, UC-M1-19                                         | M1-R100–105; M1-R106–111; M1-R118–123                                                     | Not run    |
| FR-098 | M9        | UC-M9-03, UC-M9-04, UC-M9-05, UC-M9-21                               | M9-R014–019; M9-R020–025; M9-R026–031; M9-R124–130                                        | Not run    |
| FR-099 | M9        | UC-M9-06, UC-M9-08, UC-M9-21                                         | M9-R032–038; M9-R045–050; M9-R124–130                                                     | Not run    |
| FR-100 | M9        | UC-M9-07, UC-M9-08, UC-M9-21                                         | M9-R039–044; M9-R045–050; M9-R124–130                                                     | Not run    |
| FR-101 | M9        | UC-M9-09, UC-M9-10, UC-M9-11, UC-M9-12, UC-M9-21                     | M9-R051–056; M9-R057–063; M9-R064–069; M9-R070–075; M9-R124–130                           | Not run    |
| FR-103 | M9        | UC-M9-13, UC-M9-14, UC-M9-21                                         | M9-R076–081; M9-R082–087; M9-R124–130                                                     | Not run    |
| FR-104 | M2        | UC-M2-12                                                             | M2-R070–076                                                                               | Not run    |
| FR-105 | M2        | UC-M2-10, UC-M2-12                                                   | M2-R057–063; M2-R070–076                                                                  | Not run    |
| FR-109 | M4        | UC-M4-05                                                             | M4-R025–030                                                                               | Not run    |
| FR-110 | M3        | UC-M3-02, UC-M3-03                                                   | M3-R007–012; M3-R013–019                                                                  | Not run    |
| FR-111 | M3        | UC-M3-05, UC-M3-06, UC-M3-10                                         | M3-R026–031; M3-R032–039; M3-R060–066                                                     | Not run    |
| FR-112 | M3        | UC-M3-07, UC-M3-10                                                   | M3-R040–046; M3-R060–066                                                                  | Not run    |
| FR-113 | M5        | UC-M5-05, UC-M5-08, UC-M5-14                                         | M5-R026–033; M5-R047–052; M5-R084–089                                                     | Not run    |
| FR-114 | M1        | UC-M1-14                                                             | M1-R087–093                                                                               | Not run    |
| FR-115 | M1        | UC-M1-01, UC-M1-05, UC-M1-15                                         | M1-R001–007; M1-R029–035; M1-R094–099                                                     | Not run    |
| FR-116 | M7        | UC-M7-07, UC-M7-09, UC-M7-11, UC-M7-15                               | M7-R041–046; M7-R053–059; M7-R066–072; M7-R092–097                                        | Not run    |
| FR-117 | M7        | UC-M7-12, UC-M7-13, UC-M7-16                                         | M7-R073–079; M7-R080–085; M7-R098–103                                                     | Not run    |
| FR-127 | M2/M13    | UC-M2-03, UC-M2-09                                                   | M2-R014–019; M2-R051–056                                                                  | Not run    |
| FR-153 | M2        | UC-M2-13                                                             | M2-R077–082                                                                               | Not run    |
| FR-160 | M2        | UC-M2-04, UC-M2-06                                                   | M2-R020–025; M2-R032–038                                                                  | Not run    |
| FR-161 | M8        | UC-M8-05, UC-M8-06, UC-M8-07                                         | M8-R025–030; M8-R031–036; M8-R037–042                                                     | Not run    |
| FR-162 | M8        | UC-M8-17                                                             | M8-R098–103                                                                               | Not run    |
| FR-166 | M4        | UC-M4-08                                                             | M4-R043–048                                                                               | Not run    |
| FR-171 | M7        | UC-M7-10, UC-M7-15                                                   | M7-R060–065; M7-R092–097                                                                  | Not run    |
| FR-172 | M8        | UC-M8-16                                                             | M8-R092–097                                                                               | Not run    |
| FR-173 | M3        | UC-M3-09                                                             | M3-R054–059                                                                               | Not run    |
| FR-177 | M8        | UC-M8-10                                                             | M8-R055–060                                                                               | Not run    |
| FR-178 | M4        | UC-M4-13                                                             | M4-R074–079                                                                               | Not run    |

# Appendix B — Team review and decision log

Use the module gap IDs and the following review table to resolve disputed or incomplete policies. Record the actual decision, approver, date and impacted requirements; update the baseline and tests before closing.

| **Review topic**                                                | **Priority** | **Decision / owner / evidence** |
| --------------------------------------------------------------- | ------------ | ------------------------------- |
| Registration, OTP and professional approval                     | Critical     | Pending                         |
| Consent scopes, revocation, retention and audit failure         | Critical     | Pending                         |
| MPI matching, account claim, merge/undo and reassignments       | Critical     | Pending                         |
| Clinical limits, medication dose lifecycle, ICE                 | Critical     | Pending                         |
| FHIR profiles, idempotency, source and mapping consistency      | Critical     | Pending                         |
| Document security, file limits, retention and recovery          | Critical     | Pending                         |
| Appointment conflict, cancellation, completion and rescheduling | High         | Pending                         |
| Organization onboarding, role catalogue and tenant isolation    | Critical     | Pending                         |
| Admin roles, MFA, suspension and protected feature flags        | Critical     | Pending                         |
| M10 approved QA targets and release gate                        | High         | Pending                         |

Review approvals: development team, FYP supervisor, and applicable technical, clinical and governance leads. All remain unverified. This is internal team review, not a clinical-release, regulatory-compliance or research-approval claim.

# Appendix C — Consolidation coverage and limitations

146 detailed use cases across M1–M9, 918 grouped scenario rows, 14 shared test families, 40 integrated E2E journeys, 78 applicable baseline FRs, and 19 applicable baseline NFRs. Counts are generated from this document, not the earlier conversation. Grouped variants require separate test execution and do not represent a count of actual passed tests.

Direct traceability gaps: None in the draft baseline.

This consolidated review preserves the source scope, core business workflows, known risks and earlier corrections. It restructures and condenses repeated scenario rows and reassigns local IDs for navigation. It does not reproduce every historical scenario row or earlier response word-for-word; M1–M4 were reconstructed from the available source requirements and review context. Validate all detailed policies with the team before freezing the SRS. No repository access, code execution, approval, licensing check or real-data validation was performed.
