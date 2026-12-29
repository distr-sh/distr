import {Application, DeploymentTarget, UserAccountWithRole} from '@distr-sh/distr-sdk';
import dayjs, {Dayjs} from 'dayjs';
import {isDeploymentOutdated} from '../../../../util/versions';
import {
  DeploymentDisplayStatus,
  deploymentDisplayStatus,
} from '../../../deployments/deployment-target-card/deployment-status-text.component';
import {ApplicationEntitlement} from '../../../types/application-entitlement';
import {LatestArtifactPull} from '../../../types/artifact-version-pull';
import {License} from '../../../types/license';
import {
  CustomerLicenseStatus,
  LicenseGrantCounts,
  toCustomerLicenseStatus,
  toLicenseGrantCounts,
} from '../customer-list-mappers';

export interface CustomerOverviewUpdates {
  /** What `outdated` counts: the deployments, or the downloaded artifacts of a customer without deployments. */
  source: 'deployments' | 'downloads' | 'none';
  outdated: number;
}

export interface CustomerOverviewLicense extends LicenseGrantCounts {
  status: CustomerLicenseStatus;
  /** Whether any customer has a license, which is what makes a missing one an issue. */
  isLicensingInUse: boolean;
}

export interface CustomerOverviewUsers {
  /** At most `limit` of them. */
  users: UserAccountWithRole[];
  total: number;
}

/** Lists the users who have not accepted their invitation first, then the users by name. */
export function toCustomerOverviewUsers(users: UserAccountWithRole[], limit: number): CustomerOverviewUsers {
  const label = (user: UserAccountWithRole) => user.name || user.email;
  return {
    users: [...users]
      .sort((a, b) => Number(a.activated) - Number(b.activated) || label(a).localeCompare(label(b)))
      .slice(0, limit),
    total: users.length,
  };
}

export function toAffectedTargetNames(targets: DeploymentTarget[], status: DeploymentDisplayStatus): string[] {
  return targets
    .filter(
      (target) => !target.issuesIgnored && target.deployments.some((it) => deploymentDisplayStatus(it) === status)
    )
    .map((target) => target.name);
}

/** Judges the customer by its deployments and by its artifact pulls only without any, like `toCustomerUpdates`. */
export function toCustomerOverviewUpdates(
  targets: DeploymentTarget[],
  applications: Application[],
  entitlements: ApplicationEntitlement[],
  pulls: LatestArtifactPull[]
): CustomerOverviewUpdates {
  if (targets.some((target) => target.deployments.length > 0)) {
    const outdated = targets
      .filter((target) => !target.issuesIgnored)
      .flatMap((target) => target.deployments)
      .filter((it) => isDeploymentOutdated(it, applications, entitlements)).length;
    return {source: 'deployments', outdated};
  } else if (pulls.length > 0) {
    return {source: 'downloads', outdated: pulls.filter((pull) => pull.availableUpdate !== undefined).length};
  } else {
    return {source: 'none', outdated: 0};
  }
}

/** Counts the license keys and entitlements of the customer that have expired or expire within the window. */
export function toCustomerOverviewLicense(
  customerOrganizationId: string,
  licenses: License[],
  now: Dayjs = dayjs()
): CustomerOverviewLicense {
  const license = licenses.find((it) => it.customerOrganization.id === customerOrganizationId);
  return {
    ...toLicenseGrantCounts(license, now),
    status: toCustomerLicenseStatus(license, now),
    isLicensingInUse: licenses.some((it) => toCustomerLicenseStatus(it, now) !== 'no_license'),
  };
}
