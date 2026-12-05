# HealthDastaan Backend - Deployment Architecture & CI/CD Pipelines

This document outlines the deployment topology, container architecture, reverse proxy routing, CI/CD automated pipelines, and operational readiness guidelines for HealthDastaan.

---

## 1. Infrastructure Topology

```
                       Internet
                          │
                   [HTTPS : 443]
                          │
                          ▼
            ┌───────────────────────────┐
            │   Nginx Reverse Proxy     │
            │ (TLS Termination / Certs) │
            └─────────────┬─────────────┘
                          │
       ┌──────────────────┴──────────────────┐
       ▼                                     ▼
api.healthdastaan.com              staging.healthdastaan.com
(Production Instance)                 (Staging Instance)
       │                                     │
       ▼                                     ▼
 ┌───────────────┐                     ┌───────────────┐
 │ NestJS API    │                     │ NestJS API    │
 │ (Port 3000)   │                     │ (Port 3000)   │
 └───────┬───────┘                     └───────┬───────┘
         │                                     │
         ├───────────────────┬─────────────────┤
         ▼                   ▼                 ▼
 ┌───────────────┐   ┌───────────────┐ ┌───────────────┐
 │  PostgreSQL   │   │ MinIO Storage │ │  AI Service   │
 │ (pgvector 16) │   │ (Docs Bucket) │ │ (FastAPI 3.12)│
 └───────────────┘   └───────────────┘ └───────────────┘
                                       (PRIVATE NETWORK)
```

---

## 2. Domain & Ecosystem Routing

| Domain / Client | Target / Role | Target Users | Description |
|---|---|---|---|
| `admin.healthdastaan.com` | Internal Platform Admin Web Portal | **HealthDastaan Platform Admins ONLY** (Super Admin, Compliance, Support) | Internal platform administration, organization approvals, global user management, system audit trails, feature flags. |
| `healthdastaan.com` | Healthcare Web Portal | **Doctors & Organizations** (Hospitals, Clinics, Labs, Admins & Staff) | Hospital facility management, staff invitations, OAuth2 API client provisioning, desktop clinical consultations & EHR. |
| `healthdastaanmobileapp` | Flutter Mobile Application (iOS & Android) | **Both Patients and Doctors** | Patient PHR sovereignty, vitals tracking, file uploads, dynamic consent management; Doctor mobile clinical record review. |
| `api.healthdastaan.com` | `backend:3000` | **Universal (All Clients & Services)** | Central NestJS Monolith backend serving all portals, mobile apps, and API clients with strict 4-tier & RLS isolation. |
| `staging.healthdastaan.com` | `backend_staging:3000` | Staging / QA Environment | Staging NestJS Monolith |
| `fhir.healthdastaan.com` | Central HAPI FHIR R4 Server | HL7 FHIR Standard Interoperability | Central FHIR R4 interoperability server bridge |
| *Internal Network* | `ai-service:8000` | **Private Only** | Python FastAPI AI service; no public routes |
| *Internal Network* | `postgres:5432` | **Private Only** | Primary PostgreSQL with pgvector & pgcrypto |
| *Internal Network* | `minio:9000` | Private / Signed URLs | Object storage for medical files |

---

## 3. Automated CI/CD Pipelines

The repository features 8 dedicated GitHub Actions workflows located in `.github/workflows/`:

```
.github/workflows/
├── backend-ci.yml        # Full Backend CI: Linting, Unit Tests, Migrations, DB Seeding, Build, E2E Integration
├── ai-service-ci.yml     # AI Microservice CI: Ruff Linter & Pytest suite
├── docker-build.yml      # Multi-stage Docker build check for Backend and AI Service
├── deploy.yml            # Continuous Deployment: Quality gates, GHCR image publishing, automated deploy trigger
├── codeql.yml            # CodeQL Static Application Security Testing (SAST) for JS/TS & Python
├── secret-scan.yml       # Gitleaks automated secret leak scanning
├── dependency-audit.yml  # Vulnerability auditing (npm audit & pip-audit)
└── container-scan.yml    # Trivy container image vulnerability scanner
```

### 3.1 Continuous Integration (CI) — `backend-ci.yml`
Runs automatically on every `push` and `pull_request` on all branches:
1. **PostgreSQL Service Container**: Spins up `pgvector/pgvector:pg16` with healthcheck on port `5432`.
2. **Dependencies**: Executes `npm ci` with lockfile verification.
3. **Prisma Generation**: Executes `npx prisma generate`.
4. **Code Quality**: Runs `npm run lint` (`eslint`).
5. **Unit Tests**: Runs `npm test` (`jest`) across 19 test suites and 135 unit tests.
6. **Schema Migrations**: Runs `npx prisma migrate deploy` applying all 8 migrations.
7. **Database Seeding**: Runs `npx prisma db seed` for foundational system organizations, super admin, and feature flags.
8. **TypeScript Build**: Compiles project via `npm run build` (`nest build`).
9. **E2E Integration Tests**: Executes `npm run test:e2e` covering clinical PHR endpoints, RLS isolation, consent gating, auth, and health checks.

### 3.2 AI Service CI — `ai-service-ci.yml`
Runs on every `push` and `pull_request`:
1. **Python Setup**: Provisions Python 3.12 with pip cache.
2. **Dependencies**: Installs `requirements.txt`.
3. **Linting**: Runs `ruff check ai-service`.
4. **Testing**: Runs `pytest ai-service/tests` with `PYTHONPATH: ai-service`.

### 3.3 Container Build Check — `docker-build.yml`
Runs on all branches to verify buildability:
1. Builds backend multi-stage production image (`Dockerfile`).
2. Builds AI service production image (`ai-service/Dockerfile`).

