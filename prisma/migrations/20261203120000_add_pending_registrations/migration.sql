-- CreateTable
CREATE TABLE "pending_registrations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "registration_type" "UserRole" NOT NULL,
    "email" TEXT,
    "phone" TEXT,
    "cnic_lookup_hash" TEXT,
    "registration_number" TEXT,
    "channel" "VerificationChannel" NOT NULL,
    "code_hash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "resend_count" INTEGER NOT NULL DEFAULT 0,
    "last_sent_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "payload_json" JSONB NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "consumed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "pending_registrations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "pending_registrations_email_idx" ON "pending_registrations"("email");

-- CreateIndex
CREATE INDEX "pending_registrations_phone_idx" ON "pending_registrations"("phone");

-- CreateIndex
CREATE INDEX "pending_registrations_cnic_lookup_hash_idx" ON "pending_registrations"("cnic_lookup_hash");

-- CreateIndex
CREATE INDEX "pending_registrations_registration_number_idx" ON "pending_registrations"("registration_number");

-- CreateIndex
CREATE INDEX "pending_registrations_expires_at_idx" ON "pending_registrations"("expires_at");

-- Ensure restricted runtime role healthdastaan_app can access staging challenges
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'healthdastaan_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "pending_registrations" TO "healthdastaan_app";
  END IF;
END $$;
