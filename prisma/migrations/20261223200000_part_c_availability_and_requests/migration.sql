-- Part C (G4 & G6): Additive schema changes for practitioner online availability, instant consultation requests, and slotless appointment requests.
-- Recovery note: To roll back in an emergency, drop "appointment_requests", drop "consultation_requests", and drop "availability_status", "last_heartbeat_at", "availability_changed_at", "offline_reason" and index "practitioners_availability_verification_idx" from "practitioners".
BEGIN;

-- 1. Additive availability columns on practitioners (G4)
ALTER TABLE "practitioners"
  ADD COLUMN IF NOT EXISTS "availability_status" TEXT NOT NULL DEFAULT 'offline',
  ADD COLUMN IF NOT EXISTS "last_heartbeat_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "availability_changed_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "offline_reason" TEXT;

CREATE INDEX IF NOT EXISTS "practitioners_availability_verification_idx"
  ON "practitioners"("availability_status", "verification_status");

-- 2. Instant consultation requests table (G4)
CREATE TABLE IF NOT EXISTS "consultation_requests" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "patient_id" UUID NOT NULL,
  "practitioner_id" UUID NOT NULL,
  "practitioner_role_id" UUID NOT NULL,
  "appointment_type" "AppointmentType" NOT NULL DEFAULT 'online',
  "reason" TEXT,
  "fee_amount" DECIMAL(10, 2) NOT NULL,
  "fee_currency" TEXT NOT NULL DEFAULT 'PKR',
  "fee_band" "FeeBand" NOT NULL DEFAULT 'day',
  "status" TEXT NOT NULL DEFAULT 'requested',
  "decline_reason" TEXT,
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "responded_at" TIMESTAMPTZ(6),
  "appointment_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "consultation_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "consultation_requests_practitioner_status_idx"
  ON "consultation_requests"("practitioner_id", "status", "expires_at");
