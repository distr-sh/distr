import {
  Advisory,
  AdvisoryStatus,
  Application,
  CustomerOrganization,
  CustomerOrganizationWithUsage,
  DeploymentTarget,
} from '@distr-sh/distr-sdk';
import dayjs, {Dayjs} from 'dayjs';
import {never} from '../../../util/exhaust';
import {availableDeploymentUpdate} from '../../../util/versions';
import {toCustomerLicenseStatus} from '../../components/customer-organizations/customer-list-mappers';
import {
  DeploymentDisplayStatus,
  deploymentDisplayStatus,
} from '../../deployments/deployment-target-card/deployment-status-text.component';
import {ApplicationEntitlement} from '../../types/application-entitlement';
import {LatestArtifactPull} from '../../types/artifact-version-pull';
import {License} from '../../types/license';
import {SupportBundle} from '../../types/support-bundle';
import {
  DeploymentHealth,
  VendorHomeAdvisorySummary,
  VendorHomeCustomer,
  VendorHomeCustomerIssue,
  VendorHomeCustomerIssueType,
  VendorHomeLicenseIssueType,
  VendorHomeLicenses,
  VendorHomeUpdates,
} from './vendor-home';

/**
 * The status filter the deployments card links to, together with `hideIgnored`, which has to show exactly the error and
 * stale deployments the card counts.
 */
export const vendorHomeAttentionStatuses: readonly DeploymentDisplayStatus[] = ['error', 'stale'];

export const licenseExpiryWindowDays = 30;

export function toVendorHomeLicenses(
  customers: CustomerOrganization[],
  licenses: License[],
  now: Dayjs = dayjs()
): VendorHomeLicenses {
  const licenseByCustomer = new Map(licenses.map((license) => [license.customerOrganization.id, license]));
  const statuses = customers.map(
    (customer) => [customer.id, toCustomerLicenseStatus(licenseByCustomer.get(customer.id), now)] as const
  );
  const isLicensingInUse = statuses.some(([, status]) => status !== 'no_license');
  const issueByCustomer = new Map<string, VendorHomeLicenseIssueType>();
  for (const [id, status] of statuses) {
    if (status !== 'valid' && (status !== 'no_license' || isLicensingInUse)) {
      issueByCustomer.set(id, status);
    }
  }
  return {isLicensingInUse, issueByCustomer};
}

export function filterOpenSupportBundles(bundles: SupportBundle[]): SupportBundle[] {
  return bundles.filter((bundle) => bundle.status === 'open');
}

/** The advisory statuses the advisories card counts and links to. */
export const vendorHomeOpenAdvisoryStatuses: AdvisoryStatus[] = ['triage', 'draft', 'published'];

export function toVendorHomeAdvisorySummary(advisories: Advisory[]): VendorHomeAdvisorySummary {
  const count = (status: AdvisoryStatus) => advisories.reduce((c, it) => (it.status === status ? c + 1 : c), 0);
  const open = advisories.filter((it) => vendorHomeOpenAdvisoryStatuses.includes(it.status));
  return {
    total: advisories.length,
    open: open.length,
    triage: count('triage'),
    draft: count('draft'),
    published: count('published'),
    anyCustomerAffected: open.some((it) => it.affected),
  };
}

export function toDeploymentHealth(targets: DeploymentTarget[]): DeploymentHealth {
  const statuses = targets.flatMap((target) =>
    target.deployments.map((deployment) => {
      const status = deploymentDisplayStatus(deployment);
      return target.issuesIgnored && vendorHomeAttentionStatuses.includes(status) ? 'ignored' : status;
    })
  );
  const count = (status: DeploymentDisplayStatus | 'ignored') =>
    statuses.reduce((c, it) => (it === status ? c + 1 : c), 0);
  return {
    total: statuses.length,
    healthy: count('healthy'),
    running: count('running'),
    error: count('error'),
    stale: count('stale'),
    progressing: count('progressing'),
    ignored: count('ignored'),
  };
}

/**
 * The customers with a deployment in `status` whose issues are not ignored, each once, named by the target where it
 * belongs to no customer.
 */
export function toAffectedCustomerNames(targets: DeploymentTarget[], status: DeploymentDisplayStatus): string[] {
  const names = new Map<string | undefined, string>();
  for (const target of targets) {
    if (!target.issuesIgnored && target.deployments.some((it) => deploymentDisplayStatus(it) === status)) {
      const key = target.customerOrganization?.id ?? target.id;
      names.set(key, target.customerOrganization?.name ?? target.name);
    }
  }
  return [...names.values()];
}

function customerTargets(customer: CustomerOrganization, targets: DeploymentTarget[]): DeploymentTarget[] {
  return targets.filter((target) => target.customerOrganization?.id === customer.id);
}

export interface CustomerVersionUpdate {
  from: string;
  to: string;
}

/** `outdated` and `total` count the deployments, or the pulled artifacts of a customer without deployments. */
export interface CustomerUpdates {
  outdated: number;
  total: number;
  outdatedDeployments: number;
  /** Undefined unless every available update is between the same two versions of one application or artifact. */
  versionUpdate?: CustomerVersionUpdate;
}

/**
 * A customer is outdated when one of its deployments is. A customer without deployments is outdated when it
 * pulled an artifact it may pull a newer tag of. A deployment whose issues are ignored is never outdated but still
 * counts as one.
 */