### 3.4 Continuous Deployment (CD) — `deploy.yml`
Runs on merges to `main` or release tags (`v*`):
1. **Verification**: Executes full test suite and build verification.
2. **Container Registry Publishing**:
   - Logs into GitHub Container Registry (`ghcr.io`).
   - Builds production multi-stage Docker image with layer caching (`type=gha`).
   - Tags as `ghcr.io/<org>/healthdastaan-backend:latest`, `sha-<short_sha>`, and semantic versions (`v*`).
   - Pushes image to GHCR.
3. **Deployment Trigger**:
   - If `DEPLOY_WEBHOOK_URL` secret is configured, triggers automated zero-downtime container pull and restart on the deployment host.

### 3.5 Security Automation
- **`codeql.yml`**: Scheduled weekly and on PRs for deep code analysis.
- **`secret-scan.yml`**: Gitleaks scanner running on all PRs and pushes to block credential commits.
- **`dependency-audit.yml`**: Validates zero critical vulnerabilities via `npm audit --audit-level=critical` and `pip-audit`.
- **`container-scan.yml`**: Scans production container images with Aqua Security Trivy for OS and package CVEs.

---

## 4. Multi-Stage Production Dockerfile

The backend uses a 3-stage minimal Dockerfile:

1. **Stage 1 (`deps`)**: Installs dependencies via `npm ci`.
2. **Stage 2 (`build`)**: Runs `npx prisma generate`, compiles TypeScript (`npm run build`), and prunes devDependencies.
3. **Stage 3 (`runtime`)**:
   - Minimal Alpine image with Node.js 22 and OpenSSL.
   - Non-root execution using system user `node:node`.
   - Built-in container healthcheck: `curl -f http://localhost:3000/v1/health || exit 1`.
   - Automated startup migration: `npx prisma migrate deploy && node dist/main`.

---

## 5. Deployment Commands & Playbook

### First-Time Deployment on Host Server

1. **Clone repository and configure environment variables**:
   ```bash
   git clone https://github.com/<org>/healthdastaanbackend.git /opt/healthdastaan
   cd /opt/healthdastaan
   cp .env.example .env
   # Edit .env with production credentials and secrets
   nano .env
   ```

2. **Launch all services using Docker Compose**:
   ```bash
   docker compose up -d
   ```

3. **Verify running containers**:
   ```bash
   docker compose ps
   ```

4. **Verify application healthcheck**:
   ```bash
   curl http://localhost:3000/v1/health
   # Expected: {"status":"ok","version":"1.0.0","db":"ok",...}
   ```

### Rolling Update (Pulling latest image)

```bash
# Pull updated images from GHCR
docker compose pull backend

# Restart backend container without service interruption
docker compose up -d --no-deps backend
```

---

## 6. Production Readiness Checklist

- [x] **Zero TypeScript Errors**: `npm run build` exits 0 with strict compiler checks.
- [x] **Lint & Format Cleanliness**: `npm run lint` and `npm run format` exit 0 without warnings across all files.
- [x] **Full Unit Test Coverage**: `npm test` passes all 19 test suites and 135 unit tests.
- [x] **E2E Integration Verified**: `npm run test:e2e` passes across authentication, clinical PHR endpoints, multi-tenant RLS, consent granting and withdrawal, access logging, and immutability checks.
- [x] **Row-Level Security (RLS) Hardening**: RLS enabled and forced across `consents`, `audit_log`, and clinical tables with session-variable scoping (`app.current_patient_id`, `app.current_practitioner_id`, `app.authorized_patient_ids`).
- [x] **Consent-Gated Clinical Data Access (ADR-023)**: `PhrService` gates all clinical reads via `ConsentService.hasActiveConsent()`, returning `403 Forbidden` if active consent is missing.
- [x] **Audit Log Immutability & Fail-Closed Logging**: Database triggers (`audit_log_prevent_mutation`) block all `UPDATE` and `DELETE` queries; transactional audit writes are atomic and fail-closed.
- [x] **Rate Limiting & Abuse Prevention**: Multi-tier rate limiting via `@nestjs/throttler` (global 100 req/min, login 5 req/min, consent mutation 10 req/min).
- [x] **Automated Background Maintenance**: `ConsentExpirationTask` hourly cron transitions stale active consents to `expired` with full audit logs.
- [x] **Healthcare Organization Management & Machine OAuth2**: Hospital/Clinic registration, platform verification, multi-tenant memberships, and client credentials grant for FHIR/EHR.
- [x] **Administrative System & Feature Flags**: Multi-admin role hierarchy, instant kill-switch guards, append-only audit logging.
- [x] **Idempotent Super Admin Bootstrap**: `npm run prisma:seed` securely initializes foundational master administrator, system organizations, and default feature flags.
- [x] **Secrets Isolation**: `.env` is excluded in `.gitignore` and `.dockerignore`.
- [x] **Non-Root Runtime**: Docker container executes as unprivileged user `node`.
- [x] **Prisma Production Parity**: `prisma` CLI included in production dependencies for safe `prisma migrate deploy` on startup.
- [x] **Health Check Endpoint**: `/v1/health` verifies database connection and subsystem status.
- [x] **Container Health Monitoring**: Docker `HEALTHCHECK` configured with 30s interval.
- [x] **8 Automated CI/CD Pipelines**: Automated checks configured in `.github/workflows/` (Backend CI, AI Service CI, Docker Build, Deploy, CodeQL SAST, Gitleaks, Dependency Audit, and Trivy Container Scan).
