export interface DeploymentHealth {
  total: number;
  healthy: number;
  running: number;
  error: number;
  stale: number;
  progressing: number;
}

export interface VendorHomeUpdates {
  totalCustomers: number;
  hasDeploymentsOrPulls: boolean;
  outdatedCustomers: number;
}

export interface VendorHomeLicenses {
  isLicensingInUse: boolean;
  expiredCustomerIds: string[];
  expiringCustomerIds: string[];
  unlicensedCustomerIds: string[];
}

export interface VendorHomeAdvisoryCounts {
  total: number;
  open: number;
  triage: number;
  draft: number;
  published: number;
}

export type VendorHomeCustomerIssueType =
  'error' | 'stale' | 'outdated' | 'license_expired' | 'license_expiring' | 'no_license' | 'support';

export interface VendorHomeCustomerIssue {
  type: VendorHomeCustomerIssueType;
  count: number;
}

export interface VendorHomeCustomer {
  id: string;
  name: string;
  imageUrl?: string;
  usage: {type: 'deployments' | 'downloads' | 'users'; count: number};
  /** One entry per type of issue the customer has. */
  issues: VendorHomeCustomerIssue[];
}
