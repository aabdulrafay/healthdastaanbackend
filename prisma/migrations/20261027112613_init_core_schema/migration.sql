-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('patient', 'practitioner', 'org_staff', 'admin');

-- CreateEnum
CREATE TYPE "UserStatus" AS ENUM ('pending_verification', 'active', 'suspended', 'locked');

-- CreateEnum
CREATE TYPE "OrganizationStatus" AS ENUM ('pending', 'verified', 'suspended');

-- CreateEnum
CREATE TYPE "MemberStatus" AS ENUM ('invited', 'active', 'suspended');

-- CreateEnum
CREATE TYPE "OrgStaffRole" AS ENUM ('owner', 'admin', 'staff');

-- CreateEnum
CREATE TYPE "Gender" AS ENUM ('male', 'female', 'other', 'unknown');

-- CreateEnum
CREATE TYPE "IdentifierType" AS ENUM ('cnic_hash', 'passport', 'phone', 'hospital_mrn', 'fhir_id', 'other');

-- CreateEnum
CREATE TYPE "VerifiedStatus" AS ENUM ('verified', 'unverified');

-- CreateEnum
CREATE TYPE "MergeAction" AS ENUM ('merge', 'undo', 'move');

-- CreateEnum
CREATE TYPE "IdentityReviewStatus" AS ENUM ('open', 'confirmed_same', 'confirmed_different', 'dismissed');

-- CreateEnum
CREATE TYPE "PractitionerCategory" AS ENUM ('psychiatrist', 'clinical_psychologist', 'counselling_psychologist', 'psychotherapist', 'counselor', 'psychiatric_nurse', 'psychiatric_social_worker', 'school_counselor', 'child_adolescent_specialist', 'couples_family_therapist', 'addiction_counselor', 'occupational_therapist', 'general_physician', 'peer_support_worker');

-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('pending', 'approved', 'rejected');

-- CreateEnum
CREATE TYPE "ApiClientStatus" AS ENUM ('active', 'revoked');

-- CreateEnum
CREATE TYPE "VerificationChannel" AS ENUM ('email', 'phone');

-- CreateEnum
CREATE TYPE "VerificationPurpose" AS ENUM ('verify_account', 'reset_password');

-- CreateEnum
CREATE TYPE "ServiceMode" AS ENUM ('online', 'in_person', 'both');

-- CreateEnum
CREATE TYPE "EncounterStatus" AS ENUM ('planned', 'in_progress', 'finished', 'cancelled', 'entered_in_error');

-- CreateEnum
CREATE TYPE "EncounterClass" AS ENUM ('ambulatory', 'virtual', 'emergency', 'inpatient');

-- CreateEnum
CREATE TYPE "ObservationStatus" AS ENUM ('registered', 'preliminary', 'final', 'amended', 'cancelled', 'entered_in_error');

-- CreateEnum
CREATE TYPE "ConditionClinicalStatus" AS ENUM ('active', 'recurrence', 'relapse', 'inactive', 'remission', 'resolved');

-- CreateEnum
CREATE TYPE "ConditionVerificationStatus" AS ENUM ('unconfirmed', 'provisional', 'differential', 'confirmed', 'refuted', 'entered_in_error');

-- CreateEnum
CREATE TYPE "MedicationRequestStatus" AS ENUM ('active', 'on_hold', 'cancelled', 'completed', 'entered_in_error', 'stopped', 'draft', 'unknown');

-- CreateEnum
CREATE TYPE "MedicationStatementStatus" AS ENUM ('active', 'completed', 'entered_in_error', 'intended', 'stopped', 'on_hold', 'not_taken', 'unknown');

-- CreateEnum
CREATE TYPE "InformationSource" AS ENUM ('patient', 'practitioner', 'other');

-- CreateEnum
CREATE TYPE "AllergyClinicalStatus" AS ENUM ('active', 'inactive', 'resolved');

-- CreateEnum
CREATE TYPE "AllergySeverity" AS ENUM ('mild', 'moderate', 'severe');

-- CreateEnum
CREATE TYPE "DocumentType" AS ENUM ('lab_report', 'prescription', 'imaging', 'discharge_summary', 'other');

-- CreateEnum
CREATE TYPE "DocumentStatus" AS ENUM ('current', 'superseded', 'entered_in_error');

-- CreateEnum
CREATE TYPE "ConsentGranteeType" AS ENUM ('organization', 'practitioner');

-- CreateEnum
CREATE TYPE "ConsentDataType" AS ENUM ('all', 'demographics', 'vitals', 'labs', 'conditions', 'medications', 'allergies', 'documents', 'encounters', 'mental_health', 'ai_signals');

-- CreateEnum
CREATE TYPE "ConsentPurpose" AS ENUM ('treatment', 'care_coordination', 'ai_recommendation', 'emergency_access');

-- CreateEnum
CREATE TYPE "ConsentStatus" AS ENUM ('active', 'withdrawn', 'expired');

-- CreateEnum
CREATE TYPE "AuditOutcome" AS ENUM ('granted', 'denied', 'success', 'failure');

-- CreateEnum
CREATE TYPE "ActorType" AS ENUM ('user', 'api_client');

-- CreateEnum
CREATE TYPE "AppointmentStatus" AS ENUM ('proposed', 'pending', 'booked', 'arrived', 'fulfilled', 'cancelled', 'noshow', 'entered_in_error');

-- CreateEnum
CREATE TYPE "AppointmentType" AS ENUM ('online', 'in_person');

-- CreateEnum
CREATE TYPE "RecommendationType" AS ENUM ('expert', 'self_help', 'exercise');

-- CreateEnum
CREATE TYPE "RecommendationStatus" AS ENUM ('proposed', 'shown', 'accepted', 'dismissed', 'superseded');

