import {BaseModel} from './base.js';

export type UserRole = 'read_only' | 'read_write' | 'admin';

export interface UserAccount extends BaseModel {
  email: string;
  emailVerified: boolean;
  name?: string;
  imageId?: string;
  imageUrl?: string;
  mfaEnabled: boolean;
}

export interface UserAccountWithRole extends UserAccount {
  activated: boolean;
  userRole: UserRole;
  customerOrganizationId?: string;
  partnerOrganizationId?: string;
  joinedOrgAt: string;
}
