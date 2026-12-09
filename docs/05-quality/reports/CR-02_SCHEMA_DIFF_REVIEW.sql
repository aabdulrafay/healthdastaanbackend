-- CreateEnum
CREATE TYPE "RecordCorrectionRequestStatus" AS ENUM ('pending', 'approved', 'rejected');

-- CreateEnum
CREATE TYPE "ProfileChangeRequestStatus" AS ENUM ('pending', 'approved', 'rejected', 'cancelled');

-- AlterTable
ALTER TABLE "patient_identifiers" ADD COLUMN     "issuing_country" VARCHAR(2);

-- AlterTable
ALTER TABLE "practitioners" ADD COLUMN     "category_reference_code" TEXT,
ADD COLUMN     "national_id_encrypted" TEXT,
ADD COLUMN     "national_id_issuing_country" VARCHAR(2),
ADD COLUMN     "national_id_lookup_hash" TEXT,
ADD COLUMN     "national_id_type" "IdentifierType";

-- CreateTable
CREATE TABLE "practitioner_categories" (
    "code" TEXT NOT NULL,
    "display" TEXT NOT NULL,
    "can_prescribe_medicines" BOOLEAN NOT NULL DEFAULT false,
    "can_order_lab_tests" BOOLEAN NOT NULL DEFAULT false,
    "can_record_diagnoses" BOOLEAN NOT NULL DEFAULT false,
    "can_write_clinical_notes" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "practitioner_categories_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "qualifications" (
    "code" TEXT NOT NULL,
    "display" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "qualifications_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "specializations" (
    "code" TEXT NOT NULL,
    "display" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "specializations_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "practitioner_category_qualifications" (
    "category_code" TEXT NOT NULL,
    "qualification_code" TEXT NOT NULL,

    CONSTRAINT "practitioner_category_qualifications_pkey" PRIMARY KEY ("category_code","qualification_code")
);

-- CreateTable
CREATE TABLE "practitioner_category_specializations" (
    "category_code" TEXT NOT NULL,
    "specialization_code" TEXT NOT NULL,

    CONSTRAINT "practitioner_category_specializations_pkey" PRIMARY KEY ("category_code","specialization_code")
);

-- CreateTable
CREATE TABLE "practitioner_qualifications" (
    "practitioner_id" UUID NOT NULL,
    "qualification_code" TEXT NOT NULL,
    "qualification_year" INTEGER,

    CONSTRAINT "practitioner_qualifications_pkey" PRIMARY KEY ("practitioner_id","qualification_code")
);

-- CreateTable
CREATE TABLE "practitioner_specializations" (
    "practitioner_id" UUID NOT NULL,
    "specialization_code" TEXT NOT NULL,

    CONSTRAINT "practitioner_specializations_pkey" PRIMARY KEY ("practitioner_id","specialization_code")
);

