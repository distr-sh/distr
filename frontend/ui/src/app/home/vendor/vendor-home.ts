import {CustomerLicenseStatus} from '../../components/customer-organizations/customer-list-mappers';

export interface DeploymentHealth {
  total: number;
  healthy: number;
  running: number;
  error: number;
  stale: number;
  progressing: number;
  /** The deployments in error or stale whose issues are ignored, which `error` and `stale` leave out. */
  ignored: number;
}

export interface VendorHomeUpdates {
  totalCustomers: number;
  hasDeploymentsOrPulls: boolean;
  outdatedCustomers: number;
}

export type VendorHomeLicenseIssueType = Exclude<CustomerLicenseStatus, 'valid'>;

export interface VendorHomeLicenses {
  isLicensingInUse: boolean;
  issueByCustomer: Map<string, VendorHomeLicenseIssueType>;
}

export interface VendorHomeAdvisorySummary {
  total: number;
  open: number;
  triage: number;
  draft: number;
  published: number;
  /** Whether an open advisory still affects a customer. */
  anyCustomerAffected: boolean;
}

export type VendorHomeCustomerIssueType = 'error' | 'stale' | 'outdated' | VendorHomeLicenseIssueType | 'support';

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
