CREATE TYPE ACCESS_TOKEN_SCOPE AS ENUM (
  'applications:read',
  'applications:write',
  'deployments:read',
  'deployments:write',
  'registry:read',
  'registry:write',
  'customers:read',
  'customers:write',
  'partners:read',
  'partners:write',
  'licensing:read',
  'licensing:write',
  'users:read',
  'users:write',
  'notifications:read',
  'notifications:write',
  'support:read',
  'support:write',
  'security:read',
  'security:write',
  'secrets:read',
  'secrets:write',
  'settings:read',
  'settings:write',
  'branding:read',
  'branding:write',
  'files:read',
  'files:write'
);

ALTER TABLE AccessToken ADD COLUMN scopes ACCESS_TOKEN_SCOPE[] NOT NULL DEFAULT '{}';

UPDATE AccessToken
SET scopes = ARRAY(
  SELECT scope FROM unnest(enum_range(NULL::ACCESS_TOKEN_SCOPE)) AS scope WHERE scope::TEXT LIKE '%:write'
);
