import {isExpired} from '../../../util/dates';
import {ArtifactWithTags} from '../../services/artifacts.service';
import {ArtifactEntitlement} from '../../types/artifact-entitlement';
import {Organization} from '../../types/organization';

/**
 * Needs every customer's artifact entitlements to tell whether the registry restricts pulls at all, which only a
 * vendor sees.
 */
export function mightMissArtifactEntitlements(
  organization: Organization,
  artifacts: ArtifactWithTags[],
  artifactEntitlements: ArtifactEntitlement[],
  customerOrganizationId: string
): boolean {
  return (
    !organization.controllerArtifactEntitlementBypassEnabled &&
    artifacts.length > 0 &&
    artifactEntitlements.length > 0 &&
    artifactEntitlements.every(
      (entitlement) => entitlement.customerOrganizationId !== customerOrganizationId || isExpired(entitlement)
    )
  );
}
