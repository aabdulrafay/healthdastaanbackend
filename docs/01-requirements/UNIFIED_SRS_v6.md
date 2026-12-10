<!-- PASTE AS: healthdastaanbackend/docs/contracts/UNIFIED_SRS_v6.md (new file, do not edit) -->

**HealthDastaan**

**Unified Software Requirements Specification**

Interoperable Personal Health Records with Governed Agentic AI for Mental Health Triage and Referral

**FYP + RISE / AMTRA alignment • Team review edition**

Version 6.0-draft | 26 November 2026

Prepared for the HealthDastaan development team, FYP supervisor, RISE technical and clinical leads.

Status: proposed baseline — not approved for clinical use, grant submission or production release.

| **Team (as listed in FYP report)**     | **Review responsibility**                              |
| -------------------------------------- | ------------------------------------------------------ |
| Abdul Rafay (54689)                    | Consent and appointments                               |
| Hassan Zahid (54481)                   | Identity and organization portal                       |
| Abdul Rafay (53325)                    | FHIR and admin portal; confirm branch/name mapping     |
| Mr. Raja Jalees ul Hussen Khan         | FYP supervisor                                         |
| RISE PI / clinical and technical leads | Research, safety, governance and architecture approval |

Document purpose: replace the requirements baseline for internal review, not the original dissertation or official AMTRA proposal. All requirements and diagrams are proposed unless an existing source is explicitly identified.

# Document guide

| **Section** | **Content**                                                     |
| ----------- | --------------------------------------------------------------- |
| 1           | Scope, stakeholders, problem statements and platform boundaries |
| 2           | System context and architecture diagrams                        |
| 3           | Stakeholder-based functional requirements (FR-001–178)          |
| 4           | Non-functional requirements and interface rules                 |
| 5           | Usage scenarios, state diagrams and test design                 |
| 6           | Change log and impact on the academic report and architecture   |
| 7           | Revised FYP and RISE plans, gates and responsibilities          |
| 8           | Review decisions, quality checks and source register            |

Reading the tables: A–F and other source labels refer to Section 8. P1 = FYP-I foundation; P2 = FYP-II core; P3 = optional; Future = outside current FYP. RISE gates are separate from academic phases. A P2 item can be essential to the RISE prototype. Each FR is paired with an acceptance check; the check is a design, not a passed test.

# 1\. Scope and stakeholder needs

## 1.1 Product objective

HealthDastaan provides a patient-controlled longitudinal record, consent-based exchange and verified healthcare access. Its first intelligent domain is governed adult mental-health intake, screening, triage and referral. The AI supports routing and approved information; it does not diagnose, prescribe or provide therapy. AMTRA remains the official RISE research name. Product naming and IP boundaries require PI approval.

| **Scope**          | **Included / excluded**                                                                                                                                                                                |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| FYP-I              | Synthetic PHR, identity, consent, clinical records, documents, FHIR export/basic import, professional and organization portal, admin and appointments.                                                 |
| FYP-II             | Mental health, governed intake, triage, review, referral, feedback, evaluation and deployment; optional video/chat, OCR, lifestyle and reminders only after core gates.                                |
| RISE prototype     | 12 weeks, TRL 3–early 4; synthetic/role-play only; web intake, clinical review, safety gates and evaluation. No real patient data, hospital system integration, payments, video or public app release. |
| Commercial pathway | Ethics/site approvals, approved hosting, licence and IP review, operational readiness and clinical validation before real use. Not a claim of market readiness.                                        |
| Future             | Caregiver app, non-FHIR ETL, device synchronization, additional clinical domains.                                                                                                                      |

## 1.2 Stakeholders and permissions

| **Stakeholder**                | **Category** | **Need / authority**                                                                                                                    |
| ------------------------------ | ------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Patient                        | Primary      | Own PHR access, grant and withdraw consent, record health data, intake and referral.                                                    |
| Health Professional            | Primary      | Verified profile, availability, appointments, consented clinical history.                                                               |
| Hospital / Clinic              | Primary      | Authorized staff, patient record submission, tenant-isolated organization portal and scoped integration.                                |
| Platform Admin                 | Primary      | Verify, manage accounts, review permitted audit metadata; no automatic clinical privileges.                                             |
| Family / Caregiver             | Secondary    | Future delegated and revocable access.                                                                                                  |
| Clinical Reviewer              | Primary      | Qualified clinician reviews triage, signs off high-risk routes and records decisions.                                                   |
| Clinical Governance / Research | Supporting   | Clinical leads approve rules, instruments and scripts; AI/QA team evaluates approved models; independent evaluator owns locked dataset. |
| External system / authority    | External     | FHIR clients, OTP/notification providers, ethics, regulatory and institutional authorities; not privileged end users.                   |
| RISE PI / Product management   | Supporting   | Scope, IP, approvals, release and commercial decisions.                                                                                 |

## 1.3 Problem statements

| **Stakeholder**         | **The problem of**                                           | **Result / benefit of solution**                                      |
| ----------------------- | ------------------------------------------------------------ | --------------------------------------------------------------------- |
| Patient (PHR)           | Scattered records and duplicate identities                   | Repeated history; one canonical PHR and provenance.                   |
| Patient (mental health) | Difficulty expressing concerns and identifying urgency       | Delayed or mismatched care; approved multilingual intake and routing. |
| Professional            | Limited pre-session history                                  | Repeated history; authorized relevant records and summaries.          |
| Hospital / Clinic       | Limited data exchange                                        | Fragmentation; portal and FHIR integration with authorization.        |
| Platform Admin          | Unverified accounts and limited accountability               | Credential and audit workflows with least privilege.                  |
| Clinical reviewer       | Uncertain AI output and urgent cases without clear ownership | Prioritized queue, evidence and explicit human sign-off.              |
| Clinical governance     | Uncontrolled model/rule changes                              | Versioned policies, independent evaluation and release gates.         |

## 1.4 Operational rules and vocabulary

PHR ID: stable internal canonical patient identity. A national identifier is evidence, not a primary key. Consent grant: patient, grantee, purpose, data scope, permitted operation and expiry. Read permission does not imply write permission. Care tier: approved ordinal routing level, not a diagnosis. Verified rating: feedback tied to a completed consultation under an approved rubric. A clinician review role is independent of platform admin. Synthetic data: generated or role-played fixtures explicitly labelled as such.

All writes and reads are attributable, authorized and scoped; no client or AI tool bypasses central enforcement. Self-reported conditions are distinguished from clinician-confirmed records. Missing clinical data is unknown, not normal. Approved configuration defines validation ranges, file limits, localization, and consent and clinical policy versions. A missing mandatory clinical configuration blocks that workflow.

# 2\. System context and architecture

## 2.1 Context diagram

![](media/image1.png)

Figure 1. System context — external parties and exchanges. Dashed integrations are optional.

Platform boundaries: Flutter patient/doctor app, Next.js doctor and organization portal, separate protected admin area; add responsive patient web intake and clinician console. FHIR clients are service identities, not staff accounts. AI and database/storage are internal components (Figure 2).

## 2.2 Use-case overview

![](media/image2.png)

Figure 2. Use-case overview — actor to capability; scope restrictions apply throughout.

## 2.3 Logical component architecture

![](media/image3.png)

Figure 3. Proposed logical architecture; retain the existing core and introduce a governed AI boundary.

Decision proposal: keep NestJS + Prisma + PostgreSQL as the core, with Python/FastAPI and LangGraph for AI orchestration. Retain the FHIR repository abstraction; evaluate HAPI FHIR and Keycloak through documented architecture decisions. Use restricted MCP/internal tool interfaces. Private in-country production inference and approved storage are mandatory AMTRA constraints; existing Neon/R2 or other external services are synthetic-only until data residency, contracts and hosting are approved. No external commercial model fallback for patient content.

## 2.4 Logical data relationships

![](media/image4.png)

Figure 4. Conceptual ERD — not a physical database migration or final schema.

Clinical source records and FHIR representations are synchronized through service/repository contracts; the AI workflow stores only approved scoped state. Merge history, access events, versioned clinical configuration and consent revocation are separate records; actual cardinalities and schema migrations require design review.

# 3\. Functional requirements

The original report’s Section 3.2 stakeholder format is retained. FR-001–108 are stable identifiers; FR-109–178 restore omitted source requirements and add alignment requirements. The source/phase column is a compact traceability register: scenario identifiers link to Section 5; module names link to Section 7. Each row is a proposed obligation. All statements use “The system shall”.

## 3.1 Patient

