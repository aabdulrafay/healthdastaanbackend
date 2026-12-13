# Contributing to HealthDastaan Backend

> **Status:** Current · **Last updated:** 2026-12-05 · **Owner:** Abdul Rafay · **Source of truth for:** Backend architecture rules, database/security conventions, and PR workflow

Thank you for contributing to HealthDastaan. This repository follows a strict **Modular Monolith** architecture designed for Personal Health Record (HL7 FHIR R4) compliance, zero-trust enforcement, and testability.

---

## Architecture & Layering Rules

Every module in `src/modules/<module-name>` strictly adheres to a one-way dependency chain:

```text
Guards / Interceptors
        │
        ▼
   Controller       (HTTP handling, Swagger decorators & DTO validation ONLY)
        │
        ▼
     Service        (All domain & business rules, transactions, audit & outbox)
        │
        ▼
   Repository       (Prisma ORM & database queries ONLY)
```

### Strict Boundaries

1. **Guards & Interceptors**:
   - Handle authentication (`JwtAuthGuard`), role authorization (`RolesGuard`), feature flags (`FeatureFlagsGuard`), rate limiting (`ThrottlerGuard`), payload normalization, and log sanitization.
   - Do not contain domain business logic.
2. **Controllers**:
   - Accept DTOs validated via the global `ValidationPipe` (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`).
   - Delegate directly to domain services and return standard `ApiResponseDto` envelopes (or raw FHIR JSON under `/v1/fhir/*`).
   - Never inject repositories or query Prisma directly.
3. **Services**:
   - Contain business validation, state transitions, transactions, audit writes, and FHIR outbox enqueueing.
   - **Inter-module communication**: Modules communicate **only through exported services** (e.g., `SharedService` or `FhirService` calling `ConsentService`), never by importing another module's repository.
4. **Repositories**:
   - Encapsulate Prisma ORM queries via `PrismaService` and execute tenant/patient-scoped work within `prisma.withContext(ctx, tx => ...)` transactions so PostgreSQL Row-Level Security (RLS) session variables are set fail-closed.

---

## Database & Security Rules

1. **UUID Primary Keys**:
   - All models use UUID (`@id @default(uuid())` or `gen_random_uuid()`). Auto-incrementing integer IDs are not used.
2. **Multi-Tenancy & Patient Scoping (with `patients` Exception)**:
   - Clinical records, encounters, consents, and organization memberships carry `patient_id` and/or `organization_id` and are isolated by PostgreSQL RLS policies.
   - **Exception**: Self-registered patients in `patients` (and dependent records such as `patient_contacts`) do not require a non-null `organization_id`; `patients.created_by_organization_id` is nullable so self-registered patients are owned independently of any single clinic.
   - Runtime connections should use `DATABASE_URL_APP` (role `healthdastaan_app` with `NOBYPASSRLS` created via `prisma/sql/create_app_role.sql`).
3. **Every Schema Change Is a Migration**:
   - Alter `prisma/schema.prisma` and create a reviewed SQL migration with `npm run db:migrate` (`prisma migrate dev`).
   - Never run `prisma migrate reset` or `prisma db push` in shared or production pipelines.
4. **CNIC & PII Protection (`ADR-030` / `cnic-crypto.util.ts`)**:
   - National identity numbers (CNIC) must **never** be stored in plaintext or logged in application logs/error payloads.
   - Code stores **both**:
     - `lookupHash`: keyed HMAC-SHA256 digest (`CNIC_HMAC_SECRET`) for indexed equality lookup and duplicate detection; and
     - `encryptedValue`: authenticated AES-256-GCM ciphertext (`CNIC_ENCRYPTION_KEY`, unique 12-byte IV per encryption) for authorized masked retrieval.
5. **Synthetic Data Only**:
   - Never commit real patient records, real CNICs, or secrets in code, seed files, test fixtures, or documentation.

---

## Contract-First & Documentation Workflow

- All routes are mounted under `/v1` and documented with Swagger decorators so `npm run openapi:export` stays in sync with [docs/03-api/openapi.json](docs/03-api/openapi.json).
- Adding, changing, or removing an endpoint requires updating `docs/03-api/openapi.json`, [docs/03-api/API_CATALOGUE.md](docs/03-api/API_CATALOGUE.md), and the corresponding guide under `docs/03-api/guides/` in the same PR.
- `test/zero-trust.e2e-spec.ts` enforces zero drift between live NestJS routes, `docs/03-api/openapi.json`, and `docs/03-api/API_CATALOGUE.md`.
- See [AGENTS.md](AGENTS.md) and [docs/README.md](docs/README.md) for full engineering and documentation rules.

---

## Coding Standards & Git Workflow

- **Branches**: `feat/<feature>`, `fix/<issue>`, `docs/<topic>`, `chore/<description>`. Never force-push or push directly to `main`.
- **Git hooks**: Run `powershell -ExecutionPolicy Bypass -File scripts\setup-git-hooks.ps1` on Windows or `sh scripts/setup-git-hooks.sh` on Linux and macOS once per clone. It points this clone at the authorship hooks in `.githooks/` and checks that your Git email is allowed. See [Git authorship governance](docs/06-operations/GIT_GOVERNANCE.md).
- **Commits**: Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`).
- **Pre-PR Verification** (using isolated test services/database branches only):
  - `npm run lint` and `npm run format`
  - `npm test` (unit tests, including negative security/authorization cases)
  - `npm run build`
  - `npm run openapi:export` (verify no uncommitted OpenAPI drift)
  - `npm run test:e2e` (isolated test database; set `RUN_DB_TESTS=true` with `DATABASE_URL_APP` when verifying RLS)
