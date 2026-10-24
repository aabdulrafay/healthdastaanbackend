# Architecture & Technical Decision Records (ADR)

This document tracks all foundational architecture and engineering decisions for the HealthDastaan backend.

---

## ADR-001: Package Manager Selection
- **Status**: Accepted
- **Context**: The project specification requires choosing either `pnpm` or `npm` and keeping it consistent across all configurations, Dockerfiles, and CI scripts.
- **Decision**: Selected `npm` as the canonical package manager.
- **Consequences**: Consistent across local development machines, Docker multi-stage builds, and GitHub Actions without requiring extra package manager installations or bootstrapping.

---

## ADR-002: Modular Monolith Layering & Inter-Module Communication
- **Status**: Accepted
- **Context**: HealthDastaan is a modular monolith comprising auth, phr, consent, appointments, mental-health, and notifications.
- **Decision**: Enforced a strict 4-tier layer within each module:
  1. Guards / Interceptors
  2. Controllers (request validation only)
  3. Services (business logic)
  4. Repositories (Prisma ORM only)
  Modules call other modules exclusively via exported domain Services, never through each other's database tables or repositories.
- **Consequences**: Guarantees boundary isolation and prevents tight coupling, allowing any module to be separated into a microservice in the future if required.

---

## ADR-003: Environment Variable Validation via Zod
- **Status**: Accepted
- **Context**: The application must refuse to start if any required environment variable is missing, without hardcoded fallback secrets.
- **Decision**: Used `zod` inside `@nestjs/config` validation function `validateEnv(config)`.
- **Consequences**: Full compile-time and runtime type safety; failed starts provide descriptive error messages indicating the missing or malformed keys.

---

## ADR-004: Unified Error Response Contract
- **Status**: Accepted
- **Context**: Frontends (Flutter and Next.js) require a single predictable error envelope for all HTTP errors.
- **Decision**: Implemented `GlobalExceptionFilter` returning:
  ```json
  {
    "statusCode": 404,
    "errorCode": "NOT_FOUND",
    "message": "Resource not found",
    "requestId": "123e4567-e89b-12d3-a456-426614174000"
  }
  ```
- **Consequences**: Eliminates discrepancies between built-in NestJS exceptions, Prisma errors, and custom exceptions.

---

## ADR-005: Global Versioning and Swagger Path
- **Status**: Accepted
- **Context**: Requirement specifies global prefix `/v1` using URI versioning and Swagger OpenAPI documentation served at `/v1/docs`.
- **Decision**: Configured `app.setGlobalPrefix('v1')` and mounted Swagger at `v1/docs`.
- **Consequences**: Endpoints are structured cleanly under `/v1/*`, and Swagger UI is accessible at `/v1/docs` (with OpenAPI JSON at `/v1/docs-json`).

---

## ADR-006: AI Service Network Isolation
- **Status**: Accepted
- **Context**: The Python FastAPI AI service performs sensitive crisis check, intake, and RAG recommendation tasks.
- **Decision**: The `ai-service` container is attached to `healthdastaan-net` without exposing ports on the host in `docker-compose.yml`. Clients can only interact with NestJS.
- **Consequences**: Enhances defense in depth; external access to AI models is strictly mediated by the NestJS backend.

---

## ADR-007: Database Extensions & RLS
- **Status**: Accepted
- **Context**: AI recommendation and secure hashing require `vector` (pgvector) and `pgcrypto`.
- **Decision**: Initial migration exclusively enables `vector` and `pgcrypto`. All future patient data tables must include `organization_id` and `patient_id` composite keys.
- **Consequences**: Clean separation between database capability bootstrapping and domain schema definition.