-- CreateTable
CREATE TABLE "record_versions" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "record_type" TEXT NOT NULL,
    "record_id" UUID NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "reason" TEXT,
    "change_status" TEXT NOT NULL,
    "changed_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "record_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "record_correction_requests" (
    "id" UUID NOT NULL,
    "patient_id" UUID NOT NULL,
    "record_type" TEXT NOT NULL,
    "record_id" UUID NOT NULL,
    "requested_by_user_id" UUID NOT NULL,
    "author_user_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "RecordCorrectionRequestStatus" NOT NULL DEFAULT 'pending',
    "review_note" TEXT,
    "reviewed_by_user_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "record_correction_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "profile_change_requests" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "patient_id" UUID,
    "practitioner_id" UUID,
    "organization_id" UUID,
    "role" TEXT NOT NULL,
    "field" TEXT NOT NULL,
    "new_value" TEXT,
    "new_value_encrypted" TEXT,
    "reason" TEXT NOT NULL,
    "status" "ProfileChangeRequestStatus" NOT NULL DEFAULT 'pending',
    "reviewed_by_user_id" UUID,
    "reviewed_at" TIMESTAMPTZ(6),
    "note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "profile_change_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "record_versions_patient_id_record_type_record_id_created_at_idx" ON "record_versions"("patient_id", "record_type", "record_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "record_versions_changed_by_user_id_idx" ON "record_versions"("changed_by_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "record_versions_record_type_record_id_version_key" ON "record_versions"("record_type", "record_id", "version");

-- CreateIndex
CREATE INDEX "record_correction_requests_patient_id_created_at_idx" ON "record_correction_requests"("patient_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "record_correction_requests_author_user_id_status_idx" ON "record_correction_requests"("author_user_id", "status");

-- CreateIndex
CREATE INDEX "record_correction_requests_record_type_record_id_idx" ON "record_correction_requests"("record_type", "record_id");

-- CreateIndex
CREATE INDEX "profile_change_requests_user_id_created_at_idx" ON "profile_change_requests"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "profile_change_requests_status_created_at_idx" ON "profile_change_requests"("status", "created_at");

-- CreateIndex
CREATE INDEX "profile_change_requests_patient_id_idx" ON "profile_change_requests"("patient_id");

-- CreateIndex
CREATE INDEX "profile_change_requests_practitioner_id_idx" ON "profile_change_requests"("practitioner_id");

-- CreateIndex
CREATE INDEX "profile_change_requests_organization_id_idx" ON "profile_change_requests"("organization_id");

-- CreateIndex
CREATE INDEX "practitioners_national_id_lookup_hash_idx" ON "practitioners"("national_id_lookup_hash");

-- CreateIndex
CREATE INDEX "practitioners_category_reference_code_idx" ON "practitioners"("category_reference_code");

-- AddForeignKey
ALTER TABLE "practitioners" ADD CONSTRAINT "practitioners_category_reference_code_fkey" FOREIGN KEY ("category_reference_code") REFERENCES "practitioner_categories"("code") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practitioner_category_qualifications" ADD CONSTRAINT "practitioner_category_qualifications_category_code_fkey" FOREIGN KEY ("category_code") REFERENCES "practitioner_categories"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practitioner_category_qualifications" ADD CONSTRAINT "practitioner_category_qualifications_qualification_code_fkey" FOREIGN KEY ("qualification_code") REFERENCES "qualifications"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practitioner_category_specializations" ADD CONSTRAINT "practitioner_category_specializations_category_code_fkey" FOREIGN KEY ("category_code") REFERENCES "practitioner_categories"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practitioner_category_specializations" ADD CONSTRAINT "practitioner_category_specializations_specialization_code_fkey" FOREIGN KEY ("specialization_code") REFERENCES "specializations"("code") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practitioner_qualifications" ADD CONSTRAINT "practitioner_qualifications_practitioner_id_fkey" FOREIGN KEY ("practitioner_id") REFERENCES "practitioners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practitioner_qualifications" ADD CONSTRAINT "practitioner_qualifications_qualification_code_fkey" FOREIGN KEY ("qualification_code") REFERENCES "qualifications"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practitioner_specializations" ADD CONSTRAINT "practitioner_specializations_practitioner_id_fkey" FOREIGN KEY ("practitioner_id") REFERENCES "practitioners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "practitioner_specializations" ADD CONSTRAINT "practitioner_specializations_specialization_code_fkey" FOREIGN KEY ("specialization_code") REFERENCES "specializations"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "record_versions" ADD CONSTRAINT "record_versions_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "record_versions" ADD CONSTRAINT "record_versions_changed_by_user_id_fkey" FOREIGN KEY ("changed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "record_correction_requests" ADD CONSTRAINT "record_correction_requests_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "record_correction_requests" ADD CONSTRAINT "record_correction_requests_requested_by_user_id_fkey" FOREIGN KEY ("requested_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "record_correction_requests" ADD CONSTRAINT "record_correction_requests_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "record_correction_requests" ADD CONSTRAINT "record_correction_requests_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_change_requests" ADD CONSTRAINT "profile_change_requests_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_change_requests" ADD CONSTRAINT "profile_change_requests_patient_id_fkey" FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_change_requests" ADD CONSTRAINT "profile_change_requests_practitioner_id_fkey" FOREIGN KEY ("practitioner_id") REFERENCES "practitioners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_change_requests" ADD CONSTRAINT "profile_change_requests_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "profile_change_requests" ADD CONSTRAINT "profile_change_requests_reviewed_by_user_id_fkey" FOREIGN KEY ("reviewed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
