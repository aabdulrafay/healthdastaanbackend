# Contributing to HealthDastaan Backend

Thank you for contributing to HealthDastaan. This repository follows a strict **Modular Monolith** architecture designed for enterprise-grade Personal Health Records (FHIR R4) compliance, testability, and safety.

---

## Architecture & Layering Rules

Every module in `src/modules/<module-name>` strictly adheres to the following one-way dependency chain:

```
Guards / Interceptors
        │
        ▼
   Controller       (HTTP handling & request DTO validation ONLY)
        │
        ▼
    Service         (All domain & business rules, orchestrations)
        │
        ▼
   Repository       (Prisma ORM & database queries ONLY)
```

### Strict Architectural Boundaries:

1. **Guards & Interceptors**:
   - Handle authorization, authentication, tracing, and request transformation.
   - Do NOT contain business logic.

2. **Controllers**:
   - Accept input DTOs validated via `class-validator` / `ValidationPipe`.
   - Call domain services.
   - Return response DTOs or standard shapes.
   - **Never** inject repositories or query the database directly.

3. **Services**:
   - Contain all business validation, workflows, domain events, and state mutations.
   - Call their own module's repository for data access.
   - **Inter-module Communication**: Modules call each other **ONLY through services**, never through each other's repositories or database tables.
     - *Example*: `ConsentService` may inject and call `PhrService`, but `ConsentService` must **NEVER** import or use `PhrRepository` or query PHR database tables directly.

4. **Repositories**:
   - Encapsulate all Prisma ORM operations and database-specific querying.
   - No business logic or external service calls in repositories.

---

## Database Rules

All contributors must adhere to the core database rules:

1. **UUID Primary Keys**:
   - All models use UUID (`@id @default(uuid())` or `gen_random_uuid()`) as primary keys. Auto-incrementing integers are strictly forbidden.

2. **Multi-Tenancy & Patient Scoping**:
   - All patient-related tables must include `organization_id` and `patient_id` composite scoping.
   - Row-Level Security (RLS) policies by organization will be enforced upon introducing domain tables.

3. **Every Schema Change is a Migration**:
   - Schema alterations must go through `npm run db:migrate` (`prisma migrate dev`).
   - Never alter the database manually or use `prisma db push` in production pipelines.

4. **CNIC & PII Protection (HMAC Keyed Hash)**:
   - National identity numbers (CNIC) must **NEVER** be stored in plaintext.
   - CNIC values must only be stored as keyed HMAC hashes using `CNIC_HMAC_SECRET` (SHA-256 HMAC).

5. **Synthetic Data Only**:
   - No real patient data or personally identifiable information (PII) is ever permitted in the repository, seed files, test fixtures, or documentation.

---

## Coding Standards & Git Workflow

- **Branch Naming**: Feature branches follow `feat/<feature>`, fixes follow `fix/<issue>`, and chores follow `chore/<description>`.
- **Commit Messages**: Conventional commits (`feat:`, `fix:`, `chore:`, `docs:`, `refactor:`, `test:`).
- **Branch Protection**: Never force-push, and never push directly to `main`.
- **Formatting & Linting**: Run `npm run lint` and `npm run format` prior to committing.
- **Testing**: Ensure `npm test` and `npm run test:e2e` pass with clean runs before submitting a PR.