-- CreateEnum
CREATE TYPE "CarePlanStatus" AS ENUM ('draft', 'active', 'on_hold', 'completed', 'revoked');

-- CreateEnum
CREATE TYPE "GoalStatus" AS ENUM ('proposed', 'active', 'completed', 'cancelled');

-- CreateEnum
CREATE TYPE "ImmunizationStatus" AS ENUM ('completed', 'entered_in_error', 'not_done');

-- CreateEnum
CREATE TYPE "ProcedureStatus" AS ENUM ('in_progress', 'completed', 'not_done', 'entered_in_error');

-- CreateEnum
CREATE TYPE "ExtractionStatus" AS ENUM ('pending', 'confirmed', 'discarded');

-- CreateEnum
CREATE TYPE "ReminderType" AS ENUM ('medication', 'appointment', 'custom');

-- CreateEnum
CREATE TYPE "ReminderStatus" AS ENUM ('active', 'paused', 'done');

-- CreateEnum
CREATE TYPE "DevicePlatform" AS ENUM ('android', 'ios', 'web');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "role" "UserRole" NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "password_hash" TEXT NOT NULL,
    "status" "UserStatus" NOT NULL DEFAULT 'pending_verification',
    "locale" TEXT NOT NULL DEFAULT 'en',
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Karachi',
    "email_verified_at" TIMESTAMPTZ(6),
    "phone_verified_at" TIMESTAMPTZ(6),
    "failed_login_count" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(6),
    "mfa_enabled" BOOLEAN NOT NULL DEFAULT false,
    "mfa_secret_encrypted" TEXT,
    "last_login_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "family_id" UUID NOT NULL,
    "user_agent" TEXT,
    "ip_address" TEXT,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "replaced_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "verification_codes" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "channel" "VerificationChannel" NOT NULL,
    "purpose" "VerificationPurpose" NOT NULL,
    "code_hash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "verification_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patients" (
    "id" UUID NOT NULL,
    "user_id" UUID,
    "given_name" TEXT NOT NULL,
    "family_name" TEXT NOT NULL,
    "dob" DATE,
    "gender" "Gender" NOT NULL DEFAULT 'unknown',
    "blood_type" TEXT,
    "created_by_organization_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "patients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_identifiers" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "organization_id" UUID,
    "id_type" "IdentifierType" NOT NULL,
    "system" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "verified_status" "VerifiedStatus" NOT NULL DEFAULT 'unverified',
    "verified_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "patient_identifiers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_merge_history" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "other_patient_id" UUID,
    "action" "MergeAction" NOT NULL,
    "record_ref" TEXT,
    "done_by_user_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "snapshot" JSONB,
    "done_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "patient_merge_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "identity_review_tasks" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "candidate_patient_id" UUID NOT NULL,
    "organization_id" UUID,
    "match_score" DECIMAL(5,2),
    "match_reason" TEXT NOT NULL,
    "status" "IdentityReviewStatus" NOT NULL DEFAULT 'open',
    "resolved_by_user_id" UUID,
    "resolved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "identity_review_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organizations" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type_code" TEXT NOT NULL,
    "parent_organization_id" UUID,
    "status" "OrganizationStatus" NOT NULL DEFAULT 'pending',
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "is_individual" BOOLEAN NOT NULL DEFAULT false,
    "registration_number" TEXT,
    "contact_email" TEXT,
    "contact_phone" TEXT,
    "city" TEXT,
    "country" TEXT NOT NULL DEFAULT 'PK',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization_members" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "staff_role" "OrgStaffRole" NOT NULL,
    "status" "MemberStatus" NOT NULL DEFAULT 'invited',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "organization_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "api_clients" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "secret_hash" TEXT NOT NULL,
    "scopes" TEXT[],
    "status" "ApiClientStatus" NOT NULL DEFAULT 'active',
    "last_used_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "api_clients_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "practitioners" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "given_name" TEXT NOT NULL,
    "family_name" TEXT NOT NULL,
    "gender" "Gender" NOT NULL DEFAULT 'unknown',
    "registration_number" TEXT NOT NULL,
    "registration_authority" TEXT,
    "category" "PractitionerCategory" NOT NULL,
    "qualification" TEXT,
    "bio" TEXT,
    "verification_status" "ApprovalStatus" NOT NULL DEFAULT 'pending',
    "verified_by_user_id" UUID,
    "verified_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "practitioners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "practitioner_credentials" (
    "id" UUID NOT NULL,
    "practitioner_id" UUID NOT NULL,
    "doc_type" TEXT NOT NULL,
    "file_key" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "status" "ApprovalStatus" NOT NULL DEFAULT 'pending',
    "reviewed_by_user_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "reject_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "practitioner_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "practitioner_roles" (
    "id" UUID NOT NULL,
    "practitioner_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "specialty_code" TEXT NOT NULL,
    "languages" TEXT[],
    "service_mode" "ServiceMode" NOT NULL DEFAULT 'both',
    "fee_amount" DECIMAL(10,2),
    "fee_currency" TEXT NOT NULL DEFAULT 'PKR',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "practitioner_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "encounters" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "fhir_id" TEXT,
    "source_system" TEXT,
    "appointment_id" UUID,
    "practitioner_role_id" UUID,
    "status" "EncounterStatus" NOT NULL,
    "encounter_class" "EncounterClass" NOT NULL DEFAULT 'ambulatory',
    "reason" TEXT,
    "period_start" TIMESTAMPTZ(6) NOT NULL,
    "period_end" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "encounters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "observations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "fhir_id" TEXT,
    "source_system" TEXT,
    "encounter_id" UUID,
    "status" "ObservationStatus" NOT NULL DEFAULT 'final',
    "category" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "code_display" TEXT,
    "value_numeric" DECIMAL(14,4),
    "value_string" TEXT,
    "unit" TEXT,
    "components" JSONB,
    "reference_low" DECIMAL(14,4),
    "reference_high" DECIMAL(14,4),
    "effective_time" TIMESTAMPTZ(6) NOT NULL,
    "recorded_by_user_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "observations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "conditions" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "fhir_id" TEXT,
    "source_system" TEXT,
    "encounter_id" UUID,
    "code" TEXT NOT NULL,
    "code_display" TEXT,
    "clinical_status" "ConditionClinicalStatus" NOT NULL,
    "verification_status" "ConditionVerificationStatus" NOT NULL DEFAULT 'confirmed',
    "onset_date" DATE,
    "abatement_date" DATE,
    "recorded_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "conditions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "medication_requests" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "fhir_id" TEXT,
    "source_system" TEXT,
    "encounter_id" UUID,
    "requester_role_id" UUID,
    "requester_name" TEXT,
    "code" TEXT NOT NULL,
    "code_display" TEXT NOT NULL,
    "dosage_text" TEXT,
    "status" "MedicationRequestStatus" NOT NULL,
    "authored_on" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "medication_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "medication_statements" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "fhir_id" TEXT,
    "source_system" TEXT,
    "code" TEXT NOT NULL,
    "code_display" TEXT NOT NULL,
    "dosage_text" TEXT,
    "status" "MedicationStatementStatus" NOT NULL,
    "information_source" "InformationSource" NOT NULL DEFAULT 'patient',
    "effective_start" TIMESTAMPTZ(6),
    "effective_end" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "medication_statements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "allergy_intolerances" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "fhir_id" TEXT,
    "source_system" TEXT,
    "substance_code" TEXT NOT NULL,
    "substance_display" TEXT NOT NULL,
    "reaction" TEXT,
    "severity" "AllergySeverity",
    "clinical_status" "AllergyClinicalStatus" NOT NULL DEFAULT 'active',
    "recorded_date" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "allergy_intolerances_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "document_references" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "fhir_id" TEXT,
    "source_system" TEXT,
    "encounter_id" UUID,
    "doc_type" "DocumentType" NOT NULL,
    "status" "DocumentStatus" NOT NULL DEFAULT 'current',
    "file_key" TEXT NOT NULL,
    "file_name" TEXT NOT NULL,
    "content_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "checksum_sha256" TEXT,
    "description" TEXT,
    "uploaded_by_user_id" UUID NOT NULL,
    "uploaded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "document_references_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "consents" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "grantee_type" "ConsentGranteeType" NOT NULL,
    "grantee_id" UUID NOT NULL,
    "data_type" "ConsentDataType" NOT NULL,
    "purpose" "ConsentPurpose" NOT NULL,
    "status" "ConsentStatus" NOT NULL DEFAULT 'active',
    "period_start" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "period_end" TIMESTAMPTZ(6) NOT NULL,
    "granted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawn_at" TIMESTAMPTZ(6),
    "withdrawn_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "consents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_log" (
    "id" UUID NOT NULL,
    "actor_type" "ActorType",
    "actor_user_id" UUID,
    "actor_api_client_id" UUID,
    "patient_id" UUID,
    "organization_id" UUID,
    "action_code" TEXT NOT NULL,
    "resource_type" TEXT,
    "resource_id" TEXT,
    "outcome" "AuditOutcome" NOT NULL,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "request_id" TEXT,
    "metadata" JSONB,
    "recorded_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fhir_resources" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "resource_type" TEXT NOT NULL,
    "resource_id" TEXT NOT NULL,
    "version_id" INTEGER NOT NULL DEFAULT 1,
    "patient_id" UUID,
    "json" JSONB NOT NULL,
    "is_deleted" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "fhir_resources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "idempotency_keys" (
    "id" UUID NOT NULL,
    "actor_type" "ActorType" NOT NULL,
    "actor_id" UUID NOT NULL,
    "request_key" TEXT NOT NULL,
    "request_hash" TEXT,
    "status_code" INTEGER,
    "response_ref" TEXT,
    "response_body" JSONB,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "availability_slots" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "practitioner_role_id" UUID NOT NULL,
    "start_time" TIMESTAMPTZ(6) NOT NULL,
    "end_time" TIMESTAMPTZ(6) NOT NULL,
    "is_booked" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "availability_slots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "appointments" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "practitioner_role_id" UUID NOT NULL,
    "slot_id" UUID,
    "status" "AppointmentStatus" NOT NULL,
    "appointment_type" "AppointmentType" NOT NULL,
    "reason" TEXT,
    "start_time" TIMESTAMPTZ(6) NOT NULL,
    "end_time" TIMESTAMPTZ(6) NOT NULL,
    "jitsi_link" TEXT,
    "source_system" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "appointments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "mood_entries" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "mood" INTEGER NOT NULL,
    "energy" INTEGER,
    "note" TEXT,
    "entry_time" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "mood_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assessments" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "questionnaire_code" TEXT NOT NULL,
    "questionnaire_version" TEXT NOT NULL,
    "score" INTEGER NOT NULL,
    "severity_band" TEXT,
    "answers" JSONB NOT NULL,
    "crisis_flag" BOOLEAN NOT NULL DEFAULT false,
    "completed_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "assessments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_conversations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "signals" JSONB NOT NULL,
    "summary" TEXT,
    "crisis_flag" BOOLEAN NOT NULL DEFAULT false,
    "language" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ai_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_plans" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "practitioner_role_id" UUID,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" "CarePlanStatus" NOT NULL DEFAULT 'draft',
    "period_start" TIMESTAMPTZ(6),
    "period_end" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "care_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "goals" (
    "id" UUID NOT NULL,
    "care_plan_id" UUID NOT NULL,
    "description" TEXT NOT NULL,
    "status" "GoalStatus" NOT NULL DEFAULT 'proposed',
    "target_date" DATE,
    "progress_note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "goals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recommendations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "practitioner_role_id" UUID,
    "type" "RecommendationType" NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "RecommendationStatus" NOT NULL DEFAULT 'proposed',
    "supersedes_id" UUID,
    "knowledge_chunk_ids" TEXT[],
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "recommendations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recommendation_feedback" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "recommendation_id" UUID NOT NULL,
    "fit_score" INTEGER NOT NULL,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "recommendation_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "knowledge_chunks" (
    "id" UUID NOT NULL,
    "source" TEXT NOT NULL,
    "source_url" TEXT,
    "title" TEXT,
    "language" TEXT NOT NULL,
    "chunk_index" INTEGER NOT NULL,
    "version" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "embedding" vector(384) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "knowledge_chunks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "patient_embeddings" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "source_type" TEXT NOT NULL,
    "source_id" TEXT,
    "consent_id" UUID,
    "embedding" vector(384) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "patient_embeddings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "immunizations" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "fhir_id" TEXT,
    "source_system" TEXT,
    "encounter_id" UUID,
    "vaccine_code" TEXT NOT NULL,
    "vaccine_display" TEXT NOT NULL,
    "status" "ImmunizationStatus" NOT NULL,
    "occurrence_date" DATE NOT NULL,
    "lot_number" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "immunizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "procedures" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "fhir_id" TEXT,
    "source_system" TEXT,
    "encounter_id" UUID,
    "code" TEXT NOT NULL,
    "code_display" TEXT NOT NULL,
    "status" "ProcedureStatus" NOT NULL,
    "performed_start" TIMESTAMPTZ(6),
    "performed_end" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "procedures_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "extraction_queue" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "document_reference_id" UUID NOT NULL,
    "raw_result" JSONB NOT NULL,
    "status" "ExtractionStatus" NOT NULL DEFAULT 'pending',
    "resolved_by_user_id" UUID,
    "resolved_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "extraction_queue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ratings" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "appointment_id" UUID NOT NULL,
    "practitioner_role_id" UUID NOT NULL,
    "score" INTEGER NOT NULL,
    "comment" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ratings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reminders" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "type" "ReminderType" NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "source_type" TEXT,
    "source_id" TEXT,
    "schedule_rule" TEXT,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Karachi',
    "next_fire_at" TIMESTAMPTZ(6),
    "status" "ReminderStatus" NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "reminders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lifestyle_log" (
    "id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "log_date" DATE NOT NULL,
    "type" TEXT NOT NULL,
    "value" DECIMAL(10,2) NOT NULL,
    "unit" TEXT NOT NULL,
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "lifestyle_log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "device_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token" TEXT NOT NULL,
    "platform" "DevicePlatform" NOT NULL,
    "last_seen_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "device_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_phone_key" ON "users"("phone");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "refresh_tokens_user_id_idx" ON "refresh_tokens"("user_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_family_id_idx" ON "refresh_tokens"("family_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_expires_at_idx" ON "refresh_tokens"("expires_at");

-- CreateIndex
CREATE INDEX "refresh_tokens_replaced_by_id_idx" ON "refresh_tokens"("replaced_by_id");

-- CreateIndex
CREATE INDEX "verification_codes_user_id_purpose_expires_at_idx" ON "verification_codes"("user_id", "purpose", "expires_at");

-- CreateIndex
CREATE INDEX "verification_codes_user_id_idx" ON "verification_codes"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "patients_user_id_key" ON "patients"("user_id");

-- CreateIndex
CREATE INDEX "patients_created_by_organization_id_idx" ON "patients"("created_by_organization_id");

-- CreateIndex
CREATE INDEX "patient_identifiers_id_type_value_idx" ON "patient_identifiers"("id_type", "value");

-- CreateIndex
CREATE INDEX "patient_identifiers_patient_id_idx" ON "patient_identifiers"("patient_id");

-- CreateIndex
CREATE INDEX "patient_identifiers_organization_id_idx" ON "patient_identifiers"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "patient_identifiers_patient_id_id_type_system_value_key" ON "patient_identifiers"("patient_id", "id_type", "system", "value");

-- CreateIndex
CREATE INDEX "patient_merge_history_patient_id_idx" ON "patient_merge_history"("patient_id");

-- CreateIndex
CREATE INDEX "patient_merge_history_other_patient_id_idx" ON "patient_merge_history"("other_patient_id");

-- CreateIndex
CREATE INDEX "patient_merge_history_done_by_user_id_idx" ON "patient_merge_history"("done_by_user_id");

-- CreateIndex
CREATE INDEX "identity_review_tasks_patient_id_idx" ON "identity_review_tasks"("patient_id");

-- CreateIndex
CREATE INDEX "identity_review_tasks_candidate_patient_id_idx" ON "identity_review_tasks"("candidate_patient_id");

-- CreateIndex
CREATE INDEX "identity_review_tasks_organization_id_idx" ON "identity_review_tasks"("organization_id");

-- CreateIndex
CREATE INDEX "identity_review_tasks_resolved_by_user_id_idx" ON "identity_review_tasks"("resolved_by_user_id");

-- CreateIndex
CREATE INDEX "organizations_parent_organization_id_idx" ON "organizations"("parent_organization_id");

-- CreateIndex
CREATE INDEX "organization_members_user_id_idx" ON "organization_members"("user_id");

-- CreateIndex
CREATE INDEX "organization_members_organization_id_idx" ON "organization_members"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "organization_members_user_id_organization_id_key" ON "organization_members"("user_id", "organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "api_clients_client_id_key" ON "api_clients"("client_id");

-- CreateIndex
CREATE INDEX "api_clients_organization_id_idx" ON "api_clients"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "practitioners_user_id_key" ON "practitioners"("user_id");

-- CreateIndex
CREATE INDEX "practitioners_registration_number_idx" ON "practitioners"("registration_number");

-- CreateIndex
CREATE INDEX "practitioners_verified_by_user_id_idx" ON "practitioners"("verified_by_user_id");

-- CreateIndex
CREATE INDEX "practitioner_credentials_practitioner_id_idx" ON "practitioner_credentials"("practitioner_id");

-- CreateIndex
CREATE INDEX "practitioner_credentials_reviewed_by_user_id_idx" ON "practitioner_credentials"("reviewed_by_user_id");

-- CreateIndex
CREATE INDEX "practitioner_roles_practitioner_id_idx" ON "practitioner_roles"("practitioner_id");

-- CreateIndex
CREATE INDEX "practitioner_roles_organization_id_idx" ON "practitioner_roles"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "practitioner_roles_practitioner_id_organization_id_specialt_key" ON "practitioner_roles"("practitioner_id", "organization_id", "specialty_code");

-- CreateIndex
CREATE INDEX "encounters_patient_id_period_start_idx" ON "encounters"("patient_id", "period_start" DESC);

-- CreateIndex
CREATE INDEX "encounters_organization_id_idx" ON "encounters"("organization_id");

-- CreateIndex
CREATE INDEX "encounters_patient_id_idx" ON "encounters"("patient_id");

-- CreateIndex
CREATE INDEX "encounters_appointment_id_idx" ON "encounters"("appointment_id");

-- CreateIndex
CREATE INDEX "encounters_practitioner_role_id_idx" ON "encounters"("practitioner_role_id");

-- CreateIndex
CREATE INDEX "observations_patient_id_effective_time_idx" ON "observations"("patient_id", "effective_time" DESC);

-- CreateIndex
CREATE INDEX "observations_patient_id_code_effective_time_idx" ON "observations"("patient_id", "code", "effective_time" DESC);

-- CreateIndex
CREATE INDEX "observations_organization_id_idx" ON "observations"("organization_id");

-- CreateIndex
CREATE INDEX "observations_patient_id_idx" ON "observations"("patient_id");

-- CreateIndex
CREATE INDEX "observations_encounter_id_idx" ON "observations"("encounter_id");

-- CreateIndex
CREATE INDEX "observations_recorded_by_user_id_idx" ON "observations"("recorded_by_user_id");

-- CreateIndex
CREATE INDEX "conditions_patient_id_onset_date_idx" ON "conditions"("patient_id", "onset_date" DESC);

-- CreateIndex
CREATE INDEX "conditions_organization_id_idx" ON "conditions"("organization_id");

-- CreateIndex
CREATE INDEX "conditions_patient_id_idx" ON "conditions"("patient_id");

-- CreateIndex
CREATE INDEX "conditions_encounter_id_idx" ON "conditions"("encounter_id");

-- CreateIndex
CREATE INDEX "conditions_recorded_by_user_id_idx" ON "conditions"("recorded_by_user_id");

-- CreateIndex
CREATE INDEX "medication_requests_patient_id_authored_on_idx" ON "medication_requests"("patient_id", "authored_on" DESC);

-- CreateIndex
CREATE INDEX "medication_requests_organization_id_idx" ON "medication_requests"("organization_id");

-- CreateIndex
CREATE INDEX "medication_requests_patient_id_idx" ON "medication_requests"("patient_id");

-- CreateIndex
CREATE INDEX "medication_requests_encounter_id_idx" ON "medication_requests"("encounter_id");

-- CreateIndex
CREATE INDEX "medication_requests_requester_role_id_idx" ON "medication_requests"("requester_role_id");

-- CreateIndex
CREATE INDEX "medication_statements_patient_id_effective_start_idx" ON "medication_statements"("patient_id", "effective_start" DESC);

-- CreateIndex
CREATE INDEX "medication_statements_organization_id_idx" ON "medication_statements"("organization_id");

-- CreateIndex
CREATE INDEX "medication_statements_patient_id_idx" ON "medication_statements"("patient_id");

-- CreateIndex
CREATE INDEX "allergy_intolerances_patient_id_recorded_date_idx" ON "allergy_intolerances"("patient_id", "recorded_date" DESC);

-- CreateIndex
CREATE INDEX "allergy_intolerances_organization_id_idx" ON "allergy_intolerances"("organization_id");

-- CreateIndex
CREATE INDEX "allergy_intolerances_patient_id_idx" ON "allergy_intolerances"("patient_id");

-- CreateIndex
CREATE INDEX "document_references_patient_id_uploaded_at_idx" ON "document_references"("patient_id", "uploaded_at" DESC);

-- CreateIndex
CREATE INDEX "document_references_organization_id_idx" ON "document_references"("organization_id");

-- CreateIndex
CREATE INDEX "document_references_patient_id_idx" ON "document_references"("patient_id");

-- CreateIndex
CREATE INDEX "document_references_encounter_id_idx" ON "document_references"("encounter_id");

-- CreateIndex
CREATE INDEX "document_references_uploaded_by_user_id_idx" ON "document_references"("uploaded_by_user_id");

-- CreateIndex
CREATE INDEX "consents_patient_id_grantee_type_grantee_id_status_idx" ON "consents"("patient_id", "grantee_type", "grantee_id", "status");

-- CreateIndex
CREATE INDEX "consents_status_period_end_idx" ON "consents"("status", "period_end");

-- CreateIndex
CREATE INDEX "consents_patient_id_idx" ON "consents"("patient_id");

-- CreateIndex
CREATE INDEX "audit_log_patient_id_recorded_at_idx" ON "audit_log"("patient_id", "recorded_at" DESC);

-- CreateIndex
CREATE INDEX "audit_log_actor_user_id_recorded_at_idx" ON "audit_log"("actor_user_id", "recorded_at" DESC);

-- CreateIndex
CREATE INDEX "audit_log_action_code_recorded_at_idx" ON "audit_log"("action_code", "recorded_at" DESC);

-- CreateIndex
CREATE INDEX "audit_log_organization_id_recorded_at_idx" ON "audit_log"("organization_id", "recorded_at" DESC);

-- CreateIndex
CREATE INDEX "audit_log_actor_api_client_id_idx" ON "audit_log"("actor_api_client_id");

-- CreateIndex
CREATE INDEX "fhir_resources_patient_id_resource_type_idx" ON "fhir_resources"("patient_id", "resource_type");

-- CreateIndex
CREATE INDEX "fhir_resources_organization_id_resource_type_idx" ON "fhir_resources"("organization_id", "resource_type");

-- CreateIndex
CREATE INDEX "fhir_resources_organization_id_idx" ON "fhir_resources"("organization_id");

-- CreateIndex
CREATE INDEX "fhir_resources_patient_id_idx" ON "fhir_resources"("patient_id");

-- CreateIndex
CREATE UNIQUE INDEX "fhir_resources_resource_type_resource_id_version_id_key" ON "fhir_resources"("resource_type", "resource_id", "version_id");

-- CreateIndex
CREATE INDEX "idempotency_keys_expires_at_idx" ON "idempotency_keys"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_keys_actor_type_actor_id_request_key_key" ON "idempotency_keys"("actor_type", "actor_id", "request_key");

-- CreateIndex
CREATE INDEX "availability_slots_start_time_is_booked_idx" ON "availability_slots"("start_time", "is_booked");

-- CreateIndex
CREATE INDEX "availability_slots_organization_id_idx" ON "availability_slots"("organization_id");

-- CreateIndex
CREATE INDEX "availability_slots_practitioner_role_id_idx" ON "availability_slots"("practitioner_role_id");

-- CreateIndex
CREATE UNIQUE INDEX "availability_slots_practitioner_role_id_start_time_key" ON "availability_slots"("practitioner_role_id", "start_time");

-- CreateIndex
CREATE INDEX "appointments_patient_id_start_time_idx" ON "appointments"("patient_id", "start_time" DESC);

-- CreateIndex
CREATE INDEX "appointments_organization_id_idx" ON "appointments"("organization_id");

-- CreateIndex
CREATE INDEX "appointments_patient_id_idx" ON "appointments"("patient_id");

-- CreateIndex
CREATE INDEX "appointments_practitioner_role_id_idx" ON "appointments"("practitioner_role_id");

-- CreateIndex
CREATE INDEX "appointments_slot_id_idx" ON "appointments"("slot_id");

-- CreateIndex
CREATE INDEX "mood_entries_patient_id_entry_time_idx" ON "mood_entries"("patient_id", "entry_time" DESC);

-- CreateIndex
CREATE INDEX "mood_entries_organization_id_idx" ON "mood_entries"("organization_id");

-- CreateIndex
CREATE INDEX "mood_entries_patient_id_idx" ON "mood_entries"("patient_id");

-- CreateIndex
CREATE INDEX "assessments_patient_id_completed_at_idx" ON "assessments"("patient_id", "completed_at" DESC);

-- CreateIndex
CREATE INDEX "assessments_organization_id_idx" ON "assessments"("organization_id");

-- CreateIndex
CREATE INDEX "assessments_patient_id_idx" ON "assessments"("patient_id");

-- CreateIndex
CREATE INDEX "ai_conversations_patient_id_created_at_idx" ON "ai_conversations"("patient_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "ai_conversations_organization_id_idx" ON "ai_conversations"("organization_id");

-- CreateIndex
CREATE INDEX "ai_conversations_patient_id_idx" ON "ai_conversations"("patient_id");

-- CreateIndex
CREATE INDEX "care_plans_patient_id_created_at_idx" ON "care_plans"("patient_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "care_plans_organization_id_idx" ON "care_plans"("organization_id");

-- CreateIndex
CREATE INDEX "care_plans_patient_id_idx" ON "care_plans"("patient_id");

-- CreateIndex
CREATE INDEX "care_plans_practitioner_role_id_idx" ON "care_plans"("practitioner_role_id");

-- CreateIndex
CREATE INDEX "goals_care_plan_id_idx" ON "goals"("care_plan_id");

-- CreateIndex
CREATE INDEX "recommendations_patient_id_created_at_idx" ON "recommendations"("patient_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "recommendations_organization_id_idx" ON "recommendations"("organization_id");

-- CreateIndex
CREATE INDEX "recommendations_patient_id_idx" ON "recommendations"("patient_id");

-- CreateIndex
CREATE INDEX "recommendations_practitioner_role_id_idx" ON "recommendations"("practitioner_role_id");

-- CreateIndex
CREATE INDEX "recommendations_supersedes_id_idx" ON "recommendations"("supersedes_id");

-- CreateIndex
CREATE INDEX "recommendation_feedback_patient_id_idx" ON "recommendation_feedback"("patient_id");

-- CreateIndex
CREATE INDEX "recommendation_feedback_organization_id_idx" ON "recommendation_feedback"("organization_id");

-- CreateIndex
CREATE INDEX "recommendation_feedback_recommendation_id_idx" ON "recommendation_feedback"("recommendation_id");

-- CreateIndex
CREATE INDEX "patient_embeddings_patient_id_idx" ON "patient_embeddings"("patient_id");

-- CreateIndex
CREATE INDEX "patient_embeddings_organization_id_idx" ON "patient_embeddings"("organization_id");

-- CreateIndex
CREATE INDEX "patient_embeddings_consent_id_idx" ON "patient_embeddings"("consent_id");

-- CreateIndex
CREATE INDEX "immunizations_patient_id_occurrence_date_idx" ON "immunizations"("patient_id", "occurrence_date" DESC);

-- CreateIndex
CREATE INDEX "immunizations_organization_id_idx" ON "immunizations"("organization_id");

-- CreateIndex
CREATE INDEX "immunizations_patient_id_idx" ON "immunizations"("patient_id");

-- CreateIndex
CREATE INDEX "immunizations_encounter_id_idx" ON "immunizations"("encounter_id");

-- CreateIndex
CREATE INDEX "procedures_patient_id_performed_start_idx" ON "procedures"("patient_id", "performed_start" DESC);

-- CreateIndex
CREATE INDEX "procedures_organization_id_idx" ON "procedures"("organization_id");

-- CreateIndex
CREATE INDEX "procedures_patient_id_idx" ON "procedures"("patient_id");

-- CreateIndex
CREATE INDEX "procedures_encounter_id_idx" ON "procedures"("encounter_id");

-- CreateIndex
CREATE INDEX "extraction_queue_patient_id_created_at_idx" ON "extraction_queue"("patient_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "extraction_queue_organization_id_idx" ON "extraction_queue"("organization_id");

-- CreateIndex
CREATE INDEX "extraction_queue_patient_id_idx" ON "extraction_queue"("patient_id");

-- CreateIndex
CREATE INDEX "extraction_queue_document_reference_id_idx" ON "extraction_queue"("document_reference_id");

-- CreateIndex
CREATE INDEX "extraction_queue_resolved_by_user_id_idx" ON "extraction_queue"("resolved_by_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "ratings_appointment_id_key" ON "ratings"("appointment_id");

-- CreateIndex
CREATE INDEX "ratings_patient_id_idx" ON "ratings"("patient_id");

-- CreateIndex
CREATE INDEX "ratings_organization_id_idx" ON "ratings"("organization_id");

-- CreateIndex
CREATE INDEX "ratings_practitioner_role_id_idx" ON "ratings"("practitioner_role_id");

-- CreateIndex
CREATE INDEX "reminders_patient_id_next_fire_at_idx" ON "reminders"("patient_id", "next_fire_at");

-- CreateIndex
CREATE INDEX "reminders_organization_id_idx" ON "reminders"("organization_id");

-- CreateIndex
CREATE INDEX "reminders_patient_id_idx" ON "reminders"("patient_id");

-- CreateIndex
CREATE INDEX "reminders_status_next_fire_at_idx" ON "reminders"("status", "next_fire_at");

-- CreateIndex
CREATE INDEX "lifestyle_log_patient_id_log_date_idx" ON "lifestyle_log"("patient_id", "log_date" DESC);

-- CreateIndex
CREATE INDEX "lifestyle_log_organization_id_idx" ON "lifestyle_log"("organization_id");

-- CreateIndex
CREATE INDEX "lifestyle_log_patient_id_idx" ON "lifestyle_log"("patient_id");

-- CreateIndex
CREATE UNIQUE INDEX "device_tokens_token_key" ON "device_tokens"("token");

-- CreateIndex
CREATE INDEX "device_tokens_user_id_idx" ON "device_tokens"("user_id");

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_replaced_by_id_fkey" FOREIGN KEY ("replaced_by_id") REFERENCES "refresh_tokens"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "verification_codes" ADD CONSTRAINT "verification_codes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patients" ADD CONSTRAINT "patients_created_by_organization_id_fkey" FOREIGN KEY ("created_by_organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_identifiers" ADD CONSTRAINT "patient_identifiers_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_identifiers" ADD CONSTRAINT "patient_identifiers_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_merge_history" ADD CONSTRAINT "patient_merge_history_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_merge_history" ADD CONSTRAINT "patient_merge_history_other_patient_id_fkey" FOREIGN KEY ("other_patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_merge_history" ADD CONSTRAINT "patient_merge_history_done_by_user_id_fkey" FOREIGN KEY ("done_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "identity_review_tasks" ADD CONSTRAINT "identity_review_tasks_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "identity_review_tasks" ADD CONSTRAINT "identity_review_tasks_candidate_patient_id_fkey" FOREIGN KEY ("candidate_patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "identity_review_tasks" ADD CONSTRAINT "identity_review_tasks_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "identity_review_tasks" ADD CONSTRAINT "identity_review_tasks_resolved_by_user_id_fkey" FOREIGN KEY ("resolved_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_parent_organization_id_fkey" FOREIGN KEY ("parent_organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_members" ADD CONSTRAINT "organization_members_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "api_clients" ADD CONSTRAINT "api_clients_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practitioners" ADD CONSTRAINT "practitioners_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practitioners" ADD CONSTRAINT "practitioners_verified_by_user_id_fkey" FOREIGN KEY ("verified_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practitioner_credentials" ADD CONSTRAINT "practitioner_credentials_practitioner_id_fkey" FOREIGN KEY ("practitioner_id") REFERENCES "practitioners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practitioner_credentials" ADD CONSTRAINT "practitioner_credentials_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practitioner_roles" ADD CONSTRAINT "practitioner_roles_practitioner_id_fkey" FOREIGN KEY ("practitioner_id") REFERENCES "practitioners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practitioner_roles" ADD CONSTRAINT "practitioner_roles_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "encounters" ADD CONSTRAINT "encounters_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "encounters" ADD CONSTRAINT "encounters_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "encounters" ADD CONSTRAINT "encounters_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "encounters" ADD CONSTRAINT "encounters_practitioner_role_id_fkey" FOREIGN KEY ("practitioner_role_id") REFERENCES "practitioner_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "observations" ADD CONSTRAINT "observations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "observations" ADD CONSTRAINT "observations_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "observations" ADD CONSTRAINT "observations_encounter_id_fkey" FOREIGN KEY ("encounter_id") REFERENCES "encounters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "observations" ADD CONSTRAINT "observations_recorded_by_user_id_fkey" FOREIGN KEY ("recorded_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conditions" ADD CONSTRAINT "conditions_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conditions" ADD CONSTRAINT "conditions_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conditions" ADD CONSTRAINT "conditions_encounter_id_fkey" FOREIGN KEY ("encounter_id") REFERENCES "encounters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "conditions" ADD CONSTRAINT "conditions_recorded_by_user_id_fkey" FOREIGN KEY ("recorded_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_requests" ADD CONSTRAINT "medication_requests_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_requests" ADD CONSTRAINT "medication_requests_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_requests" ADD CONSTRAINT "medication_requests_encounter_id_fkey" FOREIGN KEY ("encounter_id") REFERENCES "encounters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_requests" ADD CONSTRAINT "medication_requests_requester_role_id_fkey" FOREIGN KEY ("requester_role_id") REFERENCES "practitioner_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_statements" ADD CONSTRAINT "medication_statements_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "medication_statements" ADD CONSTRAINT "medication_statements_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allergy_intolerances" ADD CONSTRAINT "allergy_intolerances_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allergy_intolerances" ADD CONSTRAINT "allergy_intolerances_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_references" ADD CONSTRAINT "document_references_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_references" ADD CONSTRAINT "document_references_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_references" ADD CONSTRAINT "document_references_encounter_id_fkey" FOREIGN KEY ("encounter_id") REFERENCES "encounters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "document_references" ADD CONSTRAINT "document_references_uploaded_by_user_id_fkey" FOREIGN KEY ("uploaded_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consents" ADD CONSTRAINT "consents_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_actor_api_client_id_fkey" FOREIGN KEY ("actor_api_client_id") REFERENCES "api_clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_log" ADD CONSTRAINT "audit_log_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fhir_resources" ADD CONSTRAINT "fhir_resources_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fhir_resources" ADD CONSTRAINT "fhir_resources_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "availability_slots" ADD CONSTRAINT "availability_slots_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "availability_slots" ADD CONSTRAINT "availability_slots_practitioner_role_id_fkey" FOREIGN KEY ("practitioner_role_id") REFERENCES "practitioner_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_practitioner_role_id_fkey" FOREIGN KEY ("practitioner_role_id") REFERENCES "practitioner_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_slot_id_fkey" FOREIGN KEY ("slot_id") REFERENCES "availability_slots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mood_entries" ADD CONSTRAINT "mood_entries_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "mood_entries" ADD CONSTRAINT "mood_entries_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assessments" ADD CONSTRAINT "assessments_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_plans" ADD CONSTRAINT "care_plans_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_plans" ADD CONSTRAINT "care_plans_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_plans" ADD CONSTRAINT "care_plans_practitioner_role_id_fkey" FOREIGN KEY ("practitioner_role_id") REFERENCES "practitioner_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "goals" ADD CONSTRAINT "goals_care_plan_id_fkey" FOREIGN KEY ("care_plan_id") REFERENCES "care_plans"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recommendations" ADD CONSTRAINT "recommendations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recommendations" ADD CONSTRAINT "recommendations_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recommendations" ADD CONSTRAINT "recommendations_practitioner_role_id_fkey" FOREIGN KEY ("practitioner_role_id") REFERENCES "practitioner_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recommendations" ADD CONSTRAINT "recommendations_supersedes_id_fkey" FOREIGN KEY ("supersedes_id") REFERENCES "recommendations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recommendation_feedback" ADD CONSTRAINT "recommendation_feedback_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recommendation_feedback" ADD CONSTRAINT "recommendation_feedback_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recommendation_feedback" ADD CONSTRAINT "recommendation_feedback_recommendation_id_fkey" FOREIGN KEY ("recommendation_id") REFERENCES "recommendations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_embeddings" ADD CONSTRAINT "patient_embeddings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_embeddings" ADD CONSTRAINT "patient_embeddings_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "patient_embeddings" ADD CONSTRAINT "patient_embeddings_consent_id_fkey" FOREIGN KEY ("consent_id") REFERENCES "consents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "immunizations" ADD CONSTRAINT "immunizations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "immunizations" ADD CONSTRAINT "immunizations_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "immunizations" ADD CONSTRAINT "immunizations_encounter_id_fkey" FOREIGN KEY ("encounter_id") REFERENCES "encounters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "procedures" ADD CONSTRAINT "procedures_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "procedures" ADD CONSTRAINT "procedures_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "procedures" ADD CONSTRAINT "procedures_encounter_id_fkey" FOREIGN KEY ("encounter_id") REFERENCES "encounters"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extraction_queue" ADD CONSTRAINT "extraction_queue_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extraction_queue" ADD CONSTRAINT "extraction_queue_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extraction_queue" ADD CONSTRAINT "extraction_queue_document_reference_id_fkey" FOREIGN KEY ("document_reference_id") REFERENCES "document_references"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "extraction_queue" ADD CONSTRAINT "extraction_queue_resolved_by_user_id_fkey" FOREIGN KEY ("resolved_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_appointment_id_fkey" FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_practitioner_role_id_fkey" FOREIGN KEY ("practitioner_role_id") REFERENCES "practitioner_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reminders" ADD CONSTRAINT "reminders_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lifestyle_log" ADD CONSTRAINT "lifestyle_log_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lifestyle_log" ADD CONSTRAINT "lifestyle_log_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_tokens" ADD CONSTRAINT "device_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
