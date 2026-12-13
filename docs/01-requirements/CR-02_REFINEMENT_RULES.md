# Change Request CR-02 — Refinement Rules

> **Status:** Approved by supervisor — 2026-12-09
> **Date:** 2026-12-08
> **Scope:** Cross-repository refinement requirements for the refinement phase ending Friday 18 December 2026
> **Authority:** This approved change supplements and amends the current SRS baseline. Database migrations remain subject to separate Neon development-branch approval.

## CR-02-01 — Dual-channel registration verification

**Requirement.** A newly registered patient, practitioner, or organization owner account shall not become active until both its phone number and email address have been verified by their respective OTP challenges. An account created before this change may sign in; if one channel is unverified, the user shall be asked to verify that channel after sign-in.

**Reason.** The current FR-001 requires phone verification only. Verifying both channels strengthens account recovery and ensures that both registered contact methods belong to the user.

**Affected modules.** Backend registration, OTP and session services; patient, practitioner, and organization onboarding; authenticated contact verification; Web, Admin, and Mobile clients; API contracts and error catalogue.

**Acceptance criteria.**
- Registration maintains separate, expiring, rate-limited phone and email OTP challenges; OTP values are never returned or stored in plaintext.
- No active account or permanent role records are created until both challenges are verified.
- Legacy accounts remain able to sign in and are directed to verify each missing channel before the profile is considered complete.
- Tests prove that verifying only one channel cannot activate a new account and that expired, replayed, and superseded codes are rejected.

## CR-02-02 — Registration duplicate messages

**Requirement.** Registration shall provide a clear, field-specific message when the submitted phone, email, or national identity (CNIC or passport) is already registered. The response shall not reveal the identity, name, or any other information about the existing account. Duplicate checks shall be rate-limited.

**Reason.** Applicants need a useful next step, while duplicate responses must not enable account enumeration or disclose another person's identity.

**Affected modules.** Backend registration, national-identity lookup, rate limiting, audit logging, error catalogue, and Web and Mobile registration forms.

**Acceptance criteria.**
- Registration returns the appropriate stable duplicate error code and field without returning the submitted identifier or details of another account.
- Responses advise the applicant to sign in or recover access; login, password recovery, and OTP resend remain enumeration-safe.
- Rate limits apply to both source and identifier dimensions, and audit entries contain no raw identifier.
- Synthetic tests cover each duplicate type, rate limiting, and absence of account details in all responses.

## CR-02-03 — Profile completion and action eligibility

**Requirement.** After sign-in, a user whose profile is incomplete or pending review shall be guided to complete or monitor it. The reminder shall remain visible only while the profile is incomplete or pending review. Backend policy shall block designated actions until the required profile state is reached.

**Reason.** Users need a clear path to eligibility, and protected workflows must not rely on client-only checks.

**Affected modules.** Backend profile-status calculation and authorization guards; authentication response; patient, practitioner, and organization profiles; appointment, consent, scheduling, and organization workflows; all clients.

**Acceptance criteria.**
- The backend returns a role-specific profile status and stable missing-field identifiers.
- The reminder is absent after completion and is retained while completion or required review is pending.
- The backend rejects each designated action for an ineligible profile and permits profile read, update, and required verification actions.
- Unit and integration tests verify both denial and allowed remediation paths; client checks are only a mirror of published backend rules.

## CR-02-04 — Administrator session inactivity and session controls

**Requirement.** An administrator session shall expire after 15 minutes without qualifying activity, as enforced by the server. The administrator portal shall warn the user before expiry. Administrators shall be able to view their active sessions and sign out everywhere.

**Reason.** Administrator access to sensitive records and controls must not remain usable on an unattended device.

**Affected modules.** Backend authentication, refresh-token/session storage, administrator authorization and audit; Admin portal session warning and session-management views.

**Acceptance criteria.**
- The server rejects an expired idle session and prevents refresh from extending it.
- The Admin portal warns before the 15-minute limit without extending the session merely through background polling.
- An administrator can list active sessions, revoke a selected session, and revoke all other sessions; the server records revocation events.
- Tests prove the timeout, warning timing, background-request behavior, refresh denial, and sign-out-everywhere behavior.

## CR-02-05 — Administrator full name

**Requirement.** Each administrator shall have a stored full name. The Admin portal and audit views shall display the administrator's name as the actor for applicable records.

**Reason.** Operational accountability requires an identifiable administrator display name rather than an account identifier alone.

**Affected modules.** Backend administrator identity and audit responses; additive database migration; Admin creation, profile, lists, and audit views.

**Acceptance criteria.**
- Newly created administrator records require a validated full name.
- Existing administrator records remain valid and display a clear unset-name value until updated.
- Authorized administrators can update their own name and super administrators can update another administrator's name; changes are audited.
- Administrator lists, details, and applicable audit views show the stored actor name without rewriting historical audit rows.

## CR-02-06 — Disabled features and unavailable service messages

**Requirement.** When an administrator disables a feature or API, or when the service cannot be reached, the user shall receive a clear next-step message in English and Urdu.

**Reason.** Users should be able to distinguish an intentional service restriction from a connectivity failure.

**Affected modules.** Backend feature flags, health and error responses, bilingual error catalogue, Web and Admin BFFs, Mobile network/error handling.

**Acceptance criteria.**
- Disabled and unavailable cases use stable catalogue error codes with English and Urdu copy and an appropriate recovery action.
- Clients display the catalogue message and do not invent success or empty-data fallbacks.
- Protected operations remain denied server-side when disabled; hiding a client control is not sufficient.
- Tests cover each error response and verify both locale mappings.

## CR-02-07 — Appointment payment in test mode

**Requirement.** Appointment payment shall be implemented behind a payment-provider interface with a test-mode gateway. Pay-at-clinic shall remain an available alternative. The system shall not store card data.