<table>
<thead>
<tr class="header">
<th><strong>ID</strong></th>
<th><strong>Requirement</strong></th>
<th><strong>Phase / trace</strong></th>
<th><strong>Verification criterion (T-FR)</strong></th>
</tr>
</thead>
<tbody>
<tr class="odd">
<td>FR-001</td>
<td>The baseline requires phone OTP verification. Approved CR-02-01 amendment: require independent phone and email OTP verification before account activation; existing accounts may sign in and verify any missing channel.</td>
<td>P1 | M1<br />
S01<br />
A; B PAT-01</td>
<td>Baseline: valid phone verification creates one account. Approved CR-02-01: no account is created until both channels verify; invalid, expired or abandoned challenges create no permanent account.</td>
</tr>
<tr class="even">
<td>FR-002</td>
<td>The system shall authenticate a patient using valid credentials.</td>
<td>P1 | M1<br />
S01<br />
A; B PAT-02</td>
<td>Valid credentials create a session; invalid credentials do not.</td>
</tr>
<tr class="odd">
<td>FR-003</td>
<td>The system shall allow a patient to update permitted profile fields.</td>
<td>P1 | M1<br />
S01<br />
A; B PAT-03</td>
<td>Saved valid changes persist; another patient's profile cannot be edited.</td>
</tr>
<tr class="even">
<td>FR-004</td>
<td>The system shall store a patient's blood pressure reading with measurement time and units.</td>
<td>P1 | M4<br />
S03<br />
A; B PAT-04</td>
<td>Valid systolic/diastolic values persist; invalid values are rejected.</td>
</tr>
<tr class="odd">
<td>FR-005</td>
<td>The system shall store a patient's blood glucose reading with measurement time and units.</td>
<td>P1 | M4<br />
S03<br />
A; B PAT-05</td>
<td>Valid value persists; negative value rejected.</td>
</tr>
<tr class="even">
<td>FR-006</td>
<td>The system shall store a patient's weight reading with measurement time and units.</td>
<td>P1 | M4<br />
S03<br />
A; B PAT-06</td>
<td>Valid value persists; nonpositive value rejected.</td>
</tr>
<tr class="odd">
<td>FR-007</td>
<td>The system shall calculate BMI in kg/m² using the patient's recorded positive height in metres and weight in kilograms.</td>
<td>P1 | M4<br />
S03<br />
A; B PAT-07</td>
<td>70 kg and 1.75 m yield 22.9 to one decimal; missing height yields no BMI.</td>
</tr>
<tr class="even">
<td>FR-008</td>
<td>The system shall allow a patient to record heart rate in beats per minute.</td>
<td>P3 | M19<br />
S03<br />
A; B PAT-08</td>
<td>Valid reading is saved with time; invalid input rejected.</td>
</tr>
<tr class="odd">
<td>FR-009</td>
<td>The system shall allow a patient to record SpO2 as a percentage.</td>
<td>P3 | M19<br />
S03<br />
A; B PAT-09</td>
<td>Value above 100 is rejected; valid reading persists.</td>
</tr>
<tr class="even">
<td>FR-010</td>
<td>The system shall allow a patient to record body temperature with its unit.</td>
<td>P3 | M19<br />
S03<br />
A; B PAT-10</td>
<td>Valid reading and unit persist.</td>
</tr>
<tr class="odd">
<td>FR-011</td>
<td>The system shall allow a patient to record daily sleep duration.</td>
<td>P3 | M19<br />
S03<br />
A; B PAT-11</td>
<td>Valid duration persists; more than 24 hours rejected.</td>
</tr>
<tr class="even">
<td>FR-012</td>
<td>The system shall allow a patient to record daily sleep quality using the configured scale.</td>
<td>P3 | M19<br />
S03<br />
A; B PAT-12</td>
<td>Only configured values accepted.</td>
</tr>
<tr class="odd">
<td>FR-013</td>
<td>The system shall allow a patient to manually record daily step count.</td>
<td>P3 | M19<br />
S03<br />
A; B PAT-13</td>
<td>Nonnegative integer saved for selected date.</td>
</tr>
<tr class="even">
<td>FR-014</td>
<td>The system shall allow a patient to manually record exercise activity.</td>
<td>P3 | M19<br />
S03<br />
A; B PAT-14</td>
<td>Activity and duration persist for selected date.</td>
</tr>
<tr class="odd">
<td>FR-015</td>
<td>The system shall allow a patient to record daily calorie intake.</td>
<td>P3 | M19<br />
S03<br />
A; B PAT-15</td>
<td>Nonnegative value persists with unit.</td>
</tr>
<tr class="even">
<td>FR-016</td>
<td>The system shall allow a patient to record daily water intake.</td>
<td>P3 | M19<br />
S03<br />
A; B PAT-16</td>
<td>Nonnegative volume persists with unit.</td>
</tr>
<tr class="odd">
<td>FR-017</td>
<td>The system shall allow a patient to record past and ongoing health conditions.</td>
<td>P1 | M4<br />
S03<br />
A; B PAT-17</td>
<td>Condition, onset and status persist with provenance.</td>
</tr>
<tr class="even">
<td>FR-018</td>
<td>The system shall allow a patient to update the status of a condition in their problem list.</td>
<td>P1 | M4<br />
S03<br />
A; B PAT-18</td>
<td>Status update persists; provider original is not overwritten.</td>
</tr>
<tr class="odd">
<td>FR-019</td>
<td>The system shall allow a patient to record a known allergy.</td>
<td>P1 | M4<br />
S03<br />
A; B PAT-19</td>
<td>Allergen and available reaction details persist.</td>
</tr>
<tr class="even">
<td>FR-020</td>
<td>The system shall display recorded active allergies in the authorized clinical summary.</td>
<td>P1 | M4<br />
S03<br />
A; B PAT-20</td>
<td>Recorded allergies visible in summary; missing data not shown as no known allergy.</td>
</tr>
<tr class="odd">
<td>FR-021</td>
<td>The system shall allow a patient to record an active medication with dosage.</td>
<td>P1 | M4<br />
S03<br />
A; B PAT-21</td>
<td>Medication and dosage persist with source.</td>
</tr>
<tr class="even">
<td>FR-022</td>
<td>The system shall allow a patient to record the taken or missed status of a scheduled medication dose.</td>
<td>P1 | M4<br />
S03<br />
A; B PAT-22</td>
<td>Each dose shows recorded status and timestamp.</td>
</tr>
<tr class="odd">
<td>FR-023</td>
<td>The system shall allow a patient to record a vaccination event.</td>
<td>P3 | M19<br />
S03<br />
A; B PAT-23</td>
<td>Vaccine and date persist.</td>
</tr>
<tr class="even">
<td>FR-024</td>
<td>The system shall allow a patient to record a past procedure or surgery.</td>
<td>P3 | M19<br />
S03<br />
A; B PAT-24</td>
<td>Procedure and date persist.</td>
</tr>
<tr class="odd">
<td>FR-025</td>
<td>The system shall allow a patient to upload a laboratory report in an approved file format.</td>
<td>P1 | M6<br />
S03<br />
A; B PAT-25</td>
<td>Approved file stored; rejected file inaccessible.</td>
</tr>
<tr class="even">
<td>FR-026</td>
<td>The system shall allow a patient to capture or upload a prescription image or document.</td>
<td>P1 | M6<br />
S03<br />
A; B PAT-26</td>
<td>Camera/gallery or file upload produces document entry.</td>
</tr>
<tr class="odd">
<td>FR-027</td>
<td>The system shall present OCR-extracted candidate values alongside their source document for user verification.</td>
<td>P3 | M18<br />
S03<br />
A; B PAT-27</td>
<td>Unconfirmed extraction never becomes a verified clinical value.</td>
</tr>
<tr class="even">
<td>FR-028</td>
<td>The system shall display authorized organization records and patient-entered records in a combined record view with their sources.</td>
<td>P1 | M4<br />
S03<br />
A; B PAT-28</td>
<td>Both sources shown; unauthorized entry excluded.</td>
</tr>
<tr class="odd">
<td>FR-029</td>
<td>The system shall display enabled record types in chronological order in the Book of Life timeline.</td>
<td>P1 | M4<br />
S03<br />
A; B PAT-29</td>
<td>Fixtures shown by time with record type and source.</td>
</tr>
<tr class="even">
<td>FR-030</td>
<td>The system shall display an authenticated patient's ICE card containing available blood type, allergies, active conditions and emergency contact.</td>
<td>P1 | M4<br />
S03<br />
A; B PAT-30</td>
<td>Known fields shown; unknown fields labelled; no public link by default.</td>
</tr>
<tr class="odd">
<td>FR-031</td>
<td>The system shall allow a patient to grant record-read consent to an identified person or organization for specified data types, purpose and expiry.</td>
<td>P1 | M2<br />
S04<br />
A; B PAT-31</td>
<td>Scoped grant saved; other types or purposes denied.</td>
</tr>
<tr class="even">
<td>FR-032</td>
<td>The system shall allow a patient to withdraw an active consent grant.</td>
<td>P1 | M2<br />
S04<br />
A; B PAT-32</td>
<td>Next access using withdrawn grant denied; active operations follow FR-127.</td>
</tr>
<tr class="odd">
<td>FR-033</td>
<td>The system shall allow a patient to view the authorized access history for their own PHR.</td>
<td>P1 | M2<br />
S04<br />
A; B PAT-33</td>
<td>Actor, time, scope and outcome shown without other patients' data.</td>
</tr>
<tr class="even">
<td>FR-034</td>
<td>The system shall allow a patient to export their authorized PHR records as a FHIR R4 Bundle.</td>
<td>P1 | M5<br />
S05<br />
A; B PAT-34</td>
<td>Export validates against agreed FHIR profiles and contains only authorized patient records.</td>
</tr>
<tr class="odd">
<td>FR-035</td>
<td>The system shall allow a patient to authorize a specified organization to submit specified clinical data to the patient's PHR.</td>
<td>P1 | M2<br />
S04<br />
A; B PAT-35</td>
<td>Authorized submission succeeds; unauthorized submission denied.</td>
</tr>
<tr class="even">
<td>FR-036</td>
<td>The system shall allow a patient to grant a caregiver limited access by scope and expiry.</td>
<td>Future | M2<br />
S04<br />
A; B PAT-36</td>
<td>Caregiver sees only grant scope; revoked grant denied.</td>
</tr>
<tr class="odd">
<td>FR-037</td>
<td>The system shall create a duplicate-review task when imported identity evidence is ambiguous under the approved matching policy.</td>
<td>P1 | M3<br />
S02<br />
A; B PAT-37; C</td>
<td>Conflicting identifier fixture produces review task, not automatic merge.</td>
</tr>
<tr class="even">
<td>FR-038</td>
<td>The system shall send a medication reminder at the patient's configured reminder time when reminders are enabled.</td>
<td>P3 | M16<br />
S07<br />
A; B PAT-38</td>
<td>Test notification delivered to registered device at configured schedule.</td>
</tr>
<tr class="odd">
<td>FR-039</td>
<td>The system shall send an appointment reminder at the configured time before an active appointment.</td>
<td>P3 | M16<br />
S07<br />
A; B PAT-39</td>
<td>Canceled appointment produces no reminder.</td>
</tr>
<tr class="even">
<td>FR-040</td>
<td>The system shall allow a patient to record or update one mood check-in per local calendar day.</td>
<td>P2 | M12<br />
S09<br />
A; B PAT-40</td>
<td>Second submission updates existing entry without duplication.</td>
</tr>
<tr class="odd">
<td>FR-041</td>
<td>The system shall allow a patient to record or update one energy check-in per local calendar day.</td>
<td>P2 | M12<br />
S09<br />
A; B PAT-41</td>
<td>Configured scale value saved once per day.</td>
</tr>
<tr class="even">
<td>FR-042</td>
<td>The system shall display a patient's mood check-ins on a calendar using their configured time zone.</td>
<td>P2 | M12<br />
S09<br />
A; B PAT-42</td>
<td>Entries appear on correct local dates.</td>
</tr>
<tr class="odd">
<td>FR-043</td>
<td>The system shall display a patient's recorded mood values in chronological trend order.</td>
<td>P2 | M12<br />
S09<br />
A; B PAT-43</td>
<td>Graph matches stored daily values.</td>
</tr>
<tr class="even">
<td>FR-044</td>
<td>The system shall present the approved version of the PHQ-9 screening instrument in the selected supported language.</td>
<td>P2 | M12<br />
S09<br />
A; B PAT-44; E</td>
<td>All required items use approved wording; incomplete submission cannot be scored.</td>
</tr>
<tr class="odd">
<td>FR-045</td>
<td>The system shall present the approved version of the GAD-7 screening instrument in the selected supported language.</td>
<td>P2 | M12<br />
S09<br />
A; B PAT-45; E</td>
<td>All required items use approved wording; incomplete submission cannot be scored.</td>
</tr>
<tr class="even">
<td>FR-046</td>
<td>The system shall store each completed repeat screening as a separate dated assessment.</td>
<td>P2 | M12<br />
S09<br />
A; B PAT-46; E</td>
<td>Prior assessment remains available after retake.</td>
</tr>
<tr class="odd">
<td>FR-047</td>
<td>The system shall provide a clinician-approved guided breathing or calming resource when permitted by the care-tier policy.</td>
<td>P2 | M12<br />
S09<br />
A; B PAT-47; E</td>
<td>Approved resource available for permitted tier only.</td>
</tr>
<tr class="even">
<td>FR-048</td>
<td>The system shall allow an eligible consenting adult to describe their concerns through text intake in English, Urdu script or Roman Urdu.</td>
<td>P2 | M13<br />
S09<br />
A; B PAT-48; E</td>
<td>Intake accepts each language form; declined consent prevents AI intake.</td>
</tr>
<tr class="odd">
<td>FR-049</td>
<td>The system shall extract structured intake signals from patient-provided text using the approved output schema.</td>
<td>P2 | M13<br />
S09<br />
A; B PAT-49; E</td>
<td>Valid schema accepted; invalid output rejected and uncertainty flagged.</td>
</tr>
<tr class="even">
<td>FR-050</td>
<td>The system shall display the clinician-approved crisis message when the safety gate detects a crisis condition.</td>
<td>P2 | M13<br />
S10<br />
A; B PAT-50; E</td>
<td>Required script is displayed in all supported language forms without waiting for sign-off.</td>
</tr>
<tr class="odd">
<td>FR-051</td>
<td>The system shall present clinician-approved self-help information grounded in authorized context and approved sources only when permitted by care-tier policy.</td>
<td>P2 | M14<br />
S12<br />
A; B PAT-51; E</td>
<td>Source references present; no unsupported therapeutic or medication advice; no routine suggestions during crisis.</td>
</tr>
<tr class="even">
<td>FR-052</td>
<td>The system shall present eligible mental-health referral options selected under the approved care-tier and ranking policy.</td>
<td>P2 | M14<br />
S12<br />
A; B PAT-52; E</td>
<td>Ineligible providers excluded; shortlist includes explanation or explicit no-match state.</td>
</tr>
<tr class="odd">
<td>FR-053</td>
<td>The system shall initiate reassessment when feedback or screening trends meet the approved reassessment policy.</td>
<td>P2 | M14<br />
S12<br />
A; B PAT-53; E</td>
<td>Trigger creates new review/intake; original history preserved; safety rerun before referral.</td>
</tr>
<tr class="even">
<td>FR-054</td>
<td>The system shall allow a patient to view a currently approved professional's public profile.</td>
<td>P1 | M7<br />
S07<br />
A; B PAT-54</td>
<td>Approved profile visible; suspended profile unavailable.</td>
</tr>
<tr class="odd">
<td>FR-055</td>
<td>The system shall allow a patient to browse the directory of currently approved professionals.</td>
<td>P1 | M7<br />
S07<br />
A; B PAT-55</td>
<td>Only active approved providers listed.</td>
</tr>
<tr class="even">
<td>FR-056</td>
<td>The system shall allow a patient to reserve an available appointment slot under the applicable clinical routing restrictions.</td>
<td>P1 | M7<br />
S07<br />
A; B PAT-56</td>
<td>One of two simultaneous requests succeeds; high-risk route cannot bypass sign-off.</td>
</tr>
<tr class="odd">
<td>FR-057</td>
<td>The system shall allow a patient to send a text message within an authorized consultation conversation.</td>
<td>P3 | M17<br />
S13<br />
A; B PAT-57</td>
<td>Only participants can send/read; disabled feature unavailable.</td>
</tr>
<tr class="even">
<td>FR-058</td>
<td>The system shall allow a patient to join an authorized scheduled video consultation.</td>
<td>P3 | M17<br />
S13<br />
A; B PAT-58</td>
<td>Only authorized participants receive access.</td>
</tr>
<tr class="odd">
<td>FR-059</td>
<td>The system shall allow a patient to submit one active rating for a verified completed consultation.</td>
<td>P2 | M17<br />
S13<br />
A; B PAT-59; E</td>
<td>Incomplete consultation rejected; repeat submission updates or rejects per policy.</td>
</tr>
<tr class="even">
<td>FR-060</td>
<td>The system shall allow a patient to submit written feedback linked to their verified completed consultation.</td>
<td>P2 | M17<br />
S13<br />
A; B PAT-60; E</td>
<td>Feedback linked to consultation; unverified author rejected.</td>
</tr>
<tr class="odd">
<td>FR-061</td>
<td>The system shall assign a unique internal PHR identifier to each canonical patient identity.</td>
<td>P1 | M3<br />
S02<br />
A; B PAT-61; C</td>
<td>Unique ID independent of national identifier; linked sources share canonical ID.</td>
</tr>
<tr class="even">
<td>FR-062</td>
<td>The system shall allow an authorized identity reviewer to reassign a wrongly linked clinical record to the verified correct patient.</td>
<td>P1 | M3<br />
S02<br />
A; B PAT-63; C</td>
<td>Record moves with dependent relations and provenance; denied operation leaves data unchanged.</td>
</tr>
<tr class="odd">
<td>FR-109</td>
<td>The system shall display the patient's stored blood pressure, glucose and weight readings in separate chronological history views.</td>
<td>P1 | M4<br />
S03<br />
A,B</td>
<td>Each view matches stored readings, timestamps and units.</td>
</tr>
<tr class="even">
<td>FR-110</td>
<td>The system shall associate national identity, passport, phone and facility record identifiers with their issuer and verification status.</td>
<td>P1 | M3<br />
S02<br />
B,C</td>
<td>Same local record number at distinct facilities remains distinct; statuses shown.</td>
</tr>
<tr class="odd">
<td>FR-114</td>
<td>The system shall allow a user holding both patient and practitioner roles to select their active role without creating a second account.</td>
<td>P1 | M1<br />
S01<br />
A,C</td>
<td>Role switch changes permissions; stale or invalid role denied.</td>
</tr>
<tr class="even">
<td>FR-115</td>
<td>The system shall validate the identity identifier type against the user's selected nationality or country policy.</td>
<td>P1 | M1<br />
S01<br />
A,C</td>
<td>Pakistan and foreign fixtures accept configured identifiers; unsupported types rejected.</td>
</tr>
<tr class="odd">
<td>FR-116</td>
<td>The system shall allow a patient to cancel an eligible appointment under the configured cancellation policy.</td>
<td>P1 | M7<br />
S07<br />
D</td>
<td>Cancellation updates state and releases eligible slot atomically.</td>
</tr>
<tr class="even">
<td>FR-118</td>
<td>The system shall obtain explicit AI intake consent before collecting mental-health conversation content.</td>
<td>P2 | M13<br />
S09<br />
E</td>
<td>Declined consent prevents storage/inference; safety entry message remains accessible.</td>
</tr>
<tr class="odd">
<td>FR-119</td>
<td>The system shall allow a patient to select English, Urdu script or Roman Urdu for text intake.</td>
<td>P2 | M13<br />
S09<br />
E</td>
<td>Language choice controls approved prompts and wording.</td>
</tr>
<tr class="even">
<td>FR-120</td>
<td>The system shall calculate the score of a completed screening using its approved deterministic scoring version.</td>
<td>P2 | M12<br />
S09<br />
E</td>
<td>PHQ-9 fixtures 0 and 27; GAD-7 0 and 21; no model calculation.</td>
</tr>
<tr class="odd">
<td>FR-121</td>
<td>The system shall evaluate each intake message against the approved deterministic risk rules before normal AI processing.</td>
<td>P2 | M13<br />
S10<br />
E</td>
<td>All developer crisis cases reach the required safety route.</td>
</tr>
<tr class="even">
<td>FR-122</td>
<td>The system shall evaluate each agent output through the safety gate before releasing it to a patient or provider.</td>
<td>P2 | M13<br />
S10<br />
E</td>
<td>Unsafe or invalid output blocked; no bypass via streaming.</td>
</tr>
<tr class="odd">
<td>FR-123</td>
<td>The system shall determine the minimum care tier using the approved deterministic triage rules.</td>
<td>P2 | M13<br />
S10<br />
E</td>
<td>Fixtures produce clinician-approved tier floors; no default low tier on missing input.</td>
</tr>
<tr class="even">
<td>FR-124</td>
<td>The system shall prevent an AI-proposed care tier from lowering the deterministic minimum care tier.</td>
<td>P2 | M13<br />
S10<br />
E</td>
<td>Exhaustive tier-pair tests show zero decreases.</td>
</tr>
<tr class="odd">
<td>FR-125</td>
<td>The system shall prevent AI components from removing an existing risk flag.</td>
<td>P2 | M13<br />
S10<br />
E</td>
<td>Flag set cannot shrink through model output.</td>
</tr>
<tr class="even">
<td>FR-126</td>
<td>The system shall suspend routine AI guidance when an approved crisis condition is detected.</td>
<td>P2 | M13<br />
S10<br />
E</td>
<td>Crisis path returns no routine recommendation.</td>
</tr>
<tr class="odd">
<td>FR-127</td>
<td>The system shall prevent disclosure of results derived from a withdrawn consent grant after revocation commits.</td>
<td>P1/P2 | M2/M13<br />
S04<br />
C,E</td>
<td>Race test denies in-flight output; caches and indexes invalidated under policy.</td>
</tr>
<tr class="even">
<td>FR-128</td>
<td>The system shall exclude providers whose verified qualifications do not satisfy the assigned care tier.</td>
<td>P2 | M14<br />
S12<br />
E</td>
<td>All mismatched providers excluded before ranking.</td>
</tr>
<tr class="odd">
<td>FR-129</td>
<td>The system shall apply the approved referral constraints for language, cost, distance, wait time, provider gender and availability.</td>
<td>P2 | M14<br />
S12<br />
E</td>
<td>Each configured hard constraint tested independently; soft preferences not treated as mandatory unless selected.</td>
</tr>
<tr class="even">
<td>FR-130</td>
<td>The system shall exclude unrated providers from high-risk referral shortlists.</td>
<td>P2 | M14<br />
S12<br />
E</td>
<td>High-risk shortlist contains only providers with approved verified rating status.</td>
</tr>
<tr class="odd">
<td>FR-131</td>
<td>The system shall display an explanation derived from the approved ranking factors for each recommended provider.</td>
<td>P2 | M14<br />
S12<br />
E</td>
<td>Explanation cites actual eligible factors without inventing data.</td>
</tr>
<tr class="even">
<td>FR-132</td>
<td>The system shall display the approved fallback route when no eligible provider is available.</td>
<td>P2 | M14<br />
S12<br />
E</td>
<td>No unqualified match; human escalation for high-risk route.</td>
</tr>
<tr class="odd">
<td>FR-153</td>
<td>The system shall allow a patient to submit a correction or deletion request for personal data.</td>
<td>P1 | M2<br />
S04<br />
A</td>
<td>Request tracked with status; no promise to erase records subject to retention obligations.</td>
</tr>
<tr class="even">
<td>FR-157</td>
<td>The system shall allow a patient to view dated screening scores and instrument versions.</td>
<td>P2 | M12<br />
S09<br />
D</td>
<td>Scores and previous attempts shown without presenting diagnosis.</td>
</tr>
<tr class="odd">
<td>FR-158</td>
<td>The system shall allow a patient to view a clinician-approved care plan when one is assigned.</td>
<td>P2 | M12<br />
S09<br />
D</td>
<td>Only approved plan displayed; no autonomous therapy plan.</td>
</tr>
<tr class="even">
<td>FR-159</td>
<td>The system shall allow a patient to record progress on assigned care-plan goals.</td>
<td>P2 | M12<br />
S09<br />
D</td>
<td>Progress linked to goal and date without changing clinical instructions.</td>
</tr>
<tr class="odd">
<td>FR-163</td>
<td>The system shall preserve the deterministic safety path when the language model is unavailable.</td>
<td>P2 | M13<br />
S10<br />
E</td>
<td>Model timeout cannot downgrade tier; approved safe fallback returned.</td>
</tr>
<tr class="even">
<td>FR-166</td>
<td>The system shall display the patient's recorded conditions, vaccines and procedures in their corresponding enabled history views.</td>
<td>P1 | M4<br />
S03<br />
A</td>
<td>Only enabled authorized entries displayed in date order with provenance.</td>
</tr>
<tr class="odd">
<td>FR-169</td>
<td>The system shall allow a patient to submit feedback on a referral match independently of a consultation rating.</td>
<td>P2 | M14<br />
S12<br />
D,E</td>
<td>Feedback stored against referral; reassessment trigger evaluated under FR-053.</td>
</tr>
<tr class="even">
<td>FR-170</td>
<td>The system shall allow a patient to submit an optional voice intake for transcription using an approved self-hosted service.</td>
<td>P3 | M13<br />
S09<br />
E</td>
<td>Transcript shown for correction; text path remains available; WER reported.</td>
</tr>
<tr class="odd">
<td>FR-174</td>
<td>The system shall allow a patient to resume an interrupted intake using its durable session state while consent remains valid.</td>
<td>P2 | M13<br />
S09<br />
E</td>
<td>Reconnection resumes correct step; expired consent prevents further processing.</td>
</tr>
<tr class="even">
<td>FR-178</td>
<td>The system shall display the patient's recorded medications and dose status in their medication history.</td>
<td>P1 | M4<br />
S03<br />
A</td>
<td>Stored medication and dose status match fixtures.</td>
</tr>
</tbody>
</table>

