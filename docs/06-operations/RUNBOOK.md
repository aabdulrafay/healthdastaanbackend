# Operations Runbook

> **Status:** Current · **Last updated:** 2026-12-05 · **Owner:** Abdul Rafay · **Source of truth for:** `NOBYPASSRLS` database role setup, Prisma migrate/seed procedures, isolated test-branch safety, and FHIR outbox recovery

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

## 5. Planned Operational Procedures

- **Admin TOTP MFA Enrollment (`S2-01` / `S2-2`)**: **Planned (not implemented)** — once `POST /v1/auth/mfa/setup` and recovery-code endpoints land in `S2-2`, this runbook will document initial Super Admin TOTP enrollment and recovery-code rotation.
