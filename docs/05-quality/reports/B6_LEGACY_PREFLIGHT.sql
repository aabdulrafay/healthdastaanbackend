-- Run only on the separately verified and approved Neon development branch.
-- Results identify rows to review. This file has no data or schema writes.
BEGIN READ ONLY;

-- Match the normalized authority and number expression in the B6 unique index.
SELECT
  COALESCE(NULLIF(UPPER(BTRIM(registration_authority)), ''), 'PMDC') AS authority,
  COUNT(*) AS duplicate_count,
  ARRAY_AGG(id ORDER BY id) AS practitioner_ids
FROM practitioners
GROUP BY 1, UPPER(BTRIM(registration_number))
HAVING COUNT(*) > 1;

SELECT id AS practitioner_id
FROM practitioners
WHERE COALESCE(NULLIF(UPPER(BTRIM(registration_authority)), ''), 'PMDC') = 'PMDC'
  AND registration_number !~ '^[0-9]{1,7}-[A-Z]{1,2}$'
ORDER BY id;

SELECT id AS practitioner_role_id
FROM practitioner_roles
WHERE (fee_amount IS NOT NULL AND
       (fee_amount < 0 OR fee_amount > 50000 OR fee_amount <> TRUNC(fee_amount)))
   OR (fee_night_amount IS NOT NULL AND
       (fee_night_amount < 0 OR fee_night_amount > 50000 OR fee_night_amount <> TRUNC(fee_night_amount)))
   OR fee_currency <> 'PKR'
ORDER BY id;

SELECT id AS patient_id
FROM patients
WHERE dob > CURRENT_DATE OR dob < CURRENT_DATE - INTERVAL '120 years'
ORDER BY id;

-- The B6 columns may be absent on the pre-migration schema. JSON field
-- projection yields NULL without needing to select a column that does not exist.
SELECT id AS practitioner_id
FROM practitioners AS p
WHERE (to_jsonb(p)->>'date_of_birth')::date > CURRENT_DATE
   OR (to_jsonb(p)->>'date_of_birth')::date < CURRENT_DATE - INTERVAL '120 years'
ORDER BY id;

SELECT id AS identifier_id, id_type::text AS identifier_type
FROM patient_identifiers AS i
WHERE id_type::text IN ('passport', 'foreign_national_id')
  AND COALESCE(to_jsonb(i)->>'issuing_country', '') !~ '^[A-Z]{2}$'
ORDER BY id;

SELECT helper AS missing_rls_helper
FROM (VALUES ('app_user_id()'), ('app_patient_id()'), ('app_practitioner_id()'), ('app_org_id()'),
             ('app_authorized_patient_ids()'), ('app_is_admin()'), ('app_is_system()')) AS expected(helper)
WHERE to_regprocedure(helper) IS NULL;

-- A missing row or either flag set to true requires review before rollout.
SELECT rolname, rolsuper, rolbypassrls
FROM pg_roles
WHERE rolname = 'healthdastaan_app';

ROLLBACK;