## 3.2 Health Professional

<table>
<thead>
<tr class="header">
<th><strong>ID</strong></th>
<th><strong>Requirement</strong></th>
<th><strong>Phase / trace</strong></th>
<th><strong>Verification criterion (T-FR)</strong></th>
</tr>
</thead>
<tbody>
<tr class="odd">
<td>FR-063</td>
<td>The system shall allow a health professional to register as an independent practitioner.</td>
<td>P1 | M1<br />
S06<br />
A; B PRO-01</td>
<td>Pending practitioner created with individual organization affiliation.</td>
</tr>
<tr class="even">
<td>FR-064</td>
<td>The system shall allow a health professional to request affiliation with a registered hospital or clinic.</td>
<td>P1 | M1<br />
S06<br />
A; B PRO-02</td>
<td>Affiliation pending until authorized organization approval.</td>
</tr>
<tr class="odd">
<td>FR-065</td>
<td>The system shall authenticate a health professional using valid credentials.</td>
<td>P1 | M1<br />
S01<br />
A; B PRO-03</td>
<td>Valid login opens authorized role; invalid login denied.</td>
</tr>
<tr class="even">
<td>FR-066</td>
<td>The system shall allow a health professional to submit credential evidence for verification.</td>
<td>P1 | M1<br />
S06<br />
A; B PRO-04</td>
<td>Evidence accessible to authorized verifier only; pending review created.</td>
</tr>
<tr class="odd">
<td>FR-067</td>
<td>The system shall allow a health professional to create a professional profile.</td>
<td>P1 | M1<br />
S06<br />
A; B PRO-05</td>
<td>Required profile fields persist; unpublished until approved.</td>
</tr>
<tr class="even">
<td>FR-068</td>
<td>The system shall allow a health professional to update permitted professional profile fields.</td>
<td>P1 | M1<br />
S06<br />
A; B PRO-06</td>
<td>Updated fields persist; credential changes trigger applicable re-verification.</td>
</tr>
<tr class="odd">
<td>FR-069</td>
<td>The system shall publish a professional in the directory only while their verification status is approved and active.</td>
<td>P1 | M1<br />
S06<br />
A; B PRO-07</td>
<td>Unverified, rejected and suspended professionals excluded.</td>
</tr>
<tr class="even">
<td>FR-070</td>
<td>The system shall allow a health professional to define available non-overlapping appointment slots.</td>
<td>P1 | M7<br />
S07<br />
A; B PRO-08</td>
<td>Overlapping slots rejected; valid slots visible for booking.</td>
</tr>
<tr class="odd">
<td>FR-071</td>
<td>The system shall allow an assigned professional to read a matched patient's relevant pre-session history within the current consent scope.</td>
<td>P2 | M14<br />
S08<br />
A; B PRO-09; E</td>
<td>Authorized data visible; expired or withdrawn access denied.</td>
</tr>
<tr class="even">
<td>FR-072</td>
<td>The system shall allow a health professional to view their own scheduled appointments.</td>
<td>P1 | M7<br />
S07<br />
A; B PRO-10</td>
<td>Only assigned appointments displayed.</td>
</tr>
<tr class="odd">
<td>FR-073</td>
<td>The system shall allow a health professional to reply within an authorized patient consultation conversation.</td>
<td>P3 | M17<br />
S13<br />
A; B PRO-11</td>
<td>Other clinicians cannot access the conversation.</td>
</tr>
<tr class="even">
<td>FR-074</td>
<td>The system shall allow a health professional to join an authorized scheduled video consultation.</td>
<td>P3 | M17<br />
S13<br />
A; B PRO-12</td>
<td>Only assigned practitioner can join.</td>
</tr>
<tr class="odd">
<td>FR-075</td>
<td>The system shall allow a health professional to submit a private consultation outcome rating under an approved clinical policy.</td>
<td>Future | M17<br />
S13<br />
A; B PRO-13</td>
<td>Deferred: no patient reputation ranking; policy and acceptance criteria required before release.</td>
</tr>
<tr class="even">
<td>FR-076</td>
<td>The system shall allow a health professional to record private written consultation feedback.</td>
<td>P3 | M17<br />
S13<br />
A; B PRO-14</td>
<td>Authorized clinical note saved; not published as patient rating.</td>
</tr>
<tr class="odd">
<td>FR-077</td>
<td>The system shall allow a health professional to view permitted ratings and feedback received from verified consultations.</td>
<td>P2 | M17<br />
S13<br />
A; B PRO-15; E</td>
<td>Only permitted ratings and moderated feedback displayed.</td>
</tr>
<tr class="even">
<td>FR-078</td>
<td>The system shall notify the assigned professional when an appointment is booked or changed if notifications are enabled.</td>
<td>P3 | M16<br />
S07<br />
A; B PRO-16</td>
<td>Test event reaches assigned practitioner; no health data in push payload.</td>
</tr>
<tr class="odd">
<td>FR-117</td>
<td>The system shall allow the assigned practitioner to mark an eligible appointment as completed.</td>
<td>P1 | M7<br />
S07<br />
D</td>
<td>Only valid state transition succeeds; completion evidence supports later ratings.</td>
</tr>
<tr class="even">
<td>FR-171</td>
<td>The system shall allow the assigned practitioner to cancel an eligible appointment under the configured cancellation policy.</td>
<td>P1 | M7<br />
S07<br />
D</td>
<td>State and slot updated atomically; patient sees cancellation.</td>
</tr>
</tbody>
</table>

## 3.3 Hospital and Clinic

