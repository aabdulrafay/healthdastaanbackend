# Environment Configuration Reference

> **Status:** Partial · **Last updated:** 2026-12-12 · **Owner:** Abdul Rafay · **Source of truth for:** Required and optional environment variables from `.env.example`, `src/config/env.validation.ts`, and `src/config/configuration.ts`

Startup enforces fail-fast Zod validation (`validateEnv()` in `src/config/env.validation.ts`). Missing required keys or key reuse (`CNIC_ENCRYPTION_KEY === CNIC_HMAC_SECRET`) prevents the application from booting.

> **Security Rule:** Never commit real credentials, API keys, or concrete Neon/R2 hostnames to documentation or git. Always use placeholders below.

---

## 1. Application & Runtime

| Variable | Required | Default | Description |
|---|---|---|---|
| `NODE_ENV` | No | `development` | `development`, `production`, or `test` (`test` disables R2 startup crash on dummy URLs and stops the 15s FHIR outbox timer) |
| `PORT` | No | `3000` | HTTP listen port |
| `APP_NAME` | No | `HealthDastaanBackend` | Service identifier |
| `APP_VERSION` | No | `1.0.0` | Application version |
| `ENABLE_SWAGGER` | No | `true` in non-prod; `false` in prod | Toggle Swagger in non-production only |
| `DEFAULT_LOCALE` | No | `en-PK` | Regional default locale |
| `DEFAULT_TIMEZONE` | No | `Asia/Karachi` | Default timezone |
| `RECORD_EDIT_WINDOW_HOURS` | No | `24` | Maximum age in hours for directly editing a patient-entered record; older changes require a reason and are recorded as amendments. |

---

## 2. Database (PostgreSQL / Neon)

| Variable | Required | Default | Description |
|---|---|---|---|
| `DATABASE_URL` | **Yes** | — | Pooled PostgreSQL URI (`postgresql://<user>:<pass>@<pooler-host>/<db>?sslmode=require`) |
| `DATABASE_URL_UNPOOLED` | Recommended | Falls back to `DATABASE_URL` | Direct unpooled URI for `prisma migrate deploy` and `psql` role setup |
| `DATABASE_URL_APP` | Recommended *(Prod required in `S2-08`)* | Falls back to `DATABASE_URL` | Runtime URI for unprivileged `healthdastaan_app` (`NOBYPASSRLS`) role so PostgreSQL RLS is enforced |

---

## 3. Cryptography, JWT & Rate Limiting

| Variable | Required | Default | Description |
|---|---|---|---|
| `JWT_ACCESS_SECRET` | **Yes** (min 16 chars) | — | HS256 signing secret for access tokens |
| `JWT_ACCESS_EXPIRATION` | No | `15m` | Access token TTL |
| `JWT_REFRESH_SECRET` | **Yes** (min 16 chars) | — | Signing secret for refresh tokens |
| `JWT_REFRESH_EXPIRATION` | No | `7d` | Refresh token TTL |
| `CNIC_HMAC_SECRET` | **Yes** (min 16 chars) | — | Keyed HMAC-SHA256 secret for `patient_identifiers.lookup_hash` (must differ from `CNIC_ENCRYPTION_KEY`) |
| `CNIC_ENCRYPTION_KEY` | **Yes** (exactly 32 bytes UTF-8 or 64 hex chars) | — | AES-256-GCM encryption key for `patient_identifiers.value` and `pending_registrations` |
| `EMAIL_API_URL` | No | `https://api.resend.com/emails` | Trusted outbound mail provider URL. Redirects are refused. |
| `CORS_ALLOWED_ORIGINS` | No | Empty | Comma-separated exact HTTP(S) origins for web, admin and approved local browser clients |
| `THROTTLE_TTL` | No | `60` | Rate-limit window in seconds |
| `THROTTLE_LIMIT` | No | `100` | Max requests per IP per window (stricter overrides on auth/consent routes) |

---

## 4. Object Storage (Cloudflare R2 / MinIO S3)

| Variable | Required | Default | Description |
|---|---|---|---|
| `S3_ENDPOINT` / `MINIO_ENDPOINT` | Env-dependent | `localhost` | S3-compatible endpoint (`https://<account-id>.r2.cloudflarestorage.com` or `minio` in Docker) |
| `S3_REGION` | No | `auto` | S3 storage region |
| `S3_BUCKET_NAME` / `MINIO_BUCKET_NAME` | No | `healthdastaan-docs` | Bucket for clinical documents & credentials |
| `S3_ACCESS_KEY_ID` / `MINIO_ROOT_USER` | Env-dependent | `''` | S3 access key |
| `S3_SECRET_ACCESS_KEY` / `MINIO_ROOT_PASSWORD` | Env-dependent | `''` | S3 secret key |
| `S3_USE_SSL` / `MINIO_USE_SSL` | No | `true` (`S3`) / `false` (`MINIO`) | Enable HTTPS for object storage |

