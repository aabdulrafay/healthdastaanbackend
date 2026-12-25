-- G1, G2, G3: Additive schema changes for org staff roles, practitioner affiliations, departments, services, and front-desk clinic booking.
-- Recovery note: To roll back in an emergency, drop "department_id", "service_id", "booked_by_user_id" from "appointments", drop "department_id", "service_id" from "availability_slots", drop "department_id" from "practitioner_roles", drop "department_id", "invited_by_user_id", "invited_at", "deactivated_at" from "organization_members", and drop "organization_services" and "departments".

ALTER TYPE "OrgStaffRole" ADD VALUE IF NOT EXISTS 'front_desk';
ALTER TYPE "OrgStaffRole" ADD VALUE IF NOT EXISTS 'practitioner';

BEGIN;

CREATE TABLE IF NOT EXISTS "departments" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "name" TEXT NOT NULL,
  "code" TEXT,
  "description" TEXT,
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "departments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "departments_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "departments_org_active_idx" ON "departments"("organization_id", "is_active");

ALTER TABLE "departments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "departments" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "departments_select_policy" ON "departments";
CREATE POLICY "departments_select_policy" ON "departments"
  FOR SELECT USING (
    "organization_id" = ANY(COALESCE(NULLIF(current_setting('app.organization_ids', true), '')::uuid[], ARRAY[]::uuid[]))
    OR app_is_admin()
    OR app_is_system()
  );
DROP POLICY IF EXISTS "departments_write_policy" ON "departments";
CREATE POLICY "departments_write_policy" ON "departments"
  FOR ALL USING (
    "organization_id" = ANY(COALESCE(NULLIF(current_setting('app.organization_ids', true), '')::uuid[], ARRAY[]::uuid[]))
    OR app_is_admin()
    OR app_is_system()
  )
  WITH CHECK (
    "organization_id" = ANY(COALESCE(NULLIF(current_setting('app.organization_ids', true), '')::uuid[], ARRAY[]::uuid[]))
    OR app_is_admin()
    OR app_is_system()
  );

CREATE TABLE IF NOT EXISTS "organization_services" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organization_id" UUID NOT NULL,
  "department_id" UUID,
  "name" TEXT NOT NULL,
  "code" TEXT,
  "description" TEXT,
  "fee_amount" DECIMAL(10, 2),
  "fee_currency" TEXT NOT NULL DEFAULT 'PKR',
  "is_active" BOOLEAN NOT NULL DEFAULT true,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "organization_services_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "organization_services_organization_id_fkey"
    FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "organization_services_department_id_fkey"
    FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "organization_services_org_active_idx" ON "organization_services"("organization_id", "is_active");
CREATE INDEX IF NOT EXISTS "organization_services_dept_idx" ON "organization_services"("department_id");

ALTER TABLE "organization_services" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "organization_services" FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "organization_services_select_policy" ON "organization_services";
CREATE POLICY "organization_services_select_policy" ON "organization_services"
  FOR SELECT USING (
    "organization_id" = ANY(COALESCE(NULLIF(current_setting('app.organization_ids', true), '')::uuid[], ARRAY[]::uuid[]))
    OR app_is_admin()
    OR app_is_system()
  );
DROP POLICY IF EXISTS "organization_services_write_policy" ON "organization_services";
CREATE POLICY "organization_services_write_policy" ON "organization_services"
  FOR ALL USING (
    "organization_id" = ANY(COALESCE(NULLIF(current_setting('app.organization_ids', true), '')::uuid[], ARRAY[]::uuid[]))
    OR app_is_admin()
    OR app_is_system()
  )
  WITH CHECK (
    "organization_id" = ANY(COALESCE(NULLIF(current_setting('app.organization_ids', true), '')::uuid[], ARRAY[]::uuid[]))
    OR app_is_admin()
    OR app_is_system()
  );

ALTER TABLE "organization_members"
  ADD COLUMN IF NOT EXISTS "department_id" UUID,
  ADD COLUMN IF NOT EXISTS "invited_by_user_id" UUID,
  ADD COLUMN IF NOT EXISTS "invited_at" TIMESTAMPTZ(6),
  ADD COLUMN IF NOT EXISTS "deactivated_at" TIMESTAMPTZ(6);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'organization_members_department_id_fkey') THEN
    ALTER TABLE "organization_members"
      ADD CONSTRAINT "organization_members_department_id_fkey"
      FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS "organization_members_dept_idx" ON "organization_members"("department_id");

ALTER TABLE "practitioner_roles"
  ADD COLUMN IF NOT EXISTS "department_id" UUID;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'practitioner_roles_department_id_fkey') THEN
    ALTER TABLE "practitioner_roles"
      ADD CONSTRAINT "practitioner_roles_department_id_fkey"
      FOREIGN KEY ("department_id") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS "practitioner_roles_dept_idx" ON "practitioner_roles"("department_id");

ALTER TABLE "availability_slots"
  ADD COLUMN IF NOT EXISTS "department_id" UUID,
  ADD COLUMN IF NOT EXISTS "service_id" UUID;
CREATE INDEX IF NOT EXISTS "availability_slots_dept_idx" ON "availability_slots"("department_id");

ALTER TABLE "appointments"
  ADD COLUMN IF NOT EXISTS "department_id" UUID,
  ADD COLUMN IF NOT EXISTS "service_id" UUID,
  ADD COLUMN IF NOT EXISTS "booked_by_user_id" UUID;
CREATE INDEX IF NOT EXISTS "appointments_dept_idx" ON "appointments"("department_id");

COMMIT;