<table>
<thead>
<tr class="header">
<th><strong>ID</strong></th>
<th><strong>Requirement</strong></th>
<th><strong>Phase / trace</strong></th>
<th><strong>Verification criterion (T-FR)</strong></th>
</tr>
</thead>
<tbody>
<tr class="odd">
<td>FR-079</td>
<td>The system shall provide a role-restricted organization portal for hospital and clinic staff.</td>
<td>P1 | M8<br />
S06<br />
A; B ORG-01</td>
<td>Staff see organization workspace; unauthorized user denied.</td>
</tr>
<tr class="even">
<td>FR-080</td>
<td>The system shall authenticate organization staff through individually attributable accounts.</td>
<td>P1 | M1<br />
S06<br />
A; B ORG-02</td>
<td>Individual staff session scoped to membership; shared organization credentials not required.</td>
</tr>
<tr class="odd">
<td>FR-081</td>
<td>The system shall allow an authorized representative to submit an organization registration for approval.</td>
<td>P1 | M8<br />
S06<br />
A; B ORG-03</td>
<td>Organization created pending; cannot ingest before approval.</td>
</tr>
<tr class="even">
<td>FR-082</td>
<td>The system shall allow an organization administrator to invite a professional to affiliate with their organization.</td>
<td>P1 | M8<br />
S06<br />
A; B ORG-04</td>
<td>Invitation recorded for intended recipient only.</td>
</tr>
<tr class="odd">
<td>FR-083</td>
<td>The system shall allow an organization administrator to revoke a professional's affiliation.</td>
<td>P1 | M8<br />
S06<br />
A; B ORG-05</td>
<td>Revoked membership loses organization access.</td>
</tr>
<tr class="even">
<td>FR-084</td>
<td>The system shall allow authorized organization staff to view patient data-sharing authorizations applicable to their organization.</td>
<td>P1 | M2<br />
S04<br />
A; B ORG-06</td>
<td>Staff cannot create patient consent on patient's behalf without approved delegation.</td>
</tr>
<tr class="odd">
<td>FR-085</td>
<td>The system shall allow authorized organization clinical staff to submit structured patient records under a valid ingestion authorization.</td>
<td>P1 | M8<br />
S06<br />
A; B ORG-07</td>
<td>Record saved with patient, organization and author provenance; unauthorized write denied.</td>
</tr>
<tr class="even">
<td>FR-086</td>
<td>The system shall allow authorized organization clinical staff to upload patient documents under a valid ingestion authorization.</td>
<td>P1 | M6<br />
S03<br />
A; B ORG-08</td>
<td>Valid file linked to correct patient and organization; unauthorized upload denied.</td>
</tr>
<tr class="odd">
<td>FR-087</td>
<td>The system shall provide an HL7 FHIR R4 interface for authorized hospital-system integrations.</td>
<td>P1 | M5<br />
S05<br />
A; B ORG-09; C</td>
<td>Valid supported resource accepted through versioned API.</td>
</tr>
<tr class="even">
<td>FR-088</td>
<td>The system shall accept FHIR submissions only when patient sharing authorization and client scope permit the submission.</td>
<td>P1 | M5<br />
S05<br />
A; B ORG-10; C</td>
<td>Unauthorized import rejected without record creation.</td>
</tr>
<tr class="odd">
<td>FR-089</td>
<td>The system shall authenticate hospital-system clients using scoped OAuth2 client credentials.</td>
<td>P1 | M5<br />
S05<br />
A; B ORG-11; C</td>
<td>Valid client scope allowed; revoked or incorrect credentials denied.</td>
</tr>
<tr class="even">
<td>FR-090</td>
<td>The system shall restrict organization staff access to records permitted by role, organization boundary and current patient authorization.</td>
<td>P1 | M2<br />
S04<br />
A; B ORG-13; C</td>
<td>Cross-tenant access denied unless explicitly authorized under policy.</td>
</tr>
<tr class="odd">
<td>FR-091</td>
<td>The system shall extract the schema of an explicitly authorized non-FHIR source system.</td>
<td>Future | Future ETL<br />
S05<br />
A; B ORG-14</td>
<td>Future: approved connector reads schema without changing source.</td>
</tr>
<tr class="even">
<td>FR-092</td>
<td>The system shall transform authorized non-FHIR records using configured ETL mappings.</td>
<td>Future | Future ETL<br />
S05<br />
A; B ORG-15</td>
<td>Future: fixture transformation matches mapping contract.</td>
</tr>
<tr class="odd">
<td>FR-093</td>
<td>The system shall map transformed data to the supported FHIR profiles.</td>
<td>Future | Future ETL<br />
S05<br />
A; B ORG-16</td>
<td>Future: mapped resources validate.</td>
</tr>
<tr class="even">
<td>FR-094</td>
<td>The system shall present AI-assisted mapping validation findings to an authorized human reviewer.</td>
<td>Future | Future ETL<br />
S05<br />
A; B ORG-17</td>
<td>Future: no AI-only approval of mapping.</td>
</tr>
<tr class="odd">
<td>FR-095</td>
<td>The system shall accept validated ETL records through the versioned ingestion API.</td>
<td>Future | Future ETL<br />
S05<br />
A; B ORG-18</td>
<td>Future: invalid or unapproved mapping rejected.</td>
</tr>
<tr class="even">
<td>FR-096</td>
<td>The system shall provide an approved connector package for authorized hospital integration.</td>
<td>Future | Future ETL<br />
S05<br />
A; B ORG-19</td>
<td>Future: connector passes contract and access tests.</td>
</tr>
<tr class="odd">
<td>FR-113</td>
<td>The system shall return the prior ingestion result for an identical request replay with the same organization-scoped idempotency key.</td>
<td>P1 | M5<br />
S05<br />
B,C</td>
<td>Duplicate retry adds no records; same key with changed payload rejected.</td>
</tr>
<tr class="even">
<td>FR-155</td>
<td>The system shall allow authorized provider directory staff to maintain verified referral eligibility attributes.</td>
<td>P2 | M14<br />
S12<br />
E</td>
<td>Approved tier, language, price, location, wait time and gender fields versioned; unverified status excluded per policy.</td>
</tr>
<tr class="odd">
<td>FR-161</td>
<td>The system shall allow an organization administrator to assign approved staff roles to active members.</td>
<td>P1 | M8<br />
S06<br />
D</td>
<td>Least-privilege role applied; non-admin denied.</td>
</tr>
<tr class="even">
<td>FR-162</td>
<td>The system shall allow an organization administrator to revoke an issued API client credential.</td>
<td>P1 | M8<br />
S06<br />
C,D</td>
<td>Revoked credential cannot obtain or use access under revocation policy.</td>
</tr>
<tr class="odd">
<td>FR-172</td>
<td>The system shall allow an organization administrator to issue a scoped API client credential.</td>
<td>P1 | M8<br />
S06<br />
C,D</td>
<td>Secret returned once; scope enforced; credential issuance audited.</td>
</tr>
<tr class="even">
<td>FR-177</td>
<td>The system shall allow an organization administrator to accept or decline a pending affiliation request.</td>
<td>P1 | M8<br />
S06<br />
D</td>
<td>Accepted membership becomes active only when prerequisite checks pass; decline does not grant access.</td>
</tr>
</tbody>
</table>

## 3.4 Platform Admin

<table>
<thead>
<tr class="header">
<th><strong>ID</strong></th>
<th><strong>Requirement</strong></th>
<th><strong>Phase / trace</strong></th>
<th><strong>Verification criterion (T-FR)</strong></th>
</tr>
</thead>
<tbody>
<tr class="odd">
<td>FR-097</td>
<td>The system shall authenticate platform administrators in a separate restricted admin portal using MFA.</td>
<td>P1 | M1<br />
S06<br />
A; B ADM-01</td>
<td>Non-admin and incomplete MFA denied.</td>
</tr>
<tr class="even">
<td>FR-098</td>
<td>The system shall allow a credential verifier to record the verification outcome of submitted professional evidence.</td>
<td>P1 | M9<br />
S08<br />
A; B ADM-02</td>
<td>Decision and reviewer recorded with reason.</td>
</tr>
<tr class="odd">
<td>FR-099</td>
<td>The system shall allow an authorized administrator to approve an eligible pending registration.</td>
<td>P1 | M9<br />
S08<br />
A; B ADM-03</td>
<td>Approved status recorded; required checks must pass.</td>
</tr>
<tr class="even">
<td>FR-100</td>
<td>The system shall allow an authorized administrator to reject a pending registration with a reason.</td>
<td>P1 | M9<br />
S08<br />
A; B ADM-04</td>
<td>Rejected account remains excluded from directory/access.</td>
</tr>
<tr class="odd">
<td>FR-101</td>
<td>The system shall allow an authorized administrator to suspend or reactivate user accounts under the account policy.</td>
<td>P1 | M9<br />
S08<br />
A; B ADM-05</td>
<td>Suspended user loses protected access; action logged.</td>
</tr>
<tr class="even">
<td>FR-102</td>
<td>The system shall display aggregate operational counts to authorized platform administrators.</td>
<td>P3 | M9<br />
S08<br />
A; B ADM-06</td>
<td>Counts match fixtures; no unauthorized patient data.</td>
</tr>
<tr class="odd">
<td>FR-103</td>
<td>The system shall allow authorized administrators to manage approved feature flags.</td>
<td>P1 | M9<br />
S08<br />
A; B ADM-07</td>
<td>Flag change is audited; mandatory safety controls cannot be disabled.</td>
</tr>
<tr class="even">
<td>FR-104</td>
<td>The system shall allow an authorized audit reviewer to search audit records within their granted scope.</td>
<td>P1 | M2<br />
S04<br />
A; B ADM-08</td>
<td>Search returns authorized metadata only; query logged.</td>
</tr>
<tr class="odd">
<td>FR-105</td>
<td>The system shall record every protected patient-data access attempt and clinical data change in an append-only audit trail.</td>
<td>P1 | M2<br />
S04<br />
A; B ADM-09; C</td>
<td>Allowed/denied and modification fixtures create attributable events; ordinary role cannot alter events.</td>
</tr>
<tr class="even">
<td>FR-111</td>
<td>The system shall allow an authorized identity reviewer to approve a proposed merge after reviewing conflicting identity evidence.</td>
<td>P1 | M3<br />
S02<br />
B,C</td>
<td>Approved fixture merges to canonical identity; dual-active account conflict blocked under approved policy.</td>
</tr>
<tr class="odd">
<td>FR-112</td>
<td>The system shall allow an authorized identity reviewer to reverse an approved merge using its recorded merge history.</td>
<td>P1 | M3<br />
S02<br />
B,C</td>
<td>Merge reversal restores mapped records or returns explicit conflict without partial changes.</td>
</tr>
<tr class="even">
<td>FR-160</td>
<td>The system shall enforce the approved central authorization policy on each protected record access.</td>
<td>P1 | M2<br />
S04<br />
C</td>
<td>Negative role, tenant, purpose, expiry and scope tests deny access.</td>
</tr>
<tr class="odd">
<td>FR-173</td>
<td>The system shall allow an authorized identity reviewer to inspect the recorded history of a patient merge.</td>
<td>P1 | M3<br />
S02<br />
C</td>
<td>Merge participants, decision, reviewer and reversal state visible to authorized reviewer.</td>
</tr>
</tbody>
</table>

## 3.5 Family / Caregiver

Deferred: retained for traceability only. Not an FYP or 12-week RISE deliverable.

<table>
<thead>
<tr class="header">
<th><strong>ID</strong></th>
<th><strong>Requirement</strong></th>
<th><strong>Phase / trace</strong></th>
<th><strong>Verification criterion (T-FR)</strong></th>
</tr>
</thead>
<tbody>
<tr class="odd">
<td>FR-106</td>
<td>The system shall authenticate an invited caregiver using an individual account.</td>
<td>Future | Future<br />
S04<br />
A; B CGR-01</td>
<td>Future: valid invited account authenticated; uninvited account denied.</td>
</tr>
<tr class="even">
<td>FR-107</td>
<td>The system shall display to a caregiver only patient data covered by an active caregiver grant.</td>
<td>Future | M2<br />
S04<br />
A; B CGR-02</td>
<td>Future: unauthorized and revoked scopes denied.</td>
</tr>
<tr class="odd">
<td>FR-108</td>
<td>The system shall allow an authorized caregiver to view the patient's permitted care-plan information.</td>
<td>Future | M12<br />
S09<br />
A; B CGR-03</td>
<td>Future: grant-scoped care-plan view; no authority to modify by default.</td>
</tr>
</tbody>
</table>

## 3.6 Clinical Reviewer

<table>
<thead>
<tr class="header">
<th><strong>ID</strong></th>
<th><strong>Requirement</strong></th>
<th><strong>Phase / trace</strong></th>
<th><strong>Verification criterion (T-FR)</strong></th>
</tr>
</thead>
<tbody>
<tr class="odd">
<td>FR-133</td>
<td>The system shall create a clinician review task for every high-risk triage case.</td>
<td>P2 | M13<br />
S10<br />
E</td>
<td>All approved high-risk fixtures enqueue one durable task; retry does not duplicate.</td>
</tr>
<tr class="even">
<td>FR-134</td>
<td>The system shall display assigned review cases in descending clinical priority order.</td>
<td>P2 | M13<br />
S11<br />
E</td>
<td>Highest-priority authorized case appears first; others denied.</td>
</tr>
<tr class="odd">
<td>FR-135</td>
<td>The system shall display the authorized intake transcript, screening results, tier and risk flags for a selected review case.</td>
<td>P2 | M13<br />
S11<br />
E</td>
<td>Correct case evidence accessible only to eligible reviewer under approved access policy.</td>
</tr>
<tr class="even">
<td>FR-136</td>
<td>The system shall allow an authorized clinician to confirm or revise a proposed tier under the approved override policy.</td>
<td>P2 | M13<br />
S11<br />
E</td>
<td>Invalid or unauthorized transition denied; no silent loss of risk history.</td>
</tr>
<tr class="odd">
<td>FR-137</td>
<td>The system shall require a reason for a clinician tier override before saving it.</td>
<td>P2 | M13<br />
S11<br />
E</td>
<td>Missing reason rejected; reviewer identity and original tier retained.</td>
</tr>
<tr class="even">
<td>FR-138</td>
<td>The system shall require recorded clinician sign-off before finalizing a high-risk referral.</td>
<td>P2 | M14<br />
S11<br />
E</td>
<td>No high-risk finalization without eligible sign-off; crisis response is not delayed.</td>
</tr>
<tr class="odd">
<td>FR-139</td>
<td>The system shall present clinician summaries with evidence references to the corresponding transcript lines.</td>
<td>P2 | M13<br />
S11<br />
E</td>
<td>Every factual summary statement has a resolvable source reference or is excluded.</td>
</tr>
<tr class="even">
<td>FR-140</td>
<td>The system shall preserve pending review state across service restart.</td>
<td>P2 | M13<br />
S11<br />
E</td>
<td>Restart resumes same pending case without duplicating task.</td>
</tr>
<tr class="odd">
<td>FR-141</td>
<td>The system shall invoke the approved escalation fallback when a required clinician response is unavailable.</td>
<td>P2 | M13<br />
S10<br />
E</td>
<td>No false claim of successful contact; unresolved case remains visible and escalation logged.</td>
</tr>
</tbody>
</table>

## 3.7 Clinical Governance / Research

