import {UserRole} from '@distr-sh/distr-sdk';
import {WEBSITE_URL} from '../../constants';
import {OrganizationKind} from '../../util/organization-kind';
import {ALL_USER_ROLES} from '../../util/user-role';
import {AccessTokenPermission, AccessTokenResource, AccessTokenScope} from '../types/access-token';

export const ACCESS_TOKEN_SCOPES_DOCS_URL = `${WEBSITE_URL}/docs/integrations/personal-access-token/#scopes`;

export interface AccessTokenScopeOption {
  resource: AccessTokenResource;
  writable: boolean;
}

// In the order of the vendor sidebar, with each resource that is a tab of a page right after it.
const ACCESS_TOKEN_RESOURCES: AccessTokenResource[] = [
  'applications',
  'partners',
  'customers',
  'licensing',
  'deployments',
  'registry',
  'notifications',
  'support',
  'security',
  'branding',
  'settings',
  'users',
  'secrets',
  'files',
];

const PARTNER_WRITABLE_RESOURCES: AccessTokenResource[] = [
  'customers',
  'licensing',
  'deployments',
  'notifications',
  'support',
  'users',
  'secrets',
  'files',
];

const CUSTOMER_WRITABLE_RESOURCES: AccessTokenResource[] = [
  'deployments',
  'notifications',
  'support',
  'secrets',
  'files',
];

// Mirrors the role and organization type guards on the routes that write, so that the form only
// offers write where the role could use it. A resource missing here may still have a write route the
// role reaches, like the file upload for a viewer, when that route is of no use on its own.
const WRITABLE_RESOURCES: Record<UserRole, Record<OrganizationKind, AccessTokenResource[]>> = {
  read_only: {vendor: [], partner: [], customer: []},
  read_write: {
    vendor: ACCESS_TOKEN_RESOURCES.filter((resource) => resource !== 'settings'),
    partner: PARTNER_WRITABLE_RESOURCES,
    customer: CUSTOMER_WRITABLE_RESOURCES,
  },
  admin: {
    vendor: ACCESS_TOKEN_RESOURCES,
    partner: [...PARTNER_WRITABLE_RESOURCES, 'settings'],
    customer: [...CUSTOMER_WRITABLE_RESOURCES, 'customers', 'settings', 'users'],
  },
};

const VENDOR_ONLY_RESOURCES: AccessTokenResource[] = ['partners', 'branding'];

// The resources the form leaves out because the role has no route there that is of use on its own,
// like reading the vendor's branding, which the Customer Portal shows anyway.
const HIDDEN_RESOURCES: Record<UserRole, Record<OrganizationKind, AccessTokenResource[]>> = {
  read_only: {
    vendor: [],
    partner: [...VENDOR_ONLY_RESOURCES, 'settings'],
    customer: [...VENDOR_ONLY_RESOURCES, 'customers', 'settings'],
  },
  read_write: {
    vendor: [],
    partner: [...VENDOR_ONLY_RESOURCES, 'settings'],
    customer: [...VENDOR_ONLY_RESOURCES, 'customers', 'settings'],
  },
  admin: {vendor: [], partner: VENDOR_ONLY_RESOURCES, customer: VENDOR_ONLY_RESOURCES},
};

/** The role a token acts under: the one it was created with, if any, capped at its owner's role. */
export function accessTokenRole(tokenRole: UserRole | undefined, ownRole: UserRole | undefined): UserRole | undefined {
  return tokenRole && ownRole && ALL_USER_ROLES.indexOf(tokenRole) < ALL_USER_ROLES.indexOf(ownRole)
    ? tokenRole
    : ownRole;
}

export function accessTokenScopeOptions(
  organizationKind: OrganizationKind,
  role: UserRole | undefined
): AccessTokenScopeOption[] {
  const writable = role ? WRITABLE_RESOURCES[role][organizationKind] : [];
  const hidden = HIDDEN_RESOURCES[role ?? 'read_only'][organizationKind];
  return ACCESS_TOKEN_RESOURCES.filter((resource) => !hidden.includes(resource)).map((resource) => ({
    resource,
    writable: writable.includes(resource),
  }));
}

function accessTokenScopeResource(scope: AccessTokenScope): AccessTokenResource {
  return scope.split(':')[0] as AccessTokenResource;
}

export function accessTokenPermission(
  scopes: AccessTokenScope[],
  resource: AccessTokenResource
): AccessTokenPermission | undefined {
  const scope = scopes.find((s) => accessTokenScopeResource(s) === resource);
  return scope ? (scope.split(':')[1] as AccessTokenPermission) : undefined;
}

/**
 * The scopes of a token on the resources the form shows, with a write its role cannot use turned into
 * the read it amounts to. A token that was given every scope when scopes were introduced holds more
 * than its role can use.
 */
export function effectiveAccessTokenScopes(
  options: AccessTokenScopeOption[],
  scopes: AccessTokenScope[]
): AccessTokenScope[] {
  return options.flatMap(({resource, writable}) => {
    const permission = accessTokenPermission(scopes, resource);
    return permission ? [`${resource}:${permission === 'write' && !writable ? 'read' : permission}` as const] : [];
  });
}

/**
 * Whether the token may do everything its role allows on the resources the form shows. Looking only
 * at those makes a token of a customer that was given every scope when scopes were introduced,
 * partners included, count as full access.
 */
export function hasFullAccess(options: AccessTokenScopeOption[], scopes: AccessTokenScope[]): boolean {
  return options.every(({resource, writable}) => {
    const permission = accessTokenPermission(scopes, resource);
    return writable ? permission === 'write' : permission !== undefined;
  });
}
