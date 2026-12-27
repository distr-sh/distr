ALTER TYPE FEATURE ADD VALUE IF NOT EXISTS 'service_accounts';
ALTER TYPE CUSTOMER_ORGANIZATION_FEATURE ADD VALUE IF NOT EXISTS 'service_accounts';

ALTER TABLE UserAccount
  ALTER COLUMN email DROP NOT NULL,
  ADD CONSTRAINT UserAccount_email_not_empty CHECK (email <> ''),
  ADD CONSTRAINT UserAccount_service_account CHECK (
    email IS NOT NULL OR (
      name IS NOT NULL
      AND name <> ''
      AND password_hash IS NULL
      AND email_verified_at IS NULL
      AND NOT mfa_enabled
      AND NOT is_super_admin
    )
  );