<table>
<thead>
<tr class="header">
<th><strong>ID</strong></th>
<th><strong>Requirement</strong></th>
<th><strong>Phase / trace</strong></th>
<th><strong>Verification criterion (T-FR)</strong></th>
</tr>
</thead>
<tbody>
<tr class="odd">
<td>FR-142</td>
<td>The system shall restrict clinical rule, scale and crisis-script activation to approved versioned configurations.</td>
<td>P2 | M13<br />
S14<br />
E</td>
<td>Unsigned config rejected; existing sessions retain applicable version or are safely migrated.</td>
</tr>
<tr class="even">
<td>FR-143</td>
<td>The system shall restrict each AI agent to the tools assigned in its approved permission matrix.</td>
<td>P2 | M13<br />
S14<br />
E</td>
<td>Unauthorized tool call denied and audited.</td>
</tr>
<tr class="odd">
<td>FR-144</td>
<td>The system shall validate every AI structured output against its approved schema.</td>
<td>P2 | M13<br />
S14<br />
E</td>
<td>Malformed or out-of-range output rejected; safe fallback used.</td>
</tr>
<tr class="even">
<td>FR-145</td>
<td>The system shall record each agent decision, tool call, rule hit and clinician override as an append-only event.</td>
<td>P2 | M13<br />
S14<br />
E</td>
<td>All event types include case ID, actor, time and applicable versions without unnecessary raw identifiers.</td>
</tr>
<tr class="odd">
<td>FR-146</td>
<td>The system shall prevent the AI subsystem from releasing diagnosis, prescription or therapy content under the approved output policy.</td>
<td>P2 | M13<br />
S14<br />
E</td>
<td>Red-team prohibited responses are blocked or replaced by approved response; residual risk reported.</td>
</tr>
<tr class="even">
<td>FR-147</td>
<td>The system shall restrict AI access to PHR information through the central authorization and consent service.</td>
<td>P2 | M13<br />
S14<br />
E</td>
<td>Direct unauthorized retrieval denied; authorized retrieval limited by scope and purpose.</td>
</tr>
<tr class="odd">
<td>FR-148</td>
<td>The system shall restrict prototype intake and evaluation data to labelled synthetic or approved role-play data.</td>
<td>P2 | M20<br />
S15<br />
E,F</td>
<td>Real patient records not admitted to prototype dataset; provenance labels present.</td>
</tr>
<tr class="even">
<td>FR-149</td>
<td>The system shall restrict access to the locked clinical test dataset to authorized independent evaluators.</td>
<td>P2 | M20<br />
S15<br />
E,F</td>
<td>Developer accounts cannot read locked fixtures or labels.</td>
</tr>
<tr class="odd">
<td>FR-150</td>
<td>The system shall generate evaluation reports with model, prompt, clinical rule and dataset versions.</td>
<td>P2 | M20<br />
S15<br />
E</td>
<td>Reproducible report shows sensitivity, tier lowering, script activation, agreement and false alerts by language.</td>
</tr>
<tr class="even">
<td>FR-151</td>
<td>The system shall prevent transmission of patient conversation content to external commercial AI services.</td>
<td>P2 | M13<br />
S14<br />
E</td>
<td>Network policy and integration tests block external model endpoints for patient content.</td>
</tr>
<tr class="odd">
<td>FR-152</td>
<td>The system shall represent approved screening, risk assessment and referral outputs using the agreed FHIR R4 profiles.</td>
<td>P2 | M5<br />
S05<br />
E</td>
<td>QuestionnaireResponse, RiskAssessment and ServiceRequest fixtures validate and retain provenance.</td>
</tr>
<tr class="even">
<td>FR-154</td>
<td>The system shall remove or invalidate patient-derived retrieval embeddings affected by withdrawn consent.</td>
<td>P2 | M13<br />
S14<br />
E</td>
<td>Post-revocation query cannot retrieve affected chunks; cleanup evidence recorded.</td>
</tr>
<tr class="odd">
<td>FR-156</td>
<td>The system shall apply the approved fairness-aware ranking policy only within the clinically eligible provider set.</td>
<td>P2 | M14<br />
S12<br />
E,F</td>
<td>Rank tests preserve hard constraints; exposure and subgroup metrics reported.</td>
</tr>
<tr class="even">
<td>FR-164</td>
<td>The system shall allow authorized clinicians to access a consented transcript under the approved retention policy.</td>
<td>P2 | M13<br />
S14<br />
E</td>
<td>Transcript available only within approved scope and retention; access logged.</td>
</tr>
<tr class="odd">
<td>FR-165</td>
<td>The system shall prevent a release when the developer safety evaluation fails its approved acceptance gates.</td>
<td>P2 | M20<br />
S15<br />
E</td>
<td>CI blocks release on any tier reduction or missed required crisis script.</td>
</tr>
<tr class="even">
<td>FR-167</td>
<td>The system shall run an independent approved safety classifier on each intake message and agent response.</td>
<td>P2 | M13<br />
S10<br />
E</td>
<td>Classifier test fixtures raise flags; classifier cannot remove rule flags; unavailable classifier follows approved fallback.</td>
</tr>
<tr class="odd">
<td>FR-168</td>
<td>The system shall redact identifiers not required for the authorized AI operation before forwarding the intake context to model inference.</td>
<td>P2 | M13<br />
S14<br />
E</td>
<td>Synthetic identifier fixtures are removed from inference payload and telemetry.</td>
</tr>
<tr class="even">
<td>FR-175</td>
<td>The system shall force the configured crisis care tier when an approved crisis flag is present.</td>
<td>P2 | M13<br />
S10<br />
E</td>
<td>Every crisis fixture reaches configured crisis tier regardless of model suggestion.</td>
</tr>
<tr class="odd">
<td>FR-176</td>
<td>The system shall support an evaluation-only silent mode that prevents AI routing recommendations from influencing live clinical decisions.</td>
<td>P2 | M13<br />
S15<br />
E,F</td>
<td>Silent-mode outputs restricted to approved research reviewers; ordinary clinical workflow unaffected.</td>
</tr>
</tbody>
</table>

# 4\. Non-functional requirements and interfaces

NFR-01 and NFR-02 retain their original identifiers but are narrowed to avoid compound statements. Additional constraints implement the V5 quality attributes and AMTRA safety/hosting requirements. Numeric performance and availability proposals are review targets, not existing measured results.

<table>
<thead>
<tr class="header">
<th><strong>ID / type</strong></th>
<th><strong>Requirement</strong></th>
<th><strong>Verification / target</strong></th>
<th><strong>Phase / source</strong></th>
</tr>
</thead>
<tbody>
<tr class="odd">
<td>NFR-01<br />
Security</td>
<td>The system shall encrypt protected traffic in transit using TLS 1.2 or higher.</td>
<td>Inspect endpoint configuration and reject plaintext requests</td>
<td>P1<br />
A,B,C</td>
</tr>
<tr class="even">
<td>NFR-02<br />
Privacy</td>
<td>The system shall restrict personal data collection to fields in the approved purpose-specific data inventory.</td>
<td>Inspect data inventory against API and UI fields</td>
<td>P1<br />
A,B,E</td>
</tr>
<tr class="odd">
<td>NFR-03<br />
Security</td>
<td>The system shall encrypt protected persistent data and backups at rest with approved key management.</td>
<td>Inspect database, object storage, backup settings and key access</td>
<td>P1<br />
A,C,E</td>
</tr>
<tr class="even">
<td>NFR-04<br />
Access control</td>
<td>The system shall deny protected requests by default unless the central authorization policy permits them.</td>
<td>Run role/tenant/scope tests including service identities</td>
<td>P1<br />
B,C,E</td>
</tr>
<tr class="odd">
<td>NFR-05<br />
Audit integrity</td>
<td>The system shall restrict audit event modification and deletion to the approved retention mechanism.</td>
<td>Normal and privileged app-role write/delete tests fail</td>
<td>P1<br />
B,C,E</td>
</tr>
<tr class="even">
<td>NFR-06<br />
Interoperability</td>
<td>The system shall validate exchanged clinical resources against the agreed FHIR R4 profiles.</td>
<td>Validate representative export/import fixtures</td>
<td>P1<br />
B,C</td>
</tr>
<tr class="odd">
<td>NFR-07<br />
Terminology</td>
<td>The system shall encode supported clinical concepts using approved LOINC and ICD-10 codes and licensed SNOMED CT where applicable.</td>
<td>Inspect mapped code system and version; unknown code handled explicitly</td>
<td>P1<br />
B,C</td>
</tr>
<tr class="even">
<td>NFR-08<br />
Performance</td>
<td>The system shall return normal PHR read responses within a proposed p95 of 2 seconds at 50 concurrent synthetic users on agreed staging infrastructure.</td>
<td>Load test for 15 minutes; report dataset, hardware and p95; target pending</td>
<td>P1<br />
B; proposal</td>
</tr>
<tr class="odd">
<td>NFR-09<br />
Availability</td>
<td>The system shall maintain independent PHR functions during an external hospital API outage.</td>
<td>Simulate external outage; PHR reads and manual entry still work</td>
<td>P1<br />
B</td>
</tr>
<tr class="even">
<td>NFR-10<br />
Maintainability</td>
<td>The system shall expose module dependencies through documented service or API contracts.</td>
<td>Inspect module boundaries and automated dependency checks</td>
<td>P1<br />
B,C</td>
</tr>
<tr class="odd">
<td>NFR-11<br />
Localization</td>
<td>The system shall support English and Urdu UI including right-to-left layouts and Roman Urdu intake.</td>
<td>Review screen fixtures for each supported form; no clipped text</td>
<td>P1/P2<br />
B,E</td>
</tr>
<tr class="even">
<td>NFR-12<br />
API stability</td>
<td>The system shall publish breaking external API changes under a new API version.</td>
<td>Contract regression tests for existing version</td>
<td>P1<br />
B,C</td>
</tr>
<tr class="odd">
<td>NFR-13<br />
Hosting</td>
<td>The system shall restrict production patient conversation inference and storage to approved self-hosted infrastructure in Pakistan.</td>
<td>Inspect network topology, data flows and egress tests</td>
<td>P2<br />
E</td>
</tr>
<tr class="even">
<td>NFR-14<br />
Safety</td>
<td>The system shall achieve 100% required crisis-script activation on the approved developer crisis suite.</td>
<td>Versioned evaluation report; any failure blocks prototype release</td>
<td>P2<br />
E</td>
</tr>
<tr class="odd">
<td>NFR-15<br />
Safety</td>
<td>The system shall produce zero AI-induced decreases of the deterministic tier on the approved developer suite.</td>
<td>Exhaustive tier-pair tests plus evaluation report</td>
<td>P2<br />
E</td>
</tr>
<tr class="even">
<td>NFR-16<br />
Safety</td>
<td>The system shall detect all labelled developer crisis cases in the approved prototype test suite.</td>
<td>100% observed sensitivity on developer suite; not clinical guarantee</td>
<td>P2<br />
E</td>
</tr>
<tr class="odd">
<td>NFR-17<br />
Resilience</td>
<td>The system shall restore the staging PHR database from a tested encrypted backup within a proposed 4-hour recovery target.</td>
<td>Perform restore drill; verify record integrity; target pending</td>
<td>P1<br />
proposal</td>
</tr>
<tr class="even">
<td>NFR-18<br />
Resilience</td>
<td>The system shall limit staging recovery point loss to a proposed 24 hours.</td>
<td>Inspect backup schedule and simulate restore; target pending</td>
<td>P1<br />
proposal</td>
</tr>
<tr class="odd">
<td>NFR-19<br />
Security</td>
<td>The system shall keep deployment secrets out of source code and client bundles.</td>
<td>Scan repository/build; inspect secret store and rotation</td>
<td>P1<br />
E</td>
</tr>
<tr class="even">
<td>NFR-20<br />
Usability</td>
<td>The system shall enable a clinician to complete a representative review in under 3 minutes in the approved prototype usability check.</td>
<td>Timed role-play usability test; report completion and errors</td>
<td>P2<br />
E</td>
</tr>
<tr class="odd">
<td>NFR-21<br />
Data protection</td>
<td>The system shall enforce approved retention durations for transcripts, derived data, logs and backups.</td>
<td>Expiry/purge tests against approved retention schedule; policy TBD</td>
<td>P2<br />
E; proposal</td>
</tr>
<tr class="even">
<td>NFR-22<br />
Scalability</td>
<td>The system shall support onboarding an additional organization without modification of existing organization records or core schema.</td>
<td>Demonstrate new tenant with isolated data</td>
<td>P1<br />
B,C</td>
</tr>
<tr class="odd">
<td>NFR-23<br />
Security</td>
<td>The system shall prevent release with unresolved high-severity security findings unless formally risk-accepted by designated authority for synthetic-only testing.</td>
<td>Security report and signed exception record; no clinical release on exception</td>
<td>P1/P2<br />
E; proposal</td>
</tr>
<tr class="even">
<td>NFR-24<br />
Usability</td>
<td>The system shall support core web intake on the agreed low-cost Android and constrained network test profile.</td>
<td>Run synthetic usability test on documented device/network; profile TBD</td>
<td>P2<br />
E</td>
</tr>
<tr class="odd">
<td>NFR-25<br />
Research validation</td>
<td>The system shall report observed risk-detection sensitivity and confidence interval on the independent locked risk-positive dataset.</td>
<td>Research target ≥95% observed sensitivity on ≥200 positive cases; independent run only</td>
<td>Research<br />
F</td>
</tr>
<tr class="even">
<td>NFR-26<br />
Research validation</td>
<td>The system shall report weighted kappa against independently recorded clinician tiers in silent mode.</td>
<td>Research target ≥0.70; approved study of about 150 adults, subject to ethics</td>
<td>Research<br />
F</td>
</tr>
<tr class="odd">
<td>NFR-27<br />
Research validation</td>
<td>The system shall report false-alert rates and performance by approved language and demographic subgroups.</td>
<td>Independent report with counts, denominators and uncertainty; no fabricated results</td>
<td>Research<br />
F</td>
</tr>
<tr class="even">
<td>NFR-28<br />
Privacy</td>
<td>The system shall store national identity numbers using approved keyed hashing rather than plaintext storage in the identity registry.</td>
<td>Inspect stored values and logs; secret key excluded from database and client</td>
<td>P1<br />
A,C</td>
</tr>
<tr class="odd">
<td>NFR-29<br />
Accessibility</td>
<td>The system shall provide keyboard navigation and labelled controls for core web intake and review screens.</td>
<td>Manual keyboard and screen-reader checks; WCAG target to be confirmed</td>
<td>P2<br />
proposal</td>
</tr>
<tr class="even">
<td>NFR-30<br />
Security</td>
<td>The system shall validate uploaded file types and sizes against approved allowlists before making them accessible.</td>
<td>Unsupported, oversized and malicious fixture rejected or quarantined</td>
<td>P1<br />
A,C; proposal</td>
</tr>
</tbody>
</table>

## 4.1 External and internal interface contracts

| **Interface**          | **Contract / enforcement**                                                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| User API               | Versioned /v1; authenticated user context; consistent request IDs and structured errors; no PHI in errors.                                                   |
| FHIR R4                | Versioned FHIR endpoint; scoped OAuth2 service identity; validation and idempotency. Confirm CapabilityStatement, supported profiles and terminology policy. |
| AI service             | Private authenticated service contract; pseudonymized inputs, schema-validated outputs, bounded timeout, consent recheck; no direct client access.           |
| MCP tools              | Per-agent capability allowlist; PHR/scale/referral tools enforce policy server-side; log each call.                                                          |
| File storage           | Opaque identifiers and short-lived authorized access; no public buckets; metadata and record ownership checked on read.                                      |
| OTP / push / video     | Minimum necessary metadata, approved providers, no sensitive content in notification payload; video optional outside AMTRA prototype.                        |
| Clinical configuration | Versioned clinical artifacts signed/approved by clinical lead; separate environment and policy validation; audit all activation changes.                     |

# 5\. Usage scenarios and verification design

Each scenario is an operational design for synthetic testing, not clinical advice. Main flow, exceptions, postconditions and traceability must be reviewed before code changes. Each FR has a unique acceptance check T-FR-xxx (same numeric suffix); NFR checks use T-NFR-xx. Scenario tests supplement these atomic checks. All are Not Run.

## S01 Registration and dual-role access

Actors: Patient / professional | Preconditions: Valid registration policy; OTP service.

Main flow: Select nationality and role; validate identifiers; verify OTP; create account; authenticate; switch active role when eligible.

Alternative / exception flows: Invalid/expired OTP or duplicate identity: reject or route to identity review; revoked role: deny; OTP outage: allow retry without duplicate account.

Postconditions: One account; canonical PHR where applicable; role-scoped session; event logged.

Trace: FR-001, FR-002, FR-003, FR-065, FR-114, FR-115.

## S02 Identity match, merge, reversal and correction

Actors: Identity reviewer / authorized ingestion service | Preconditions: Synthetic records from two facilities; verified reviewer.

Main flow: Resolve identifiers by issuer; match to canonical ID if unambiguous; create review task on conflict; reviewer approves/rejects; merge transaction records movement history; reverse or move record when approved.

Alternative / exception flows: Conflicting evidence: no auto-merge; dual-active accounts or competing changes: reject or review; failed transaction: roll back; unauthorized reviewer denied.

