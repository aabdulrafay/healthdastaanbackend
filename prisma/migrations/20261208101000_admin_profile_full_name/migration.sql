-- CR-02-05: store administrator display names without invalidating existing rows.
-- Recovery: roll back the application release if needed and retain the nullable column.

ALTER TABLE "admin_profiles"
  ADD COLUMN "full_name" VARCHAR(100);
