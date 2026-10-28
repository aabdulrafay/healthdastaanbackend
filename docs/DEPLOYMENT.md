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

## 2. Domain Routing

| Domain | Target | Access Level | Description |
|---|---|---|---|
| `api.healthdastaan.com` | `backend:3000` | Public (via Nginx HTTPS) | Production NestJS Monolith |
| `staging.healthdastaan.com` | `backend_staging:3000` | Public / VPN-restricted | Staging NestJS Monolith |
| *Internal Network* | `ai-service:8000` | **Private Only** | Python FastAPI AI service; no public routes |
| *Internal Network* | `postgres:5432` | **Private Only** | Primary PostgreSQL with pgvector & pgcrypto |
| *Internal Network* | `minio:9000` | Private / Signed URLs | Object storage for medical files |

---

## 3. Automated CI/CD Pipelines

The repository features two GitHub Actions workflows located in `.github/workflows/`:

```
.github/workflows/
├── ci.yml       # Continuous Integration: Linting, Unit Tests, Migrations, E2E Tests, Docker build verification
└── deploy.yml   # Continuous Deployment: Quality gates, GHCR image publishing, automated deploy trigger
```

### 3.1 Continuous Integration (CI) — `ci.yml`
Runs automatically on every `push` and `pull_request` on all branches:
1. **PostgreSQL Service Container**: Spins up `pgvector/pgvector:pg16` with healthcheck on port `5432`.
2. **Dependencies**: Executes `npm ci` with lockfile verification.
3. **Prisma Generation**: Executes `npx prisma generate`.
4. **Code Quality**: Runs `npm run lint` (`eslint`).
5. **Unit Tests**: Runs `npm test` (`jest`).
6. **Schema Migrations**: Runs `npx prisma migrate deploy` against the test database.
7. **TypeScript Build**: Compiles project via `nest build`.
8. **E2E Integration Tests**: Executes `npm run test:e2e` covering all auth endpoints and health checks.
9. **Python AI Service Checks**: Runs `ruff check` and `pytest` for `ai-service/`.
10. **Docker Build Checks**: Validates that multi-stage Docker builds complete successfully.

### 3.2 Continuous Deployment (CD) — `deploy.yml`
Runs on merges to `main` or release tags (`v*`):
1. **Verification**: Executes full test suite and build verification.
2. **Container Registry Publishing**:
   - Logs into GitHub Container Registry (`ghcr.io`).
   - Builds production multi-stage Docker image.
   - Tags as `ghcr.io/<org>/healthdastaan-backend:latest` and with commit SHA `sha-<short_sha>`.
   - Pushes image to GHCR.
3. **Deployment Trigger**:
   - If `DEPLOY_WEBHOOK_URL` secret is configured, triggers automated zero-downtime container pull and restart on the deployment host.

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

- [x] **Zero TypeScript Errors**: `npm run build` exits 0.
- [x] **Lint Cleanliness**: `npm run lint` exits 0 without warnings.
- [x] **Full Unit Test Coverage**: `npm test` passes all 13 test suites and 67 unit tests.
- [x] **E2E Integration Verified**: `npm run test:e2e` passes across authentication, admin RBAC, organization onboarding, OAuth2 client credentials, independent practitioner practice creation, user blocking, feature flags, and health checks.
- [x] **Healthcare Organization Management & Machine OAuth2**: Hospital/Clinic registration, platform verification, multi-tenant memberships, and client credentials grant for FHIR/EHR.
- [x] **Administrative System & Feature Flags**: Multi-admin role hierarchy, instant kill-switch guards, append-only audit logging.
- [x] **Idempotent Super Admin Bootstrap**: `npm run prisma:seed` securely initializes foundational master administrator.
- [x] **Secrets Isolation**: `.env` is excluded in `.gitignore` and `.dockerignore`.
- [x] **Non-Root Runtime**: Docker container executes as unprivileged user `node`.
- [x] **Prisma Production Parity**: `prisma` CLI included in production dependencies for safe `prisma migrate deploy` on startup.
- [x] **Health Check Endpoint**: `/v1/health` verifies database connection and subsystem status.
- [x] **Container Health Monitoring**: Docker `HEALTHCHECK` configured with 30s interval.
- [x] **CI Pipeline**: Automated checks configured in `.github/workflows/ci.yml`.
- [x] **CD Pipeline**: Automated build and publish configured in `.github/workflows/deploy.yml`.
