# Operations Runbook

> **Status:** Current · **Last updated:** 2026-12-07 · **Owner:** Abdul Rafay · **Source of truth for:** `NOBYPASSRLS` database role setup, Prisma migrate/seed procedures, isolated test-branch safety, FHIR outbox recovery, and Super Admin TOTP MFA enrollment

---

## 1. Provisioning the `NOBYPASSRLS` Runtime Role (`healthdastaan_app`)

Database superusers (`postgres`, `neondb_owner`) possess `BYPASSRLS`, which disables Row-Level Security. Before running the backend against any Neon or PostgreSQL instance:

1. Copy [prisma/sql/create_app_role.sql](../../prisma/sql/create_app_role.sql) or edit the password placeholder in a temporary non-committed copy.
2. Execute it as the database administrator using the **unpooled** connection:
   ```bash
   psql "$DATABASE_URL_UNPOOLED" -f prisma/sql/create_app_role.sql
   ```
3. Verify the role has `rolbypassrls = false` and `rolsuper = false`:
   ```sql
   SELECT rolname, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = 'healthdastaan_app';
   ```
4. Set `DATABASE_URL_APP` to connect as `healthdastaan_app`.

---

## 2. Safe Migration & Seeding Procedures

- **Never run `prisma migrate reset` or `prisma db push` on shared, staging, or production databases.**
- Apply reviewed migrations and idempotent seeds using the administrator connection (`DATABASE_URL` / `DATABASE_URL_UNPOOLED`):
  ```bash
  npx prisma generate
  npx prisma migrate deploy
  npm run prisma:seed
  ```
- `prisma/seed.ts` idempotently creates/verifies the system organization (`SYSTEM_ORGANIZATION_ID`), demo hospital, default 9 `system_feature_flags`, and seeded Super Admin account.

---

## 3. Isolated Test Branch Safety

- Point local `.env` to a local Docker container (`docker compose up -d postgres minio`) or a dedicated Neon dev/test branch (such as `dev-stabilize`)—never production.
- Keep `EMAIL_API_KEY` empty during automated tests so `MailService` logs OTPs/emails without sending external mail.
- Never embed live database passwords, hostnames, or test admin credentials in documentation or committed files.

---

## 4. FHIR Sync Outbox (`fhir_sync_outbox`) Diagnostics & Recovery

`FhirService` polls `fhir_sync_outbox` every 15 seconds (when `NODE_ENV !== 'test'`) via `processOutboxBatch()`:
- Rows transition `pending` → `processing` → `synced` or `failed` (after `max_attempts = 5` retries with exponential backoff).
- **Check HAPI FHIR reachability**:
  - Public probe: `GET /v1/health/ready`
  - Admin probe: `GET /v1/fhir/health` (requires `admin` JWT)
- **Inspect stuck/failed outbox jobs** (via admin `psql` session):
  ```sql
  SELECT status, resource_type, COUNT(*), MAX(last_error)
  FROM fhir_sync_outbox
  GROUP BY status, resource_type;
  ```
- **Requeue failed outbox rows after HAPI outage recovery**:
  ```sql
  UPDATE fhir_sync_outbox
  SET status = 'pending', attempts = 0, next_attempt_at = CURRENT_TIMESTAMP, last_error = NULL
  WHERE status = 'failed';
  ```

---

## 5. Seeded Super Admin TOTP MFA Enrollment & Recovery (`S2-01`)

Platform administrators (`role = 'admin'` or possessing an `admin_profiles` row) **cannot** obtain session tokens from password login alone. All `/v1/admin/*` and `/v1/identity/*` routes require `mfaVerified = true` (`MfaVerifiedGuard`).

### Enrolling the Seeded Super Admin for the First Time

1. Sign in via the admin portal (`POST /v1/auth/login`) with the seeded Super Admin email, password, and `"portal": "admin"`. Because MFA is not enrolled yet, the API returns HTTP `200` with `{ "mfaRequired": true, "mfaToken": "<short-lived-jwt>", "enrolled": false }` and **no** `accessToken` or `refreshToken`.
2. Call `POST /v1/auth/mfa/setup` with `{ "mfaToken": "<short-lived-jwt>" }` (or `Authorization: Bearer <mfaToken>`). The response returns `{ "otpauthUri": "otpauth://totp/...", "manualEntryKey": "..." }`. Scan the QR / `otpauthUri` into an RFC 6238 TOTP authenticator app (6 digits, 30s period, SHA-1).
3. Submit the first 6-digit TOTP code to `POST /v1/auth/mfa/setup/verify` with `{ "mfaToken": "<short-lived-jwt>", "code": "123456" }`.
4. The server encrypts and saves `users.mfa_secret_encrypted` (AES-256-GCM), sets `mfa_enabled = true`, returns `accessToken` / `refreshToken` (with `mfaVerified = true`), and returns **10 single-use recovery codes** once (`recoveryCodes`). Store the recovery codes in an offline password vault.

### Subsequent Sign-Ins, Recovery Codes & Resetting Lost MFA

- **Normal sign-in**: `POST /v1/auth/login` returns `{ "mfaRequired": true, "mfaToken": "...", "enrolled": true }`. Complete sign-in via `POST /v1/auth/mfa/challenge` with `{ "mfaToken": "...", "code": "123456" }` (or `{ "mfaToken": "...", "recoveryCode": "XXXX-XXXX" }`).
- **Rotating recovery codes**: Call `POST /v1/auth/mfa/recovery-codes/regenerate` with a valid admin JWT (`mfaVerified = true`) and a fresh TOTP `{ "code": "123456" }`.
- **Lost authenticator recovery**: A `super_admin` may reset another admin's MFA via `POST /v1/admin/admins/:id/mfa/reset`, which disables `mfaEnabled`, deletes old recovery codes, revokes all active sessions for that admin, writes `ADMIN_MFA_RESET` to `audit_log`, and forces re-enrollment on next login.

---

## 6. Production RLS Startup Verification (`S2-08`)

When `NODE_ENV=production`:
- Startup (`PrismaService.onModuleInit`) refuses to boot if `DATABASE_URL_APP` is unset or if `pg_roles` reports `rolsuper = true` or `rolbypassrls = true` for `current_user`.
- `GET /v1/health/ready` reports `rls: { enforced, role, isSuperuser, bypassRls, appUrlConfigured }` and returns `503` in production if RLS is not enforced.

## AI service container security

The Python 3.12 slim Trixie image upgrades the installed OpenSSL and zstd runtime packages from Debian before installing Python dependencies. Verify changes in the blocking Trivy container workflow using the rebuilt AI service image.