CREATE INDEX IF NOT EXISTS "consultation_requests_patient_status_idx"
  ON "consultation_requests"("patient_id", "status", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "consultation_requests_appointment_id_idx"
  ON "consultation_requests"("appointment_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'consultation_requests_patient_id_fkey') THEN
    ALTER TABLE "consultation_requests"
      ADD CONSTRAINT "consultation_requests_patient_id_fkey"
      FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'consultation_requests_practitioner_id_fkey') THEN
    ALTER TABLE "consultation_requests"
      ADD CONSTRAINT "consultation_requests_practitioner_id_fkey"
      FOREIGN KEY ("practitioner_id") REFERENCES "practitioners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'consultation_requests_practitioner_role_id_fkey') THEN
    ALTER TABLE "consultation_requests"
      ADD CONSTRAINT "consultation_requests_practitioner_role_id_fkey"
      FOREIGN KEY ("practitioner_role_id") REFERENCES "practitioner_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'consultation_requests_appointment_id_fkey') THEN
    ALTER TABLE "consultation_requests"
      ADD CONSTRAINT "consultation_requests_appointment_id_fkey"
      FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "consultation_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "consultation_requests" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "consultation_requests_select_policy" ON "consultation_requests";
CREATE POLICY "consultation_requests_select_policy" ON "consultation_requests"
  FOR SELECT USING (
    "patient_id" = app_patient_id()
    OR "practitioner_id" = app_practitioner_id()
    OR app_identity_correction()
    OR app_is_admin()
    OR app_is_system()
  );

DROP POLICY IF EXISTS "consultation_requests_insert_policy" ON "consultation_requests";
CREATE POLICY "consultation_requests_insert_policy" ON "consultation_requests"
  FOR INSERT WITH CHECK (
    "patient_id" = app_patient_id()
    OR app_identity_correction()
    OR app_is_admin()
    OR app_is_system()
  );

DROP POLICY IF EXISTS "consultation_requests_update_policy" ON "consultation_requests";
CREATE POLICY "consultation_requests_update_policy" ON "consultation_requests"
  FOR UPDATE USING (
    "patient_id" = app_patient_id()
    OR "practitioner_id" = app_practitioner_id()
    OR app_identity_correction()
    OR app_is_admin()
    OR app_is_system()
  ) WITH CHECK (
    "patient_id" = app_patient_id()
    OR "practitioner_id" = app_practitioner_id()
    OR app_identity_correction()
    OR app_is_admin()
    OR app_is_system()
  );

-- 3. Slotless appointment time requests table (G6)
CREATE TABLE IF NOT EXISTS "appointment_requests" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "patient_id" UUID NOT NULL,
  "practitioner_id" UUID NOT NULL,
  "practitioner_role_id" UUID NOT NULL,
  "appointment_type" "AppointmentType" NOT NULL DEFAULT 'online',
  "requested_start_time" TIMESTAMPTZ(6) NOT NULL,
  "requested_end_time" TIMESTAMPTZ(6) NOT NULL,
  "proposed_start_time" TIMESTAMPTZ(6),
  "proposed_end_time" TIMESTAMPTZ(6),
  "reason" TEXT,
  "decline_reason" TEXT,
  "fee_amount" DECIMAL(10, 2) NOT NULL,
  "fee_currency" TEXT NOT NULL DEFAULT 'PKR',
  "fee_band" "FeeBand" NOT NULL DEFAULT 'day',
  "status" TEXT NOT NULL DEFAULT 'pending_doctor',
  "expires_at" TIMESTAMPTZ(6) NOT NULL,
  "responded_at" TIMESTAMPTZ(6),
  "appointment_id" UUID,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "appointment_requests_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "appointment_requests_practitioner_status_idx"
  ON "appointment_requests"("practitioner_id", "status", "expires_at");
CREATE INDEX IF NOT EXISTS "appointment_requests_patient_status_idx"
  ON "appointment_requests"("patient_id", "status", "created_at" DESC);
CREATE INDEX IF NOT EXISTS "appointment_requests_appointment_id_idx"
  ON "appointment_requests"("appointment_id");

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'appointment_requests_patient_id_fkey') THEN
    ALTER TABLE "appointment_requests"
      ADD CONSTRAINT "appointment_requests_patient_id_fkey"
      FOREIGN KEY ("patient_id") REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'appointment_requests_practitioner_id_fkey') THEN
    ALTER TABLE "appointment_requests"
      ADD CONSTRAINT "appointment_requests_practitioner_id_fkey"
      FOREIGN KEY ("practitioner_id") REFERENCES "practitioners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'appointment_requests_practitioner_role_id_fkey') THEN
    ALTER TABLE "appointment_requests"
      ADD CONSTRAINT "appointment_requests_practitioner_role_id_fkey"
      FOREIGN KEY ("practitioner_role_id") REFERENCES "practitioner_roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'appointment_requests_appointment_id_fkey') THEN
    ALTER TABLE "appointment_requests"
      ADD CONSTRAINT "appointment_requests_appointment_id_fkey"
      FOREIGN KEY ("appointment_id") REFERENCES "appointments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

ALTER TABLE "appointment_requests" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "appointment_requests" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "appointment_requests_select_policy" ON "appointment_requests";
CREATE POLICY "appointment_requests_select_policy" ON "appointment_requests"
  FOR SELECT USING (
    "patient_id" = app_patient_id()
    OR "practitioner_id" = app_practitioner_id()
    OR app_identity_correction()
    OR app_is_admin()
    OR app_is_system()
  );

DROP POLICY IF EXISTS "appointment_requests_insert_policy" ON "appointment_requests";
CREATE POLICY "appointment_requests_insert_policy" ON "appointment_requests"
  FOR INSERT WITH CHECK (
    "patient_id" = app_patient_id()
    OR app_identity_correction()
    OR app_is_admin()
    OR app_is_system()
  );

DROP POLICY IF EXISTS "appointment_requests_update_policy" ON "appointment_requests";
CREATE POLICY "appointment_requests_update_policy" ON "appointment_requests"
  FOR UPDATE USING (
    "patient_id" = app_patient_id()
    OR "practitioner_id" = app_practitioner_id()
    OR app_identity_correction()
    OR app_is_admin()
    OR app_is_system()
  ) WITH CHECK (
    "patient_id" = app_patient_id()
    OR "practitioner_id" = app_practitioner_id()
    OR app_identity_correction()
    OR app_is_admin()
    OR app_is_system()
  );

-- 4. Grants for application role (no BYPASSRLS)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'healthdastaan_app') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE "consultation_requests", "appointment_requests" TO "healthdastaan_app";
  END IF;
END $$;

COMMIT;
