mySeha — Full Database Architecture (35 tables, HL7 FHIR R4-aligned)
A. Core Identity & Relationships

patients — the anchor table (FHIR Patient)
id, app_patient_id, national_id, fhir_id, first_name, last_name, date_of_birth, gender, phone, email, address, registration_type, created_at, updated_at

patient_identity_links — Master Patient Index (no FHIR resource)
id, app_patient_id (FK→patients), hospital_patient_fhir_id, source_organization_id (FK→organizations), linked_at, match_method

related_persons — emergency contacts, family (FHIR RelatedPerson)
id, patient_id (FK), fhir_id, name, relationship_code, phone, email, is_emergency_contact, priority_order, created_at

family_member_history — relatives' medical history (FHIR FamilyMemberHistory)
id, patient_id (FK), fhir_id, relative_name, relationship_code, condition_code, condition_display, onset_age, deceased, note, created_at

person_accounts — future caregiver/family access (FHIR Person)
id, person_fhir_id, user_id (FK→users), linked_patient_id (FK→patients), role, permission_level, created_at

B. Vitals & Clinical Observations

observations — all vitals/readings in one table (FHIR Observation)
id, patient_id (FK), fhir_id, category, code, display_name, value_quantity, value_unit, value_string, value_coded, status, source, effective_datetime, encounter_id (FK, nullable), device_id (FK, nullable), created_at

diagnostic_reports — lab/test reports (FHIR DiagnosticReport)
id, patient_id (FK), fhir_id, code, display_name, status, issued_at, performer_org_id (FK), conclusion, document_reference_id (FK, nullable), created_at

C. Conditions & Diagnoses

conditions — diagnoses (FHIR Condition)
id, patient_id (FK), fhir_id, code, display_name, clinical_status, verification_status, onset_date, recorded_date, note, created_at

allergies — (FHIR AllergyIntolerance)
id, patient_id (FK), fhir_id, substance_code, substance_display, category, criticality, reaction_manifestation, clinical_status, recorded_date, created_at

D. Medications & Adherence

medication_requests — prescriptions (FHIR MedicationRequest)
id, patient_id (FK), fhir_id, medication_code, medication_display, dosage_text, frequency, route, status, prescriber_id (FK→practitioners), authored_on, created_at

medication_statements — doses actually taken (FHIR MedicationAdministration)
id, patient_id (FK), medication_request_id (FK), fhir_id, taken_at, status, dose_given, note, created_at

E. Immunization

immunizations — (FHIR Immunization)
id, patient_id (FK), fhir_id, vaccine_code, vaccine_display, occurrence_date, dose_number, lot_number, performer_org_id (FK), status, created_at

F. Procedures & Devices

procedures — (FHIR Procedure)
id, patient_id (FK), fhir_id, code, display_name, status, performed_date, performer_id (FK→practitioners), encounter_id (FK, nullable), note, created_at

devices — paired hardware (FHIR Device)
id, patient_id (FK), fhir_id, device_type, manufacturer, model, bluetooth_mac_address, paired_at, status, created_at

device_use_statements — sync events (FHIR DeviceUseStatement)
id, patient_id (FK), device_id (FK), fhir_id, status, sync_timestamp, note, created_at

G. Documents & Media

document_references — scanned docs metadata (FHIR DocumentReference)
id, patient_id (FK), fhir_id, doc_type, title, content_url, mime_type, status, ocr_status, ocr_extracted_data (JSONB), indexed_at, created_at

H. Consent, Privacy & Audit

consents — data-sharing/mental-health gate (FHIR Consent)
id, patient_id (FK), fhir_id, scope, grantee_org_id (FK, nullable), grantee_person_id (FK→related_persons, nullable), data_categories (TEXT[]), status, start_date, end_date, created_at

audit_log — append-only access log (FHIR AuditEvent)
id, patient_id (FK), fhir_id, actor_type, actor_id, action, resource_type, resource_id, justification, ip_address, occurred_at

flags — ICE card + Crisis/Safety Plan (FHIR Flag)
id, patient_id (FK), fhir_id, category, status, detail (JSONB), created_at, updated_at

I. Financial (Display Only)

coverage — insurance card (FHIR Coverage)
id, patient_id (FK), fhir_id, payor_org_id (FK), plan_name, member_id, status, period_start, period_end, created_at

J. Encounters & Scheduling

appointments — (FHIR Appointment)
id, patient_id (FK), fhir_id, practitioner_id (FK), organization_id (FK), slot_start, slot_end, status, booked_at, created_at, updated_at

encounters — hospital visits (FHIR Encounter)
id, patient_id (FK), fhir_id, organization_id (FK), practitioner_id (FK), encounter_type, started_at, ended_at, status, created_at

K. Practitioners & Organizations

practitioners — (FHIR Practitioner) id, fhir_id, first_name, last_name, specialty, license_number, phone, email, created_at
organizations — (FHIR Organization) id, fhir_id, name, type, address, phone, created_at
practitioner_roles — (FHIR PractitionerRole) id, practitioner_id (FK), organization_id (FK), role_code, department, active, created_at
care_teams — (FHIR CareTeam) id, patient_id (FK), fhir_id, category, status, created_at

L. Care Planning

care_plans — (FHIR CarePlan)
id, patient_id (FK), fhir_id, category, title, author_type, author_id, status, start_date, end_date, description, created_at

goals — (FHIR Goal)
id, patient_id (FK), care_plan_id (FK, nullable), fhir_id, description, target_value, target_unit, source, status, due_date, created_at

M. App-Only Features (no FHIR resource — pure app logic)

users — login/auth
id, patient_id (FK, nullable), phone (UNIQUE), email, password_hash, phone_verified, phone_verified_at, email_verified, email_verified_at, biometric_enabled, two_factor_enabled, last_login_at, created_at, updated_at

refresh_tokens — JWT revocation
id, user_id (FK), token_hash, device_info, expires_at, revoked, created_at

notifications — id, patient_id (FK), type, title, body, related_resource_type, related_resource_id, is_read, sent_at, created_at
reminders — (FHIR Task) id, patient_id (FK), fhir_id, type, related_resource_id, scheduled_time, repeat_rule, status, created_at
alerts — (FHIR DetectedIssue) id, patient_id (FK), fhir_id, category, severity, triggered_by_observation_id (FK→observations), message, status, created_at

N. Mental Health (screening now, messaging future)

questionnaires — (FHIR Questionnaire) id, fhir_id, code, title, version, item_definitions (JSONB), created_at
questionnaire_responses — (FHIR QuestionnaireResponse) id, patient_id (FK), questionnaire_id (FK), fhir_id, answers (JSONB), total_score, status, authored_at, next_due_at, created_at
messages — future phase (FHIR Communication) id, patient_id (FK), fhir_id, sender_type, sender_id, recipient_type, recipient_id, subject, body, status, sent_at, created_at

The shape of the whole system: patients is the hub nearly every table points to. users sits outside it and links in via patient_id once CNIC/FHIR matching resolves. Categories B through L are all real clinical data mirrored from your HAPI FHIR server. M and N are app-only — no FHIR counterpart, built on plain relational-database practice.

Build status right now: only users + patients + refresh_tokens have working migration DDL and an Antigravity prompt ready to generate real backend code. The other 31 tables above are fully specified (ready to turn into migrations the same way) but have zero backend code yet.