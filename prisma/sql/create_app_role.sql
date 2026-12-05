-- ==============================================================================
-- HealthDastaan Application Runtime Role
-- File: prisma/sql/create_app_role.sql (NOT A MIGRATION)
--
-- PURPOSE:
-- Creates the unprivileged application database user 'healthdastaan_app' with
-- NOBYPASSRLS. Neon and standard superusers have BYPASSRLS by default, which
-- disables Row-Level Security. Running the NestJS application under this role
-- guarantees that PostgreSQL Row-Level Security policies are strictly enforced.
--
-- USAGE:
-- 1. Replace 'REPLACE_WITH_SECURE_PASSWORD' below with a strong random secret.
-- 2. Run this script as the database administrator (e.g. neondb_owner).
-- 3. Set DATABASE_URL_APP to use this user:
--    postgresql://healthdastaan_app:<password>@<host>/<database>?sslmode=require
-- ==============================================================================

-- 1. Create role if not exists
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'healthdastaan_app') THEN
    CREATE ROLE healthdastaan_app WITH
      LOGIN
      NOSUPERUSER
      INHERIT
      NOCREATEDB
      NOCREATEROLE
      NOREPLICATION
      NOBYPASSRLS
      PASSWORD 'REPLACE_WITH_SECURE_PASSWORD';
  ELSE
    ALTER ROLE healthdastaan_app WITH
      NOSUPERUSER
      NOBYPASSRLS
      PASSWORD 'REPLACE_WITH_SECURE_PASSWORD';
  END IF;
END;
$$;

-- 2. Schema USAGE grant
GRANT USAGE ON SCHEMA public TO healthdastaan_app;

-- 3. Standard table permissions: SELECT, INSERT, UPDATE, DELETE on all domain tables
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO healthdastaan_app;

-- 4. Restrict append-only tables to INSERT and SELECT only (no UPDATE, no DELETE)
REVOKE UPDATE, DELETE ON "audit_log" FROM healthdastaan_app;
REVOKE UPDATE, DELETE ON "patient_merge_history" FROM healthdastaan_app;

-- 5. Sequence permissions
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO healthdastaan_app;

-- 6. Future table defaults
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO healthdastaan_app;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO healthdastaan_app;