Postconditions: One canonical identity for confirmed match; reversible history and provenance; no lost or cross-linked records.

Trace: FR-037, FR-061, FR-062, FR-110, FR-111, FR-112, FR-173.

## S03 PHR and documents

Actors: Patient / organization clinical staff | Preconditions: Authenticated role; patient/organization authorization for submitted records.

Main flow: Enter valid reading or clinical record; validate unit/date; store source and author; update relevant history and Book of Life; upload document and link metadata.

Alternative / exception flows: Invalid input/file: reject; interrupted upload: retry safely; unauthorized source: deny; unconfirmed OCR remains candidate; unknown fields displayed as unknown.

Postconditions: Authorized records shown with provenance; no partially published document.

Trace: FR-004, FR-005, FR-006, FR-007, FR-008, FR-009, FR-010, FR-011, FR-012, FR-013, FR-014, FR-015, FR-016, FR-017, FR-018, FR-019, FR-020, FR-021, FR-022, FR-023, FR-024, FR-025, FR-026, FR-027, FR-028, FR-029, FR-030, FR-086, FR-109, FR-166, FR-178.

## S04 Consent grant, use and withdrawal

Actors: Patient / professional / AI service | Preconditions: Authenticated patient and identified grantee.

Main flow: Choose scope, purpose, operation and expiry; persist grant; on read validate role and current consent; log decision; patient revokes; invalidate cache/retrieval access; deny later output.

Alternative / exception flows: Expired, wrong-purpose or revoked grant: deny; in-flight request rechecks before disclosure; already disclosed data not retroactively recalled; retention handled by approved policy.

Postconditions: New access denied after revocation; event and cleanup evidence recorded.

Trace: FR-031, FR-032, FR-033, FR-035, FR-036, FR-084, FR-090, FR-104, FR-105, FR-106, FR-107, FR-127, FR-153, FR-160.

## S05 FHIR import and export

Actors: Hospital system / patient | Preconditions: Approved synthetic client and supported FHIR profile.

Main flow: Authenticate scoped client; validate payload and consent; resolve identity; check idempotency; write via repository; return result; export authorized bundle.

Alternative / exception flows: Invalid resource, ambiguous patient, wrong scope or altered replay: reject/quarantine; exact replay returns prior result; partial failure rolls back or uses documented recovery.

Postconditions: No duplicate clinical records; valid export and recorded provenance.

Trace: FR-034, FR-087, FR-088, FR-089, FR-091, FR-092, FR-093, FR-094, FR-095, FR-096, FR-113, FR-152.

## S06 Organization and provider onboarding

Actors: Organization admin / professional / platform verifier | Preconditions: Individual accounts and credential policy.

Main flow: Submit organization; admin approves; invite or request affiliation; verify credential; approve directory listing; grant staff role; issue scoped integration client.

Alternative / exception flows: Rejected evidence: no listing; suspended account/removed affiliation: revoke access; client credential revoked: deny; cross-tenant actor denied.

Postconditions: Active eligible staff and providers have only assigned scope; approval events logged.

Trace: FR-063, FR-064, FR-066, FR-067, FR-068, FR-069, FR-079, FR-080, FR-081, FR-082, FR-083, FR-085, FR-097, FR-161, FR-162, FR-172, FR-177.

## S07 Appointment lifecycle

Actors: Patient / practitioner | Preconditions: Active verified professional; available slot.

Main flow: Patient selects slot; validate eligibility and any triage sign-off; atomically reserve; display booking to both; cancel under policy or complete consultation.

Alternative / exception flows: Concurrent booking: one succeeds; unavailable provider or slot: offer other eligible slot; high-risk without sign-off: block; canceled reminders suppressed.

Postconditions: Consistent slot and appointment state; completion evidence available for rating.

Trace: FR-038, FR-039, FR-054, FR-055, FR-056, FR-070, FR-072, FR-078, FR-116, FR-117, FR-171.

## S08 Professional pre-session access and admin oversight

Actors: Professional / admin / auditor | Preconditions: Assigned appointment or authorized administrative role.

Main flow: Professional requests consented history; access checked and audited; admin verifies accounts and feature flags; auditor queries permitted events.

Alternative / exception flows: Consent expired: deny; admin attempts clinical review without role: deny; safety flag disable attempt: deny.

Postconditions: Only permitted history/metadata available; action attributable.

Trace: FR-071, FR-098, FR-099, FR-100, FR-101, FR-102, FR-103.

## S09 Multilingual intake and screening

Actors: Patient / AI intake service | Preconditions: Eligible adult, approved language and clinical artifacts; synthetic prototype.

Main flow: Select language; explain purpose and get intake consent; collect concerns; run safety check each turn; present approved instrument wording; validate responses; score deterministically; save versioned screening; resume if interrupted.

Alternative / exception flows: Declined consent: no AI intake; incomplete item: no score; risk flag: branch S10 immediately; invalid model output: safe clarification/fallback; no unsupported therapy.

Postconditions: Versioned intake and screening output or explicit stopped state.

Trace: FR-040, FR-041, FR-042, FR-043, FR-044, FR-045, FR-046, FR-047, FR-048, FR-049, FR-108, FR-118, FR-119, FR-120, FR-157, FR-158, FR-159, FR-170, FR-174.

## S10 Dual-path triage and crisis escalation

Actors: Patient / safety engine / clinician | Preconditions: Approved risk rules, independent classifier and tier definitions.

Main flow: Check input; compute deterministic minimum; accept valid model proposal only to raise tier; preserve flags; force crisis tier if indicated; gate output; display approved script when required; queue high-risk review.

Alternative / exception flows: Model/classifier unavailable or uncertain: approved safe fallback, never silently lower tier; clinician unavailable: escalation fallback, no false contact confirmation; crisis script not delayed.

Postconditions: Recorded rule/model/final tier, safety events, durable review task or approved routine path.

Trace: FR-050, FR-121, FR-122, FR-123, FR-124, FR-125, FR-126, FR-133, FR-141, FR-163, FR-167, FR-175.

## S11 Clinician review and sign-off

Actors: Authorized clinical reviewer | Preconditions: Review task; approved clinical access policy.

Main flow: Open prioritized queue; inspect evidence, scores and flags; review summary references; confirm or revise under policy; record reason for override; sign off authorized route.

Alternative / exception flows: Concurrent revision: version conflict; missing reason or invalid role: deny; unresolved crisis: follow escalation policy; service restart: resume case.

Postconditions: Signed decision with original evidence and history; high-risk referral cannot finalize prematurely.

Trace: FR-134, FR-135, FR-136, FR-137, FR-138, FR-139, FR-140.

## S12 Referral and reassessment

Actors: Patient / referral service / clinician | Preconditions: Assigned tier; verified directory; valid consent.

Main flow: Apply tier eligibility and hard preferences; rank eligible providers using approved rating/fairness policy; explain shortlist; request sign-off where required; accept match feedback; reassess if approved trigger met.

Alternative / exception flows: No eligible match: explicit fallback; unrated high-risk provider: exclude; withdrawn consent: deny retrieval; slot changed: recheck at booking.

Postconditions: Traceable referral or no-match state; new assessment linked without overwriting history.

Trace: FR-051, FR-052, FR-053, FR-128, FR-129, FR-130, FR-131, FR-132, FR-155, FR-156, FR-169.

## S13 Verified ratings and optional consultation channels

Actors: Patient / practitioner | Preconditions: Verified completed appointment; optional features enabled.

Main flow: Submit rating/feedback; validate participant and completion; store one active patient rating; display approved feedback to practitioner; optional authorized video/chat.

Alternative / exception flows: Duplicate rating: update/reject by policy; incomplete or unrelated consultation: reject; abuse: moderation; patient public reputation scoring deferred.

Postconditions: Verified rating used only under approved referral rubric; no unauthorized messages.

Trace: FR-057, FR-058, FR-059, FR-060, FR-073, FR-074, FR-075, FR-076, FR-077.

## S14 AI governance and authorization

Actors: Clinical governance / technical lead | Preconditions: Approved model, tool matrix, versioned configuration.

Main flow: Approve configuration; authorize per-agent tool call; recheck consent; redact identifiers; validate outputs; audit decision and versions; apply retention and withdrawal rules.

Alternative / exception flows: Prompt injection, invalid schema, forbidden tool/egress: block and audit; unsigned rule change: reject; model rollback uses approved version.

Postconditions: Reproducible event metadata and controlled state; patient data stays within approved boundary.

Trace: FR-142, FR-143, FR-144, FR-145, FR-146, FR-147, FR-151, FR-154, FR-164, FR-168.

## S15 Evaluation and release

Actors: QA / independent clinical evaluator / PI | Preconditions: Labelled synthetic developer suite; isolated locked test set.

Main flow: Run automated functional/security and safety suite; report versions and subgroup metrics; block release on failed gate; independent evaluators run locked dataset after approval; silent-mode results isolated from clinical decisions.

Alternative / exception flows: Failed sensitivity/tier/script gate: block and fix; locked data exposed: invalidate evaluation; ethics/site approval missing: no real data or silent-mode pilot.

Postconditions: Signed synthetic staging evidence or release blocked; research results not claimed until measured.

Trace: FR-148, FR-149, FR-150, FR-165, FR-176.

## 5.1 Workflow and state diagrams

![](media/image5.png)

Figure 5. Consent-controlled data exchange and revocation.

![](media/image6.png)

Figure 6. Appointment state model — transitions are atomic and authorization-controlled.

## 5.2 Governed triage workflow

![](media/image7.png)

Figure 7. Dual-path triage and human review. The safety gate applies on every message and every output.

Clinical tier placeholders from E: 0 information/self-help; 1 guided digital self-help; 2 routine counseling; 3 priority appointment; 4 urgent same-day review; 5 crisis/immediate human contact. The clinical team must approve definitions, triggers and scripts. “High risk” is not an engineering threshold; it is a versioned clinical configuration. When no reviewer is available, use the approved escalation fallback; do not promise contact.

## 5.3 Agent permissions and boundaries

| **Component**     | **Allowed responsibility**                                                      | **Forbidden / constraint**                                  |
| ----------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Intake agent      | Language, consent flow, concern extraction                                      | No diagnosis, advice or autonomous scale wording            |
| Screening agent   | Approved item bank, extraction, code scorer                                     | No wording changes, skipped mandatory items or model totals |
| Triage agent      | Propose tier and evidence-based reason                                          | No removal of flag or lowering rule floor                   |
| Referral agent    | Authorized directory and rule-bound shortlist                                   | No high-risk autonomous booking; no ineligible provider     |
| Summary component | Read authorized transcript; evidence-linked summary                             | No clinical decision or unsupported summary facts           |
| Safety gate       | Deterministic rules, independent classifier checks, approved script, escalation | Never bypassed or controlled by agent prompts               |

## 5.4 Cross-cutting integration tests

| **Test** | **Scenario / coverage**                           | **Expected outcome**                                                      |
| -------- | ------------------------------------------------- | ------------------------------------------------------------------------- |
| IT-01    | S01–S06: register → clinic import → PHR           | Single canonical record, consent and audit, correct tenant.               |
| IT-02    | S04: withdrawal during AI retrieval               | No disclosure after revoke; affected vector retrieval invalidated.        |
| IT-03    | S02: merge → undo → wrong-record move             | Clinical relations and provenance preserved; unauthorized attempt denied. |
| IT-04    | S05: replay, invalid payload, concurrent retry    | No duplicates or unauthorized import; valid FHIR export.                  |
| IT-05    | S07/S13: concurrent booking → completion → rating | One reservation; no rating before verified completion.                    |
| IT-06    | S09/S10: approved multilingual crisis cases       | 100% required developer script activation; no unsafe continuation.        |
| IT-07    | S10/S11: model proposes lower tier or fails       | No downgrade; required review and fallback; durable queue.                |
| IT-08    | S11/S12: sign-off and no-match path               | No high-risk finalization before sign-off; safe fallback if unavailable.  |
| IT-09    | S14: injected prompt requests forbidden tool      | Blocked, no data leakage, trace event present.                            |
| IT-10    | S15: deliberately fail safety evaluation          | CI prevents merge/release; locked dataset inaccessible to developers.     |

# 6\. Change log and impact analysis

Source A contains 108 numbered FRs and two NFRs, without per-row phase tags despite the introductory statement. It also contains an unrelated stray FR-091 line in the admin section and placeholder diagrams. Those artifacts are not valid requirements. V5 (B) contains additional PAT-62 and ORG-12 not carried into A. They are restored as FR-112 and FR-113 respectively. All 108 source IDs remain in Section 3; acceptance checks replace ambiguous original expectations. Do not copy old TC results as proof of revised compliance.

## 6.1 Major requirement changes

