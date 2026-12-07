-- M7-1 Appointments: day/night fees, slot type, appointment fee snapshot & lifecycle fields, and RLS hardening

-- 1. Create FeeBand enum
CREATE TYPE "FeeBand" AS ENUM ('day', 'night');

-- 2. Add night fee column to practitioner_roles
ALTER TABLE "practitioner_roles"
  ADD COLUMN "fee_night_amount" DECIMAL(10, 2);

-- 3. Add slot_type and optional meeting_link to availability_slots
ALTER TABLE "availability_slots"
  ADD COLUMN "slot_type" "AppointmentType" NOT NULL DEFAULT 'in_person',
  ADD COLUMN "meeting_link" TEXT;

-- 4. Add fee snapshot and cancellation/completion metadata to appointments
ALTER TABLE "appointments"
  ADD COLUMN "fee_amount" DECIMAL(10, 2),
  ADD COLUMN "fee_currency" TEXT NOT NULL DEFAULT 'PKR',
  ADD COLUMN "fee_band" "FeeBand",
  ADD COLUMN "cancelled_by_user_id" UUID,
  ADD COLUMN "cancel_reason" TEXT,
  ADD COLUMN "cancelled_at" TIMESTAMPTZ(6),
  ADD COLUMN "completed_at" TIMESTAMPTZ(6);

ALTER TABLE "appointments"
  ADD CONSTRAINT "appointments_cancelled_by_user_id_fkey"
  FOREIGN KEY ("cancelled_by_user_id") REFERENCES "users"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE INDEX "appointments_cancelled_by_user_id_idx" ON "appointments"("cancelled_by_user_id");

-- 5. Ensure at most one encounter per completed appointment
CREATE UNIQUE INDEX "encounters_appointment_id_uidx"
  ON "encounters"("appointment_id")
  WHERE "appointment_id" IS NOT NULL;

-- 6. Extend appointments RLS policies to permit assigned practitioner context (app_practitioner_id()) and admin/system
DROP POLICY IF EXISTS "appointments_select_policy" ON "appointments";
CREATE POLICY "appointments_select_policy" ON "appointments" FOR SELECT USING (
  "organization_id" = app_org_id()
  OR "patient_id" = app_patient_id()
  OR "patient_id" = ANY(app_authorized_patient_ids())
  OR EXISTS (
    SELECT 1 FROM "practitioner_roles" pr
    WHERE pr."id" = "appointments"."practitioner_role_id"
      AND pr."practitioner_id" = app_practitioner_id()
  )
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

DROP POLICY IF EXISTS "appointments_insert_policy" ON "appointments";
CREATE POLICY "appointments_insert_policy" ON "appointments" FOR INSERT WITH CHECK (
  "organization_id" = app_org_id()
  OR "patient_id" = app_patient_id()
  OR EXISTS (
    SELECT 1 FROM "practitioner_roles" pr
    WHERE pr."id" = "appointments"."practitioner_role_id"
      AND pr."practitioner_id" = app_practitioner_id()
  )
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

DROP POLICY IF EXISTS "appointments_update_policy" ON "appointments";
CREATE POLICY "appointments_update_policy" ON "appointments" FOR UPDATE USING (
  "organization_id" = app_org_id()
  OR "patient_id" = app_patient_id()
  OR EXISTS (
    SELECT 1 FROM "practitioner_roles" pr
    WHERE pr."id" = "appointments"."practitioner_role_id"
      AND pr."practitioner_id" = app_practitioner_id()
  )
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
) WITH CHECK (
  "organization_id" = app_org_id()
  OR "patient_id" = app_patient_id()
  OR EXISTS (
    SELECT 1 FROM "practitioner_roles" pr
    WHERE pr."id" = "appointments"."practitioner_role_id"
      AND pr."practitioner_id" = app_practitioner_id()
  )
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

DROP POLICY IF EXISTS "appointments_delete_policy" ON "appointments";
CREATE POLICY "appointments_delete_policy" ON "appointments" FOR DELETE USING (
  "organization_id" = app_org_id()
  OR "patient_id" = app_patient_id()
  OR EXISTS (
    SELECT 1 FROM "practitioner_roles" pr
    WHERE pr."id" = "appointments"."practitioner_role_id"
      AND pr."practitioner_id" = app_practitioner_id()
  )
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

-- 7. Enable fail-closed RLS on availability_slots
ALTER TABLE "availability_slots" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "availability_slots" FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "availability_slots_select_policy" ON "availability_slots";
CREATE POLICY "availability_slots_select_policy" ON "availability_slots" FOR SELECT USING (
  "organization_id" = app_org_id()
  OR EXISTS (
    SELECT 1 FROM "practitioner_roles" pr
    WHERE pr."id" = "availability_slots"."practitioner_role_id"
      AND pr."practitioner_id" = app_practitioner_id()
  )
  OR EXISTS (
    SELECT 1 FROM "appointments" a
    WHERE a."slot_id" = "availability_slots"."id"
      AND a."patient_id" = app_patient_id()
  )
  OR ("is_booked" = false AND app_patient_id() IS NOT NULL)
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

DROP POLICY IF EXISTS "availability_slots_insert_policy" ON "availability_slots";
CREATE POLICY "availability_slots_insert_policy" ON "availability_slots" FOR INSERT WITH CHECK (
  "organization_id" = app_org_id()
  OR EXISTS (
    SELECT 1 FROM "practitioner_roles" pr
    WHERE pr."id" = "availability_slots"."practitioner_role_id"
      AND pr."practitioner_id" = app_practitioner_id()
  )
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

DROP POLICY IF EXISTS "availability_slots_update_policy" ON "availability_slots";
CREATE POLICY "availability_slots_update_policy" ON "availability_slots" FOR UPDATE USING (
  "organization_id" = app_org_id()
  OR EXISTS (
    SELECT 1 FROM "practitioner_roles" pr
    WHERE pr."id" = "availability_slots"."practitioner_role_id"
      AND pr."practitioner_id" = app_practitioner_id()
  )
  OR app_patient_id() IS NOT NULL
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
) WITH CHECK (
  "organization_id" = app_org_id()
  OR EXISTS (
    SELECT 1 FROM "practitioner_roles" pr
    WHERE pr."id" = "availability_slots"."practitioner_role_id"
      AND pr."practitioner_id" = app_practitioner_id()
  )
  OR app_patient_id() IS NOT NULL
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

DROP POLICY IF EXISTS "availability_slots_delete_policy" ON "availability_slots";
CREATE POLICY "availability_slots_delete_policy" ON "availability_slots" FOR DELETE USING (
  "organization_id" = app_org_id()
  OR EXISTS (
    SELECT 1 FROM "practitioner_roles" pr
    WHERE pr."id" = "availability_slots"."practitioner_role_id"
      AND pr."practitioner_id" = app_practitioner_id()
  )
  OR app_identity_correction()
  OR app_is_admin()
  OR app_is_system()
);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'healthdastaan_app') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE "availability_slots" TO "healthdastaan_app";
  END IF;
END
$$;
