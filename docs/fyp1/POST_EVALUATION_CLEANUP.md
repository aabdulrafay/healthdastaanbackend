# Post-Evaluation Cleanup Checklist

1. **Synthetic Test Accounts (`test.*@healthdastaan.local`):**
   - Any temporary test users, practitioners, organizations, appointments, or API clients created under `@healthdastaan.local` during acceptance/viva verification can be removed after evaluation using a targeted cleanup script respecting `audit_log` `ON DELETE RESTRICT` constraints.
2. **Automated E2E Test Artifacts:**
   - `test/fyp1-r1-r7-security.e2e-spec.ts` cleans up its own `r1r7-*@healthdastaan.local` records in `afterAll` (leaving only immutable `audit_log` entries where FK `ON DELETE RESTRICT` applies).
3. **Production Environment Hardening Before Live Launch:**
   - Set `DATABASE_URL_APP` (a `NOBYPASSRLS` Postgres role) in the hosted backend environment so `GET /v1/health/ready` reports `rls.enforced: true`.
   - Confirm `HAPI_FHIR_BASE_URL` points to the live HAPI FHIR R4 service so `health/ready` reports `hapi: "ok"`.
   - Disable `OTP_CONSOLE_ENABLED` / remove `OTP_CONSOLE_UNTIL` in production.