export function toCustomerUpdates(
  customer: CustomerOrganization,
  targets: DeploymentTarget[],
  applications: Application[],
  entitlements: ApplicationEntitlement[],
  pulls: LatestArtifactPull[]
): CustomerUpdates {
  const ownTargets = customerTargets(customer, targets);
  const deployments = ownTargets.flatMap((target) => target.deployments);
  const customerPulls = pulls.filter((pull) => pull.customerOrganizationId === customer.id);
  const deploymentUpdates = ownTargets
    .filter((target) => !target.issuesIgnored)
    .flatMap((target) => target.deployments)
    .flatMap((it) => {
      const latest = availableDeploymentUpdate(it, applications, entitlements);
      const from = it.currentApplicationVersionName ?? it.applicationVersionName;
      return latest ? [{source: it.application.id, from, to: latest.name}] : [];
    });
  const updates =
    deployments.length > 0
      ? deploymentUpdates
      : customerPulls.flatMap(({artifactId, versionName, availableUpdate}) =>
          availableUpdate === undefined ? [] : [{source: artifactId, from: versionName, to: availableUpdate}]
        );
  const [first, ...others] = updates;
  const isSingleUpdate =
    first !== undefined &&
    others.every((it) => it.source === first.source && it.from === first.from && it.to === first.to);
  return {
    outdated: updates.length,
    total: deployments.length || customerPulls.length,
    outdatedDeployments: deploymentUpdates.length,
    versionUpdate: isSingleUpdate ? {from: first.from, to: first.to} : undefined,
  };
}

export function toVendorHomeUpdates(
  customers: CustomerOrganization[],
  targets: DeploymentTarget[],
  applications: Application[],
  entitlements: ApplicationEntitlement[],
  pulls: LatestArtifactPull[]
): VendorHomeUpdates {
  let hasDeploymentsOrPulls = false;
  let outdatedCustomers = 0;
  for (const customer of customers) {
    const updates = toCustomerUpdates(customer, targets, applications, entitlements, pulls);
    hasDeploymentsOrPulls ||= updates.total > 0;
    if (updates.outdated > 0) {
      outdatedCustomers++;
    }
  }
  return {totalCustomers: customers.length, hasDeploymentsOrPulls, outdatedCustomers};
}

function toCustomerUsage(
  customer: CustomerOrganizationWithUsage,
  deployments: number,
  pulls: LatestArtifactPull[]
): VendorHomeCustomer['usage'] {
  if (customer.features.includes('deployment_targets')) {
    return {type: 'deployments', count: deployments};
  } else if (customer.features.includes('artifacts')) {
    const artifactIds = new Set(
      pulls.filter((pull) => pull.customerOrganizationId === customer.id).map((pull) => pull.artifactId)
    );
    return {type: 'downloads', count: artifactIds.size};
  } else {
    return {type: 'users', count: customer.userCount};
  }
}

/**
 * Counts as issues of a customer every deployment in error or stale, every outdated deployment (or the outdated
 * artifact pulls of a customer without deployments, as one issue), a license that needs attention and every open
 * support request, leaving out the deployments whose issues are ignored. Customers with an issue shown in red come
 * first, then those with other issues, each the most issues first, and the rest follow alphabetically.
 * `licenses` and `openSupportBundles` are `null` while the organization lacks the feature.
 */
export function toVendorHomeCustomers(
  customers: CustomerOrganizationWithUsage[],
  targets: DeploymentTarget[],
  applications: Application[],
  entitlements: ApplicationEntitlement[],
  pulls: LatestArtifactPull[],
  licenses: VendorHomeLicenses | null,
  openSupportBundles: SupportBundle[] | null
): VendorHomeCustomer[] {
  const urgency = ({issues}: VendorHomeCustomer) => (customerIssuesVariant(issues) === 'error' ? 0 : 1);
  return customers
    .map((customer) => {
      const health = toDeploymentHealth(customerTargets(customer, targets));
      const updates = toCustomerUpdates(customer, targets, applications, entitlements, pulls);
      const licenseIssue = licenses?.issueByCustomer.get(customer.id);
      const issues: VendorHomeCustomerIssue[] = [
        {type: 'error', count: health.error},
        {type: 'stale', count: health.stale},
        {type: 'outdated', count: updates.outdatedDeployments || (updates.outdated > 0 ? 1 : 0)},
        ...(licenseIssue ? [{type: licenseIssue, count: 1}] : []),
        {
          type: 'support',
          count: (openSupportBundles ?? []).filter((bundle) => bundle.customerOrganizationId === customer.id).length,
        },
      ];
      return {
        id: customer.id,
        name: customer.name,
        imageUrl: customer.imageUrl,
        usage: toCustomerUsage(customer, health.total, pulls),
        issues: issues.filter((issue) => issue.count > 0),
      };
    })
    .sort(
      (a, b) =>
        urgency(a) - urgency(b) ||
        countCustomerIssues(b.issues) - countCustomerIssues(a.issues) ||
        a.name.localeCompare(b.name)
    );
}

function countCustomerIssues(issues: VendorHomeCustomerIssue[]): number {
  return issues.reduce((count, issue) => count + issue.count, 0);
}

export function customerIssuesVariant(issues: VendorHomeCustomerIssue[]): 'error' | 'warning' {
  return issues.some((issue) => customerIssueVariant(issue.type) === 'error') ? 'error' : 'warning';
}

function customerIssueVariant(type: VendorHomeCustomerIssueType): 'error' | 'warning' {
  switch (type) {
    case 'error':
    case 'expired':
      return 'error';
    case 'stale':
    case 'outdated':
    case 'expiring':
    case 'no_license':
    case 'support':
      return 'warning';
    default:
      return never(type);
  }
}
