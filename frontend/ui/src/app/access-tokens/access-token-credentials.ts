import {isExpired} from '../../util/dates';
import {AccessToken, AccessTokenSecretSlot} from '../types/access-token';

// One credential of an access token: a secret in one of the two slots, or the key itself while it
// still authenticates on its own. The prefix is per credential, since a legacy key is shown in the
// hex encoding it was issued in and a secret in the one the current format uses.
export interface AccessTokenCredential {
  slot?: AccessTokenSecretSlot;
  label: string;
  keyId: string;
  createdAt: string;
  expiresAt?: string;
  lastUsedAt?: string;
  expired: boolean;
}

export function accessTokenCredentials(token: AccessToken): AccessTokenCredential[] {
  const credentials: AccessTokenCredential[] = [];
  if (token.legacyKey) {
    credentials.push({
      label: 'Legacy',
      keyId: token.legacyKey.keyId,
      createdAt: token.legacyKey.createdAt,
      expiresAt: token.legacyKey.expiresAt,
      lastUsedAt: token.legacyKey.lastUsedAt,
      expired: isExpired(token.legacyKey),
    });
  }
  for (const secret of token.secrets) {
    credentials.push({
      slot: secret.slot,
      label: `Token ${secret.slot}`,
      keyId: token.keyId,
      createdAt: secret.createdAt,
      expiresAt: secret.expiresAt,
      lastUsedAt: secret.lastUsedAt,
      expired: isExpired(secret),
    });
  }
  return credentials;
}