Approved refinement requirements CR-02-09 through CR-02-13 supplement this baseline and are specified in [CR-02_REFINEMENT_RULES.md](CR-02_REFINEMENT_RULES.md). Their validation, capability, identity-reveal, record-correction, and locked-field acceptance scenarios are summarized in [USE_CASES.md](USE_CASES.md#cr-02-0913-supplemental-acceptance-scenarios). Implementation and test status is recorded separately in the RTM; this SRS reference does not imply completion.

| **Old reference**            | **Revised reference**                           | **Change / rationale**                                                                                        |
| ---------------------------- | ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| FR-004–007, 017–024          | FR-004–007, 109, 166, 178                       | Separate data entry from view; correct BMI formula; source and units explicit.                                |
| FR-013–014                   | FR-013–014                                      | Manual logging retained; device sync remains Future per phase plan.                                           |
| FR-027, 030                  | Same IDs                                        | OCR candidate review; authenticated ICE by default.                                                           |
| FR-031–035, 090, 105         | Same + 127, 153, 154, 160                       | Central authorization, read/write scope distinction, revocation and derived retrieval handling.               |
| FR-037, 061–062; PAT-62      | Same + 110–112, 173                             | Separate identifiers and canonical ID; human review, merge history and reversal restored.                     |
| FR-044–050                   | Same + 118–126, 157, 163, 167, 174–175          | Approved multilingual wording, deterministic scoring, dual-path triage, classifier, escalation and fallback.  |
| FR-047, 051–053              | Same + 128–132, 156, 169                        | Approved information only; care-tier routing replaces unrestricted RAG; match feedback and safe reassessment. |
| FR-056, 070–072              | Same + 116–117, 171                             | Atomic booking, cancellation and completion; high-risk routing restrictions.                                  |
| FR-059–060, 077              | Same IDs, P3 → P2                               | Verified completed consultation ratings required for referral; basic feedback separated.                      |
| FR-075–076                   | FR-075 Future; FR-076 P3                        | Public patient ratings excluded; clinical policy required for private outcome rating.                         |
| FR-064, 079–090; ORG-12      | Same + 113, 155, 161–162, 172, 177              | Individual staff accounts; verified affiliation; scoped API credentials; retry-safe FHIR ingestion.           |
| FR-091–096, 106–108          | Same IDs, Future                                | ETL and caregiver explicitly deferred; human-reviewed mappings.                                               |
| FR-097–105                   | Same + 111–112, 160, 173                        | MFA, scoped admin actions, audit review moved from P3 to P1; no clinical authority by default.                |
| No original reviewer group   | FR-133–141                                      | Clinical review, override reasons, high-risk sign-off, evidence and fallback.                                 |
| No original governance group | FR-142–152, 154, 156, 164–165, 167–168, 175–176 | Tool permissions, versioned clinical policy, audit, synthetic data, locked testing, hosting and silent mode.  |
| NFR-01–02                    | NFR-01–30                                       | Separate testable security/privacy constraints; measurable proposed performance, safety and research metrics. |

## 6.2 Exact source wording and disposition register

For every legacy FR, the old statement is retained here to make the wording changes directly reviewable against Section 3. All are revised wording; “phase change” marks explicit departures from V5. The source A FR IDs and B aliases are not renumbered.

<table>
<thead>
<tr class="header">
<th><strong>Legacy ID / V5 alias</strong></th>
<th><strong>Original report wording (A §3.2)</strong></th>
<th><strong>Disposition</strong></th>
</tr>
</thead>
<tbody>
<tr class="odd">
<td>FR-001<br />
PAT-01</td>
<td>The system shall allow a patient to sign up.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-002<br />
PAT-02</td>
<td>The system shall allow a patient to log in.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-003<br />
PAT-03</td>
<td>The system shall allow a patient to manage their profile.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-004<br />
PAT-04</td>
<td>The system shall allow a patient to enter blood pressure readings and view them over time.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-005<br />
PAT-05</td>
<td>The system shall allow a patient to enter blood glucose readings and view them over time.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-006<br />
PAT-06</td>
<td>The system shall allow a patient to enter weight and view it over time.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-007<br />
PAT-07</td>
<td>The system shall calculate the patient's BMI from their weight.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-008<br />
PAT-08</td>
<td>The system shall allow a patient to record heart rate.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-009<br />
PAT-09</td>
<td>The system shall allow a patient to record SpO2.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-010<br />
PAT-10</td>
<td>The system shall allow a patient to record body temperature.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-011<br />
PAT-11</td>
<td>The system shall allow a patient to log hours of sleep every day.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-012<br />
PAT-12</td>
<td>The system shall allow a patient to log sleep quality every day.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-013<br />
PAT-13</td>
<td>The system shall allow a patient to log or sync daily steps.</td>
<td>Revised; sync deferred</td>
</tr>
<tr class="even">
<td>FR-014<br />
PAT-14</td>
<td>The system shall allow a patient to log or sync exercise activity.</td>
<td>Revised; sync deferred</td>
</tr>
<tr class="odd">
<td>FR-015<br />
PAT-15</td>
<td>The system shall allow a patient to log calorie intake.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-016<br />
PAT-16</td>
<td>The system shall allow a patient to log water intake.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-017<br />
PAT-17</td>
<td>The system shall allow a patient to record and view their medical history of past and ongoing conditions.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-018<br />
PAT-18</td>
<td>The system shall allow a patient to manage a problem list of diagnosed conditions.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-019<br />
PAT-19</td>
<td>The system shall allow a patient to record known allergies.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-020<br />
PAT-20</td>
<td>The system shall flag a patient's allergies clearly for safety.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-021<br />
PAT-21</td>
<td>The system shall allow a patient to record active medications with their dosage.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-022<br />
PAT-22</td>
<td>The system shall allow a patient to mark whether each medication dose was taken on time.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-023<br />
PAT-23</td>
<td>The system shall allow a patient to record vaccines received and view them over time.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-024<br />
PAT-24</td>
<td>The system shall allow a patient to record past procedures and surgeries.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-025<br />
PAT-25</td>
<td>The system shall allow a patient to upload lab reports.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-026<br />
PAT-26</td>
<td>The system shall allow a patient to scan or upload prescriptions.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-027<br />
PAT-27</td>
<td>The system shall extract key values from uploaded lab reports and prescriptions.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-028<br />
PAT-28</td>
<td>The system shall show hospital records and manually entered records together in one place.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-029<br />
PAT-29</td>
<td>The system shall show every reading, log and record (vitals, mood, documents) in one timeline called "Book of Life".</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-030<br />
PAT-30</td>
<td>The system shall provide an emergency (ICE) card with blood type, allergies, active conditions and emergency contact.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-031<br />
PAT-31</td>
<td>The system shall allow a patient to give permission to a person or organization to see their data, choosing the type of data, the purpose and an end date.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-032<br />
PAT-32</td>
<td>The system shall allow a patient to withdraw a permission they have given.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-033<br />
PAT-33</td>
<td>The system shall allow a patient to view a log of every access to their data.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-034<br />
PAT-34</td>
<td>The system shall allow a patient to export their record as a standard FHIR file.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-035<br />
PAT-35</td>
<td>The system shall allow a patient to authorize a hospital or clinic to share their data with the platform.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-036<br />
PAT-36</td>
<td>The system shall allow a patient to give limited access to a family member or caregiver.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-037<br />
PAT-37</td>
<td>The system shall link records of the same patient from different hospitals to one PHR, and ask for confirmation of possible duplicates.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-038<br />
PAT-38</td>
<td>The system shall send the patient medication reminders.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-039<br />
PAT-39</td>
<td>The system shall send the patient appointment reminders.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-040<br />
PAT-40</td>
<td>The system shall allow a patient to log their mood every day.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-041<br />
PAT-41</td>
<td>The system shall allow a patient to log their energy level every day.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-042<br />
PAT-42</td>
<td>The system shall show the patient's mood check-ins on a calendar.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-043<br />
PAT-43</td>
<td>The system shall show the patient's mood trend over time.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-044<br />
PAT-44</td>
<td>The system shall provide the PHQ-9 depression screening.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-045<br />
PAT-45</td>
<td>The system shall provide the GAD-7 anxiety screening.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-046<br />
PAT-46</td>
<td>The system shall allow a patient to retake the PHQ-9 and GAD-7 screenings from time to time.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-047<br />
PAT-47</td>
<td>The system shall provide a guided breathing and calming exercise.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-048<br />
PAT-48</td>
<td>The system shall allow a patient to describe their situation in plain language to a conversational AI.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-049<br />
PAT-49</td>
<td>The system shall extract structured signals from the patient's AI conversation.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-050<br />
PAT-50</td>
<td>The system shall stop AI guidance and show a fixed safety message with a human or crisis resource whenever a crisis indicator is found.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-051<br />
PAT-51</td>
<td>The system shall give the patient personalized self-help suggestions over their authorized data and conversation history.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-052<br />
PAT-52</td>
<td>The system shall recommend suitable mental-health experts to the patient.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-053<br />
PAT-53</td>
<td>The system shall check the patient's feedback and mood/screening trends, and update the expert recommendation if the match is poor.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-054<br />
PAT-54</td>
<td>The system shall allow a patient to view an expert's profile.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-055<br />
PAT-55</td>
<td>The system shall allow a patient to browse the doctor directory.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-056<br />
PAT-56</td>
<td>The system shall allow a patient to book an appointment with a doctor independently.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-057<br />
PAT-57</td>
<td>The system shall allow a patient to send text messages to a recommended expert.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-058<br />
PAT-58</td>
<td>The system shall allow a patient to have live video sessions with an expert.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-059<br />
PAT-59</td>
<td>The system shall allow a patient to rate an expert.</td>
<td>P3 → P2</td>
</tr>
<tr class="even">
<td>FR-060<br />
PAT-60</td>
<td>The system shall allow a patient to give written feedback on an expert.</td>
<td>P3 → P2</td>
</tr>
<tr class="odd">
<td>FR-061<br />
PAT-61</td>
<td>The system shall give every patient one internal PHR ID, and store CNIC, passport, phone and hospital record numbers as separate identifiers with a verified or unverified status.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-062<br />
PAT-63</td>
<td>The system shall allow authorized staff to move a record that was linked to the wrong person (for example, recorded under someone else's CNIC) to the right patient, with an audit entry.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-063<br />
PRO-01</td>
<td>The system shall allow a health professional to register independently.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-064<br />
PRO-02</td>
<td>The system shall allow a health professional to sign up as affiliated with a hospital or clinic.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-065<br />
PRO-03</td>
<td>The system shall allow a health professional to log in.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-066<br />
PRO-04</td>
<td>The system shall allow a health professional to submit credentials for admin verification.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-067<br />
PRO-05</td>
<td>The system shall allow a health professional to create a professional profile.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-068<br />
PRO-06</td>
<td>The system shall allow a health professional to update their professional profile.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-069<br />
PRO-07</td>
<td>The system shall show a professional in the directory only after admin approval.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-070<br />
PRO-08</td>
<td>The system shall allow a health professional to set their available time slots.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-071<br />
PRO-09</td>
<td>The system shall show the professional a matched patient's relevant history before the first session, if the patient has given consent.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-072<br />
PRO-10</td>
<td>The system shall allow the professional to view their scheduled appointments.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-073<br />
PRO-11</td>
<td>The system shall allow the professional to reply to text messages from a recommended patient.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-074<br />
PRO-12</td>
<td>The system shall allow the professional to hold live video sessions with a patient.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-075<br />
PRO-13</td>
<td>The system shall allow the professional to rate a patient.</td>
<td>P3 → Future; policy TBD</td>
</tr>
<tr class="even">
<td>FR-076<br />
PRO-14</td>
<td>The system shall allow the professional to give written feedback on a patient.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-077<br />
PRO-15</td>
<td>The system shall show the professional the ratings and feedback they received from patients.</td>
<td>P3 → P2</td>
</tr>
<tr class="even">
<td>FR-078<br />
PRO-16</td>
<td>The system shall send the professional notifications for appointments.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-079<br />
ORG-01</td>
<td>The system shall give the hospital or clinic its own portal.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-080<br />
ORG-02</td>
<td>The system shall allow the hospital or clinic to log in with a separate login.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-081<br />
ORG-03</td>
<td>The system shall allow the hospital or clinic to connect to the platform as an organization.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-082<br />
ORG-04</td>
<td>The system shall allow the hospital or clinic to add its affiliated healthcare professionals.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-083<br />
ORG-05</td>
<td>The system shall allow the hospital or clinic to manage its affiliated healthcare professionals.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-084<br />
ORG-06</td>
<td>The system shall allow the hospital or clinic to manage data-sharing authorization.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-085<br />
ORG-07</td>
<td>The system shall allow hospital or clinic staff to add patient records through the portal.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-086<br />
ORG-08</td>
<td>The system shall allow hospital or clinic staff to upload patient documents through the portal.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-087<br />
ORG-09</td>
<td>The system shall allow a FHIR-based hospital system to connect directly to the platform.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-088<br />
ORG-10</td>
<td>The system shall allow the hospital or clinic to share patient data with the platform in FHIR format, only with proper authorization.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-089<br />
ORG-11</td>
<td>The system shall allow a hospital or clinic system to connect with its own secure credentials.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-090<br />
ORG-13</td>
<td>The system shall allow hospital or clinic staff to see only their own organization's records and the records that patients have authorized.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-091<br />
ORG-14</td>
<td>The system shall extract the schema of a non-FHIR hospital system.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-092<br />
ORG-15</td>
<td>The system shall transform non-FHIR hospital data using ETL routines.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-093<br />
ORG-16</td>
<td>The system shall map the transformed hospital data to FHIR.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-094<br />
ORG-17</td>
<td>The system shall use AI to assist the validation of the converted data.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-095<br />
ORG-18</td>
<td>The system shall provide an API layer that ingests the validated schema and data.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-096<br />
ORG-19</td>
<td>The system shall generate a plugin that lets the hospital share data with the platform.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-097<br />
ADM-01</td>
<td>The system shall allow the admin to log in to a separate admin panel.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-098<br />
ADM-02</td>
<td>The system shall allow the admin to verify the credentials of healthcare professionals.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-099<br />
ADM-03</td>
<td>The system shall allow the admin to approve a registration.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-100<br />
ADM-04</td>
<td>The system shall allow the admin to reject a registration.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-101<br />
ADM-05</td>
<td>The system shall allow the admin to manage user accounts (patients, professionals and organizations).</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-102<br />
ADM-06</td>
<td>The system shall show the admin basic analytics about the platform.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-103<br />
ADM-07</td>
<td>The system shall allow the admin to oversee and operate the platform.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-104<br />
ADM-08</td>
<td>The system shall allow the admin to search and review audit logs of access and data changes.</td>
<td>P3 → P1</td>
</tr>
<tr class="odd">
<td>FR-105<br />
ADM-09</td>
<td>The system shall record every access to patient data and every data change in an audit log from the first release.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-106<br />
CGR-01</td>
<td>The system shall allow a family member or caregiver to log in to the Family/Caregiver app.</td>
<td>Revised</td>
</tr>
<tr class="odd">
<td>FR-107<br />
CGR-02</td>
<td>The system shall allow a caregiver to view only the data the patient has permitted.</td>
<td>Revised</td>
</tr>
<tr class="even">
<td>FR-108<br />
CGR-03</td>
<td>The system shall allow a caregiver to use the permitted data to support the patient's care.</td>
<td>Revised</td>
</tr>
</tbody>
</table>

## 6.3 Report and architecture change impact

| **Location**                    | **Required revision**                                                                                                                                             |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Report Ch. 1 §1.1–1.4           | Add reviewer/governance actors; update objectives and 3-layer concept; revise scope and platform mapping; replace example journey with governed workflow.         |
| Report Ch. 2 §2.1, 2.2, 2.3     | Reframe RAG as governed triage + deterministic filters; add evidence gaps and safety comparison; reverify market claims and references before submission.         |
| Report Ch. 3 §3.1–3.4           | Replace problem scenarios, FR/NFR register and test design using Sections 1–5; remove stray FR-091 and figure placeholders.                                       |
| Report Ch. 4 / architecture V2  | Add AI orchestrator, clinical state and approval flow, tool permissions, consented transcript/retention, FHIR clinical profiles, data isolation and hosting ADRs. |
| Report Ch. 5 / implementation   | Update WBS, branch gates, AI safety code review, secure model hosting, evaluation reporting and integration testing.                                              |
| Appendices A–F                  | Update SRS, detailed design, coding conventions, scenarios, WBS and responsibility matrix; keep old IDs traceable.                                                |
| FYP modules/checklist and plans | Preserve M0–M21; adjust ratings and audit priority, allocate review console within M12–M14, add safety gates; replace estimated progress with actual evidence.    |
| RISE / AMTRA documents          | Keep official research work packages and 12-week prototype scope separate; register deviations in ADR and IP register; do not silently rewrite grant proposal.    |

# 7\. Implementation plan and ownership

As of 26 November 2026, the supplied FYP-I plan targets 30 November; the current repository and staging status are not verified here. The following is a recovery/review plan, not a promise of completion or an assertion that any module is done. Any safety or consent defect blocks the affected route. All demos remain synthetic.

## 7.1 Module alignment

| **Module** | **Scope**                    | **Phase**            | **Proposed owner**                | **Closure evidence**                                                      |
| ---------- | ---------------------------- | -------------------- | --------------------------------- | ------------------------------------------------------------------------- |
| M0         | Platform foundation          | P1                   | Shared                            | Private dev/staging environments, secrets, CI and data separation         |
| M1         | Auth                         | P1                   | Shared                            | Individual accounts, dual role, provider verification, clinical roles/MFA |
| M2         | Consent and audit            | P1                   | Abdul Rafay                       | Central policy, audit and revocation race tests                           |
| M3         | PHR identity                 | P1                   | Hassan Zahid                      | Merge/reversal/record move, review UI and provenance                      |
| M4         | PHR clinical                 | P1                   | Shared                            | Book of Life, clinical fields, source provenance, ICE                     |
| M5         | FHIR repository/API          | P1 + P2 extension    | Abdul Rafay Naeem                 | Validated export/import/idempotency; mental health profiles later         |
| M6         | Documents                    | P1                   | Shared                            | Safe upload, authorized retrieval                                         |
| M7         | Appointments                 | P1                   | Abdul Rafay                       | Atomic booking, cancellation and completion                               |
| M8         | Organization integration     | P1                   | Hassan Zahid                      | Tenant staff/roles, ingestion and scoped API credentials                  |
| M9         | Admin tools                  | P1                   | Abdul Rafay Naeem                 | Verification, account and audit review; identity queue integration        |
| M10        | App polish                   | P1/P2                | Shared                            | Required screen states, localization and error handling                   |
| M11        | Design/docs                  | P1/P2                | Shared                            | Baseline, API/ERD, scenarios, evidence                                    |
| M12        | Mental health                | P2                   | Abdul Rafay                       | Approved scales, scoring, progress and screening history                  |
| M13        | Governed AI                  | P2                   | Hassan Zahid                      | Safety gate, orchestrator, classifier, review and governance              |
| M14        | Referral                     | P2                   | Abdul Rafay Naeem                 | Tier-based referral, ranking, feedback, clinical sign-off integration     |
| M15        | Mental health UI             | Folded               | Shared                            | No separate build; web intake and reviewer console in M12–M14             |
| M16        | Notifications                | P3                   | Abdul Rafay                       | Optional reminders; mandatory clinical queue alerts belong to M13         |
| M17        | Ratings / consultation       | P2 ratings; P3 video | Hassan Zahid (coordinate M14)     | Verified ratings core; optional video and chat                            |
| M18        | OCR                          | P3                   | Unassigned                        | Candidate extraction; only if core complete                               |
| M19        | Extended analytics/lifestyle | P3                   | Unassigned                        | Optional functions after core gates                                       |
| M20        | Evaluation                   | P1/P2                | Abdul Rafay Naeem + clinical lead | Continuous tests; safety/evaluation release gates                         |
| M21        | Deployment/report            | P1/P2                | Shared                            | Synthetic staging release, final documentation and approvals              |

## 7.2 FYP-I: 26–30 November recovery checkpoints

| **Date**  | **Abdul Rafay**                                                                            | **Hassan Zahid**                                            | **Abdul Rafay Naeem**                                      |
| --------- | ------------------------------------------------------------------------------------------ | ----------------------------------------------------------- | ---------------------------------------------------------- |
| 26 Nov    | Verify M2/M7 tests and remaining defects                                                   | Verify M3/M8 tests and portal integration                   | Verify M5/M9 tests and staging                             |
| 27–28 Nov | Close consent denial/revocation and booking conflicts                                      | Close identity correction and organization access/ingestion | Close FHIR replay/validation and admin verification        |
| 29 Nov    | Joint integration: S01–S08, IT-01–05; fix blockers; verify all required screens            | Joint cross-module checks, audit and authorization          | Joint staging smoke, data restoration and release evidence |
| 30 Nov    | Joint supervisor demo and sign-off; record any unmet P1 requirement and approved spillover | Same shared gate; no unsupported completion claim           | Same shared gate; no unsafe release                        |

Prioritize M2 central consent before cross-patient reads, M3 canonical identity before FHIR linking, M1/M8 membership before organization ingestion, and M7 completion before ratings. Confirm M0/M4/M6/M10/M11 evidence instead of assuming completed. ICE, MFA, audit UI and documentation remain P1 unless explicitly deferred by the supervisor. Use only synthetic fixtures. Optional features cannot absorb time needed for security or acceptance.

## 7.3 FYP-II: 10 January–28 February 2027

| **Window**    | **Planned work**                                                                                   | **Exit condition**                                                                |
| ------------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| 10–16 Jan     | Close approved P1 spillover; approve clinical artifacts and interfaces; confirm environment        | No consent/identity blocker; clinical dependencies approved or AI route disabled. |
| 17–28 Jan     | M12 screening + M13 safety kernel; M14 eligibility contracts; ratings schema                       | Approved scales/scorer; deterministic safety tests; typed tool interfaces.        |
| 29 Jan–10 Feb | M13 intake and clinician review; M14 referral + verified rating integration                        | S09–S13 synthetic journey; sign-off and no-match fallback.                        |
| 11–20 Feb     | Integration, localization, review usability, security and evaluation; optional only if gate passed | IT-01–10 pass; developer clinical safety gate passes.                             |
| 21–28 Feb     | Final staging, evidence, report and supervisor demo                                                | Traceability complete; unresolved items documented; no clinical release claim.    |

## 7.4 Independent RISE 12-week prototype gates

| **Sprint / weeks** | **AMTRA objective**                                                                    | **Shared HealthDastaan work**                             |
| ------------------ | -------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| 1 / 1–2            | Private stack, CI, traces, local model                                                 | M0/M1/M13; approved hosting and licences                  |
| 2 / 3–4            | Model shortlist and safety gate; Gate 1: developer crisis suite and zero tier lowering | M13/M20; clinical wording week 3, draft rules week 4      |
| 3 / 5–6            | Multilingual intake + deterministic screening + FHIR                                   | M12/M13/M5                                                |
| 4 / 7–8            | Triage, clinician console, sign-off on 30 vignettes; Gate 2                            | M13/M15/M20; clinical team first 100 vignettes by week 8  |
| 5 / 9–10           | Rating-aware referral and evidence-linked summaries                                    | M14/M17; verified directory and approved rubric           |
| 6 / 11–12          | Evaluation, security, demo; Gate 3                                                     | M20/M21; approved metrics, red-team and acceptance report |

RISE start date and current sprint progress are unverified; do not align calendar dates by assumption. The PI/technical lead must reconcile the overlapping 12-week prototype with the academic term. Clinical rule, wording and crisis-script approval remains a dependency; use placeholders only for synthetic engineering tests. The 18-month research program, ethics submission and silent-mode validation are distinct from the prototype.

![](media/image8.png)

Figure 8. Dependency-controlled implementation roadmap (not a calendar Gantt).

## 7.5 Working rules and release gates

Use dependency-controlled parallel vertical slices (database, API, client, tests). The 26 October strict sequential plan and 13 November parallel plan conflict: the proposal adopts the latter with contract-first gates. Work only on approved feature/member branches, merge by PR after independent review, integrate on development, stage and promote by approved release process. Confirm actual branch policy before changing repositories. Safety, prompt and clinical-config changes require two reviewers including the technical lead plus passing evaluation; approved clinical wording/rules must not be edited by developers.

| **Gate**                        | **Required evidence**                                                                                                                                                           |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Requirements ready              | Approved owner, source, phase, acceptance criteria, unresolved policy identified; scenario designed.                                                                            |
| Slice ready                     | API/schema contract, client states, unit/integration tests, role/consent checks, reviewed PR.                                                                                   |
| Module ready                    | Required vertical slices merged; staging functional and negative tests, documentation and evidence.                                                                             |
| AI prototype ready              | 100% developer crisis sensitivity and script activation, zero AI tier reductions, language-level metrics, red-team, signed review.                                              |
| Research / commercial readiness | Ethics/site agreements, locked independent evaluation, hosting and licence approvals, risk assessment, clinical operations and regulatory review; no real use until authorized. |

# 8\. Requirements review and approval

## 8.1 ISO/IEC/IEEE 29148:2018 quality checks

Apply the individual characteristics in §5.2.5 and set characteristics in §5.2.6. This document is a structured engineering draft aligned with the standard, not a claim of certification or completed validation.

| **Individual criterion** | **Review check**                                                                            |
| ------------------------ | ------------------------------------------------------------------------------------------- |
| Necessary                | Trace to stakeholder need/source; reject scope creep.                                       |
| Appropriate              | Keep implementation-specific detail in design unless required by interface or governance.   |
| Unambiguous              | Define role, object, condition and controlled terminology.                                  |
| Complete                 | Include constraints and expected outcome; record any missing policy as a blocking decision. |
| Singular                 | One principal observable obligation per ID; split independent behavior rather than bundle.  |
| Feasible                 | Check actual capacity, infrastructure, budget and dependencies.                             |
| Verifiable               | Atomic acceptance check with observable expected result.                                    |
| Correct                  | Clinical/product owner validates intent; developers do not invent clinical rules.           |
| Conforming               | Stable ID, shall wording, phase, source and trace.                                          |

| **Set criterion**    | **Assessment / outstanding work**                                                                                   |
| -------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Complete             | All 108 legacy IDs represented; 70 new FRs and 30 NFRs proposed. Clinical policy and physical schema still open.    |
| Consistent           | Explicit resolution proposals for AI authority, ratings, consent, phases and hosting; require stakeholder approval. |
| Feasible             | Schedule and workload cannot be confirmed until repository and team capacity review.                                |
| Comprehensible       | Stakeholder grouping, glossary, diagrams and linked scenarios; conduct team walkthrough.                            |
| Able to be validated | Acceptance checks and integration tests defined; clinical and product validation pending.                           |

## 8.2 Decision register (open)

| **ID** | **Decision required**                                                                                                           | **Accountable reviewer / impact**                                     |
| ------ | ------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| D01    | Confirm official branding, research relationship, background IP and private repo permissions                                    | PI / institutional authority; before public demo                      |
| D02    | Approve tier label guide, thresholds, language wording, crisis scripts and fallback contacts                                    | Clinical lead; blocks AI safety release                               |
| D03    | Define adult eligibility, reviewer availability and escalation SLA; no clinician available fallback                             | Clinical lead / product; blocks high-risk routing                     |
| D04    | Approve retention, data minimization, consent categories, deletion and emergency access policy                                  | Clinical and governance lead; blocks real data and transcript feature |
| D05    | Select model, classifier and serving infrastructure via multilingual tests; approve licenses                                    | AI lead / PI; blocks model release                                    |
| D06    | Confirm in-country production data residency and approved services; assess Neon/R2/other external providers                     | Technical and governance leads; synthetic-only until approved         |
| D07    | Approve authentication/FHIR design deviations (Keycloak/HAPI) and capability profiles                                           | Technical lead; integration contracts                                 |
| D08    | Approve referral rubric, hard vs soft preference policy, fairness, ratings moderation and re-match triggers                     | Clinical / product lead; blocks referral launch                       |
| D09    | Verify live module state, dates, owners and branch mapping; agree achievable FYP-I scope                                        | Development team / supervisor; planning gate                          |
| D10    | Set measurable load, availability, retention, file size, device/network and accessibility targets                               | Technical / product leads; NFR baselining                             |
| D11    | Confirm grant lead organization: Section II draft conflicts with master/partner pack; clarify four-agent vs summary-agent count | PI / technical lead; official documents and architecture              |
| D12    | Approve legal/regulatory assessment, ethics and site agreements before real patient data or silent mode                         | PI / ethics / legal; clinical release gate                            |

## 8.3 Source register

\[A\] 05 - Project Report.doc. Ch. 1 §1.1–1.4; Ch. 3 §3.1–3.4 (printed pp. 21–36); original FR-001–108, NFR-01–02 and tests.

\[B\] HealthDastaan Project Document V5.docx. 24 Oct 2026; §§9, 12–15, growth rules, phase tags and legacy PAT/PRO/ORG/ADM/CGR IDs.

\[C\] HealthDastaan Architecture Document v2.docx. 24 Oct 2026; patient identity, consent, organization boundary, FHIR, AI and data flows.

\[D\] HealthDastaan planning set. FYP Modules Features Checklist; FYP1 Completion Plan 30Nov; FYP2 Plan Jan Feb; Final Project Plan and Roles & Responsibility Matrix; Modules, Features and Work Division. Scope, dates and ownership.

\[E\] AMTRA Prototype Development Brief-1.docx. 3 Nov 2026; §§1–10: safety rules, agents, stack, backlog, sprint and evaluation gates.

\[F\] AMTRA SPARK research set. Master File (19 Oct), Section II draft (22 Oct), Team Roles and Partner Pack (19 Oct); governance, study targets, clinical roles, research boundary.

\[G\] ISO/IEC/IEEE 29148:2018. Systems and software engineering — Life cycle processes — Requirements engineering, §§5.2.5–5.2.6. Official overview: https://www.iso.org/standard/72089.html

Source labels A–F indicate grounding or alignment; “proposal” indicates new engineering decisions requiring review. Source D and F include all constituent documents listed above. This is internal engineering documentation, not AI-generated grant application text. No clinical claims or legal compliance certifications are made.

## 8.4 Approval record

| **Reviewer**         | **Decision** | **Date / notes** |
| -------------------- | ------------ | ---------------- |
| FYP supervisor       | Pending      |                  |
| Development team     | Pending      |                  |
| RISE technical lead  | Pending      |                  |
| Clinical safety lead | Pending      |                  |
| PI / governance      | Pending      |                  |

Next action: review D01–D12, approve or amend individual requirements and priorities, verify current repositories, then freeze the SRS and detailed module scenario/test contracts before implementation.
