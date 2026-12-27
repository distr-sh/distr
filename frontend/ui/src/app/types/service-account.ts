import {AccessToken, AccessTokenScope} from './access-token';

export interface ServiceAccount {
  id: string;
  createdAt: string;
  name: string;
  customerOrganizationId?: string;
  accessToken: AccessToken;
}

export interface ServiceAccountWithKey extends ServiceAccount {
  key: string;
}

export interface CreateServiceAccountRequest {
  name: string;
  customerOrganizationId?: string;
  expiresAt?: Date;
  scopes: AccessTokenScope[];
}

export interface PatchServiceAccountRequest {
  name: string;
}