---

## 5. External Integrations (HAPI FHIR, Resend Email, AI Service)

| Variable | Required | Default | Description |
|---|---|---|---|
| `HAPI_FHIR_BASE_URL` | No | `https://fhir.healthdastaan.com` | Backend-only HAPI FHIR R4 base URL |
| `HAPI_FHIR_USERNAME` | No | — | Basic auth username for HAPI FHIR |
| `HAPI_FHIR_PASSWORD` | No | — | Basic auth password for HAPI FHIR |
| `HAPI_FHIR_API_KEY` | No | — | Optional API key header for HAPI FHIR |
| `EMAIL_API_KEY` | No | — | Resend API key. **Omit or leave empty** in dev/test to run `MailService` in simulation/log mode |
| `EMAIL_FROM` | No | `HealthDastaan <noreply@healthdastaan.com>` | Sender address for transactional emails |
| `FRONTEND_URL` | No | `https://healthdastaan.com` | Base portal URL linked inside transactional email templates |
| `SMS_PROVIDER_URL` | No | — | Optional SMS webhook endpoint for OTP delivery; omit to simulate SMS locally |
| `SMS_PROVIDER_API_KEY` | No | — | Optional Bearer token sent to `SMS_PROVIDER_URL` |
| `OTP_CONSOLE_ENABLED` | No | `false` | Temporary console OTP mode for testing until Gate G3 (`"true"` or `"false"`). Must be OFF (`false`) before real users |
| `OTP_CONSOLE_UNTIL` | No | — | Optional ISO cutoff date (e.g., `2026-12-31`). Set `OTP_CONSOLE_UNTIL` so console OTP mode is automatically treated as OFF after that date |
| `AI_SERVICE_URL` | **Yes** (valid URL) | — | Internal FastAPI service URL (e.g., `http://localhost:8000` or `http://ai-service:8000`) |
| `LLM_MODEL` | No | `llama3.2` | Configured LLM identifier for AI service |
| `EMBEDDING_MODEL` | No | `nomic-embed-text` | Configured embedding model identifier |
| `OLLAMA_BASE_URL` | No | `http://ollama:11434` | Internal Ollama endpoint |

---

## 6. Environment Profile Comparison

| Aspect | Local / Test | Staging / Dev Branch | Production *(Pre-Release)* |
|---|---|---|---|
| **Database** | Docker `pgvector:pg16` or Neon dev branch | Isolated Neon staging branch (`DATABASE_URL_APP`) | Dedicated Neon prod (`DATABASE_URL_APP` mandatory `NOBYPASSRLS`) |
| **Object Storage** | Local MinIO (`:9000`) | Isolated R2 test bucket | Dedicated R2 prod bucket |
| **Email (`EMAIL_API_KEY`)** | Empty (simulation mode) | Empty or sandbox domain | Verified Resend API key |
| **Console OTP (`OTP_CONSOLE_ENABLED` / `OTP_CONSOLE_UNTIL`)** | Optional (`false` by default) | Temporary `true` until Gate G3 with `OTP_CONSOLE_UNTIL` set | **Must be `false` (OFF)** before real users |
| **Swagger (`/v1/docs`)** | Enabled | Optional (`ENABLE_SWAGGER=false` recommended) | Disabled (`NODE_ENV=production`) |

### B2 session defaults

| Variable | Default | Effect |
|---|---:|---|
| `ADMIN_IDLE_TIMEOUT_MINUTES` | 15 | Administrator inactivity limit |
| `ADMIN_SESSION_MAX_HOURS` | 8 | Administrator session lifetime from its original sign-in |
| `PORTAL_IDLE_TIMEOUT_MINUTES` | 30 | Doctor and organization portal inactivity limit |

Each setting takes a positive integer. Apply reviewed session SQL to the confirmed Neon development branch before restarting the backend with session enforcement.

### B3 payment settings

| Variable | Default | Effect |
|---|---|---|
| `PAYMENT_PROVIDER` | `mock` | Only the mock provider is configured. Other values prevent startup. |
| `PAYMENT_HOLD_MINUTES` | `10` | A hold lasts the configured positive whole number of minutes and cannot extend beyond the appointment start. |
| `PAYMENT_WEBHOOK_SECRET` | Random per process | Supply a shared test secret of at least 32 characters if mock notifications must cross processes. Keep it in environment configuration. |

The in-process cleanup job runs every 15 seconds. It rechecks state after locking each candidate, so multiple workers can safely encounter the same hold.
