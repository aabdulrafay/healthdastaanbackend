BEGIN;

ALTER TYPE "AppointmentStatus" ADD VALUE 'pending_payment';
CREATE TYPE "PaymentMethod" AS ENUM ('online_test', 'pay_at_clinic');
CREATE TYPE "PaymentStatus" AS ENUM ('pending', 'paid', 'failed', 'cancelled', 'refund_pending', 'refunded');

ALTER TABLE "appointments"
  ADD COLUMN "payment_status" "PaymentStatus",
  ADD COLUMN "payment_hold_until" TIMESTAMPTZ(6),
  ADD CONSTRAINT "appointments_payment_hold_check" CHECK (
    CASE WHEN "status"::text = 'pending_payment' THEN
      "payment_status" IS NOT DISTINCT FROM 'pending'::"PaymentStatus"
      AND "payment_hold_until" IS NOT NULL AND "payment_hold_until" <= "start_time"
      AND "slot_id" IS NOT NULL
    ELSE "payment_hold_until" IS NULL END
  );
CREATE INDEX "appointments_status_payment_hold_until_idx" ON "appointments" ("status", "payment_hold_until");
CREATE UNIQUE INDEX "appointments_single_payment_hold_idx" ON "appointments" ("slot_id")
  WHERE "payment_hold_until" IS NOT NULL;

CREATE TABLE "payments" (
  "id" UUID PRIMARY KEY,
  "appointment_id" UUID NOT NULL UNIQUE REFERENCES "appointments"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "patient_id" UUID NOT NULL REFERENCES "patients"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "amount_minor" INTEGER NOT NULL CHECK ("amount_minor" >= 0),
  "currency" TEXT NOT NULL DEFAULT 'PKR' CHECK ("currency" = 'PKR'),
  "method" "PaymentMethod" NOT NULL,
  "status" "PaymentStatus" NOT NULL,
  "provider" TEXT,
  "provider_reference" TEXT UNIQUE,
  "idempotency_key" TEXT NOT NULL UNIQUE,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(6) NOT NULL,
  "paid_at" TIMESTAMPTZ(6),
  CONSTRAINT "payments_method_reference_check" CHECK (
    (method = 'online_test' AND provider IS NOT DISTINCT FROM 'mock'
      AND provider_reference IS NOT DISTINCT FROM ('mock_' || appointment_id::text)
      AND idempotency_key LIKE 'online:%')
    OR (method = 'pay_at_clinic' AND provider IS NULL AND provider_reference IS NULL
      AND idempotency_key = 'clinic:' || appointment_id::text)
  ),
  CONSTRAINT "payments_paid_at_check" CHECK (
    (paid_at IS NOT NULL) = (status IN ('paid', 'refund_pending', 'refunded'))
  )
);

CREATE INDEX "payments_patient_id_idx" ON "payments" ("patient_id");
ALTER TABLE "payments" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "payments" FORCE ROW LEVEL SECURITY;

CREATE POLICY payments_read ON "payments" FOR SELECT USING (
  app_is_system()
  OR (patient_id = app_patient_id() AND EXISTS (
    SELECT 1 FROM "patients" p WHERE p.id = payments.patient_id AND p.user_id = app_user_id()
  ))
  OR (app_is_admin() AND EXISTS (
    SELECT 1 FROM "admin_profiles" ap JOIN "users" u ON u.id = ap.user_id
    WHERE ap.user_id = app_user_id() AND u.status = 'active' AND u.mfa_enabled
      AND (u.locked_until IS NULL OR u.locked_until <= CURRENT_TIMESTAMP)
      AND (ap.is_super_admin OR ap.roles && ARRAY['support_admin','compliance_admin','super_admin']::"AdminRole"[])
  ))
);
CREATE POLICY payments_create ON "payments" FOR INSERT WITH CHECK (
  patient_id = app_patient_id() AND status = 'pending' AND EXISTS (
    SELECT 1 FROM "appointments" a JOIN "patients" p ON p.id = a.patient_id
    WHERE a.id = payments.appointment_id AND a.patient_id = app_patient_id()
      AND p.user_id = app_user_id() AND a.payment_status = 'pending'
      AND a.fee_currency = payments.currency AND a.fee_amount * 100 = payments.amount_minor
      AND ((payments.method = 'online_test' AND a.status::text = 'pending_payment'
            AND a.payment_hold_until > clock_timestamp())
        OR (payments.method = 'pay_at_clinic' AND a.status = 'booked' AND a.payment_hold_until IS NULL))
  )
);
CREATE POLICY payments_update ON "payments" FOR UPDATE USING (app_is_system()) WITH CHECK (app_is_system());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'healthdastaan_app') THEN
    GRANT SELECT, INSERT, UPDATE ON TABLE "payments" TO "healthdastaan_app";
  END IF;
END
$$;

COMMIT;