**Reason.** A provider boundary enables safe payment-flow testing without collecting or retaining payment-card information.

**Affected modules.** Backend appointments, payment orchestration, configuration and audit; appointment API contracts; Web and Mobile booking and payment status views.

**Acceptance criteria.**
- Automated tests use only the test-mode provider; production payment processing is not enabled by this change.
- A patient can select pay-at-clinic or complete a test-mode payment and receives an authoritative backend payment status.
- Appointment fees and payment state are determined and verified by the backend.
- No card number, security code, or equivalent sensitive card data is persisted, logged, or returned.

## CR-02-08 — Security hardening and usability

**Requirement.** The refinement shall harden security headers and production builds, improve light- and dark-theme accessibility, and conduct a documented usability test.

**Reason.** The release needs safer browser and mobile defaults and evidence that users can read and complete core workflows.

**Affected modules.** Backend and client deployment/build configuration; Web and Admin security headers and production bundles; Mobile release build; shared design tokens and components; usability test evidence.

**Acceptance criteria.**
- Security headers and production build settings meet the approved security checklist without exposing secrets or debug information.
- Text and controls meet WCAG AA contrast requirements in light and dark themes, with measurements recorded for applicable surfaces.
- A usability test is documented with participant consent, synthetic scenarios where appropriate, findings, and prioritized fixes.
- Lint, type-check/analyzer, automated tests, and production builds pass for affected repositories.

## CR-02-09 — Pakistani and professional-field validation

**Requirement.** The backend shall validate Pakistani phone, CNIC, and passport formats and professional fields, including PMDC registration number, qualification, specialization, practitioner category, and fees. It shall also enforce published vital-sign ranges. Clients shall mirror the published backend rules for usability.

**Reason.** Consistent server-side validation prevents malformed identity, professional, financial, and clinical data regardless of the client used.

**Affected modules.** Backend DTOs and shared validation, practitioner and organization onboarding, appointment fees, PHR observations, API validation documentation and error catalogue; Web, Admin, and Mobile forms.

**Acceptance criteria.**
- The backend publishes stable rules, field identifiers, and bilingual error codes for each governed field.
- Pakistani phone numbers are normalized to the published E.164 representation; CNIC and passport formats are checked without inventing an unpublished checksum.
- Professional registration, qualification, specialization, category, fee, and vital-sign constraints are enforced by the backend.
- Client validation mirrors those rules but cannot authorize or persist a value rejected by the backend.
- Tests include accepted and rejected boundaries and verify errors identify the affected field.

## CR-02-10 — Practitioner category capabilities

**Requirement.** Practitioner categories shall define explicit capabilities, including whether the category may prescribe medicines. The backend shall enforce the relevant capability for each protected operation.

**Reason.** Professional permissions must reflect category policy and cannot be granted solely by a client role or screen.

**Affected modules.** Backend practitioner reference data, verification, role/capability guards, medication and clinical write endpoints; Admin category management; Web and Mobile practitioner views.

**Acceptance criteria.**
- Each practitioner has a verified category with an authoritative capability set.
- The backend denies an operation when the verified category lacks its required capability and records applicable administrative changes.
- Unauthorized client-supplied categories or capability values cannot grant access.
- Tests prove permitted and denied category/action combinations.

## CR-02-11 — User access to own CNIC

**Requirement.** A user shall be able to view their own CNIC in a masked form by default. Display of the full number shall require identity re-confirmation and shall be audited.

**Reason.** Users need access to their own identity details without exposing full identifiers in routine profile views.

**Affected modules.** Backend identity and profile endpoints, re-confirmation, rate limiting and audit; Web and Mobile profile views.

**Acceptance criteria.**
- Profile, list, search, and ordinary API responses show only the approved masked form.
- A user can reveal only their own full CNIC after the approved fresh re-confirmation step.
- The reveal response is non-cacheable, rate-limited, and produces an audit event without logging the full number.
- Tests deny another user's identity reveal and verify both masking and auditing.

## CR-02-12 — Health-record correction and history

**Requirement.** A patient may edit patient-entered health records during a limited correction window. After that window, changes shall be recorded as amendments with history. A practitioner- or organization-authored record may be corrected only by its author after a correction request. No record shall be hard-deleted.

**Reason.** Clinical records require provenance and an auditable correction path that preserves the original information.

**Affected modules.** Backend PHR, correction requests, audit, access control and FHIR synchronization; Web and Mobile record details and correction flows.

**Acceptance criteria.**
- Within the approved window, patient-entered records follow the authorized edit rules.
- After the window, each correction retains the previous value, author, timestamp, reason, and amendment status.
- Practitioner- or organization-authored records cannot be edited by the patient; correction requests reach the author for an audited decision.
- Removal uses a non-destructive status; no endpoint physically deletes the clinical record.
- Every change respects ownership, consent, and RLS and is synchronized through the approved FHIR path.

## CR-02-13 — Locked identity and professional fields

**Requirement.** Identity fields shall be locked after identity verification or use, and professional fields shall be locked after approval. Changes to locked fields shall require an administrator-reviewed change request.

**Reason.** Verified identity and approval decisions must not be silently invalidated by an ordinary profile update.

**Affected modules.** Backend profile and verification services, change-request workflow, audit and data storage; Admin review queue; Web and Mobile profile views.

**Acceptance criteria.**
- The backend rejects a direct update to a locked field with a stable field-specific response.
- A user can submit, view, and cancel an eligible change request; an authorized administrator can approve or reject it with a recorded decision.
- Approval revalidates the new value and applies it atomically; pending professional changes apply the approved review restrictions.
- Tests verify role authorization, rejection, approval, audit history, and preservation of the prior value.
