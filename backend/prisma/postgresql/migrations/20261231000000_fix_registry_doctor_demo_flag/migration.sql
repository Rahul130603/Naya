-- New clinician profiles are real records unless explicitly marked illustrative.
ALTER TABLE "DoctorProfile" ALTER COLUMN "isDemo" SET DEFAULT false;

-- Older registry logins inherited the original database default of true.
-- Repair only approved registry accounts with matching immutable ID and email.
DO $$
DECLARE
  account_row RECORD;
  account_data JSONB;
BEGIN
  FOR account_row IN
    SELECT "value" FROM "PlatformSetting"
    WHERE "key" LIKE 'doctor-registry:acc:%'
  LOOP
    BEGIN
      account_data := account_row."value"::JSONB;
    EXCEPTION WHEN invalid_text_representation THEN
      CONTINUE;
    END;
    IF COALESCE(account_data->>'approvedAt', '') = ''
       OR COALESCE(account_data->>'id', '') = ''
       OR COALESCE(account_data->>'email', '') = '' THEN
      CONTINUE;
    END IF;

    UPDATE "DoctorProfile" AS doctor
    SET "isDemo" = false
    FROM "User" AS owner
    WHERE doctor."userId" = owner."id"
      AND doctor."slug" = 'registry-' || lower(account_data->>'id')
      AND lower(owner."email") = lower(trim(account_data->>'email'))
      AND owner."role" = 'DOCTOR' AND owner."deletedAt" IS NULL
      AND doctor."verified" = true AND doctor."status" = 'VERIFIED'
      AND doctor."isDemo" = true;
  END LOOP;
END $$;
