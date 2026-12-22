import {BaseModel, UserRole} from '@distr-sh/distr-sdk';

export type AccessTokenSecretSlot = 1 | 2;

/**
 * Mirrors the AccessTokenResource constants in internal/types/access_token.go. A new resource also belongs in
 * ACCESS_TOKEN_RESOURCES and WRITABLE_RESOURCES in app/access-tokens/access-token-scopes.ts, and in
 * HIDDEN_RESOURCES there for every role and organization kind it is of no use to.
 */
export type AccessTokenResource =
  | 'applications'
  | 'deployments'
  | 'registry'
  | 'customers'
  | 'partners'
  | 'licensing'
  | 'users'
  | 'notifications'
  | 'support'
  | 'security'
  | 'secrets'
  | 'settings'
  | 'branding'
  | 'files';

export type AccessTokenPermission = 'read' | 'write';

export type AccessTokenScope = `${AccessTokenResource}:${AccessTokenPermission}`;

export interface AccessTokenSecret {
  slot: AccessTokenSecretSlot;
  createdAt: string;
  expiresAt?: string;
  lastUsedAt?: string;
}

/**
 * Present while the key authenticates on its own, which is the format that predates secrets. Its
 * keyId is the hex encoding the token was issued in, so it differs from the one every other
 * credential of the same token is shown with.
 */
export interface AccessTokenLegacyKey {
  keyId: string;
  createdAt: string;
  expiresAt?: string;
  lastUsedAt?: string;
}

export interface AccessToken extends BaseModel {
  keyId: string;
  lastUsedAt?: string;
  label?: string;
  userRole?: UserRole;
  scopes: AccessTokenScope[];
  legacyKey?: AccessTokenLegacyKey;
  secrets: AccessTokenSecret[];
}

export interface AccessTokenWithKey extends AccessToken {
  key: string;
}

export interface CreateAccessTokenRequest {
  label?: string;
  expiresAt?: Date;
  scopes: AccessTokenScope[];
}

export interface PatchAccessTokenRequest {
  label: string;
}

export interface UpdateAccessTokenScopesRequest {
  scopes: AccessTokenScope[];
}

export interface CreateAccessTokenSecretRequest {
  expiresAt?: Date;
}
