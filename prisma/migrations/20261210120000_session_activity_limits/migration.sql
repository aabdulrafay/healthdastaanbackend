BEGIN;

ALTER TABLE "refresh_tokens"
  ADD COLUMN "last_activity_at" TIMESTAMPTZ(6),
  ADD COLUMN "session_created_at" TIMESTAMPTZ(6),
  ADD COLUMN "session_portal" TEXT,
  ADD COLUMN "session_expiry_code" TEXT;

-- Legacy refresh rows recorded rotation time, but no qualifying request activity.
WITH live_families AS (
  SELECT DISTINCT "user_id", "family_id"
  FROM "refresh_tokens"
  WHERE "revoked_at" IS NULL AND "expires_at" > CURRENT_TIMESTAMP
), family_start AS (
  SELECT h."user_id", h."family_id", MIN(h."created_at") AS started_at
  FROM "refresh_tokens" h
  JOIN live_families f USING ("user_id", "family_id")
  GROUP BY h."user_id", h."family_id"
)
UPDATE "refresh_tokens" t
SET "session_created_at" = f.started_at,
    "last_activity_at" = f.started_at,
    "session_portal" = CASE u."role"
      WHEN 'admin' THEN 'admin'
      WHEN 'practitioner' THEN 'doctor'
      WHEN 'org_staff' THEN 'org'
      ELSE NULL
    END
FROM family_start f
JOIN "users" u ON u."id" = f."user_id"
WHERE t."user_id" = f."user_id" AND t."family_id" = f."family_id"
  AND t."revoked_at" IS NULL AND t."expires_at" > CURRENT_TIMESTAMP;

COMMIT;
