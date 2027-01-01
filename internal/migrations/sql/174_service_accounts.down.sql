-- The added enum values stay, since they cannot be removed without recreating the types. They are
-- harmless when unused.
DELETE FROM UserAccount WHERE email IS NULL;

ALTER TABLE UserAccount
  DROP CONSTRAINT UserAccount_service_account,
  DROP CONSTRAINT UserAccount_email_not_empty,
  ALTER COLUMN email SET NOT NULL;
