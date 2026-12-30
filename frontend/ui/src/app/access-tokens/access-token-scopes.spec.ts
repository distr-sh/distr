import {AccessTokenScope} from '../types/access-token';
import {
  accessTokenRole,
  accessTokenScopeOptions,
  effectiveAccessTokenScopes,
  hasFullAccess,
} from './access-token-scopes';

function writable(...args: Parameters<typeof accessTokenScopeOptions>) {
  return accessTokenScopeOptions(...args)
    .filter((option) => option.writable)
    .map((option) => option.resource);
}

describe('accessTokenScopeOptions', () => {
  it('offers no write to a viewer', () => {
    expect(writable('vendor', 'read_only')).toEqual([]);
    expect(writable('vendor', undefined)).toEqual([]);
  });

  it('offers write on the settings to administrators only', () => {
    expect(writable('vendor', 'admin')).toContain('settings');
    expect(writable('vendor', 'read_write')).not.toContain('settings');
    expect(writable('vendor', 'read_write')).toContain('applications');
  });

  it('offers a customer write only on what a customer organization manages itself', () => {
    expect(writable('customer', 'read_write')).toEqual(['deployments', 'notifications', 'support', 'secrets', 'files']);
    expect(writable('customer', 'admin')).toEqual(
      expect.arrayContaining(['customers', 'settings', 'users', 'deployments'])
    );
    expect(writable('customer', 'admin')).not.toContain('licensing');
  });

  it('hides what the role cannot use outside a vendor', () => {
    const resources = (...args: Parameters<typeof accessTokenScopeOptions>) =>
      accessTokenScopeOptions(...args).map((option) => option.resource);
    expect(resources('vendor', 'read_only')).toEqual(expect.arrayContaining(['partners', 'branding', 'settings']));
    expect(resources('partner', 'admin')).not.toContain('partners');
    expect(resources('partner', 'admin')).not.toContain('branding');
    expect(resources('partner', 'admin')).toContain('settings');
    expect(resources('customer', 'read_write')).not.toContain('settings');
    expect(resources('customer', 'read_write')).not.toContain('customers');
    expect(resources('customer', 'admin')).toContain('customers');
    expect(writable('partner', 'admin')).toContain('licensing');
    expect(writable('partner', 'admin')).not.toContain('applications');
  });
});

describe('accessTokenRole', () => {
  it('caps the role a token was created with at its owner role', () => {
    expect(accessTokenRole('read_only', 'admin')).toBe('read_only');
    expect(accessTokenRole('admin', 'read_write')).toBe('read_write');
    expect(accessTokenRole(undefined, 'read_write')).toBe('read_write');
  });
});

describe('hasFullAccess', () => {
  const allWrite: AccessTokenScope[] = accessTokenScopeOptions('vendor', 'admin').map(
    ({resource}) => `${resource}:write` as const
  );

  it('counts a customer token with every scope as full access', () => {
    expect(hasFullAccess(accessTokenScopeOptions('customer', 'admin'), allWrite)).toBe(true);
    expect(hasFullAccess(accessTokenScopeOptions('vendor', 'admin'), allWrite)).toBe(true);
  });

  it('does not count a vendor token without the partners scope as full access', () => {
    const scopes = allWrite.filter((scope) => scope !== 'partners:write');
    expect(hasFullAccess(accessTokenScopeOptions('customer', 'admin'), scopes)).toBe(true);
    expect(hasFullAccess(accessTokenScopeOptions('vendor', 'admin'), scopes)).toBe(false);
  });

  it('counts read where the role cannot write as full access', () => {
    const scopes = allWrite.map((scope) => (scope === 'settings:write' ? 'settings:read' : scope));
    expect(hasFullAccess(accessTokenScopeOptions('vendor', 'read_write'), scopes)).toBe(true);
    expect(hasFullAccess(accessTokenScopeOptions('vendor', 'admin'), scopes)).toBe(false);
  });
});

describe('effectiveAccessTokenScopes', () => {
  const allWrite: AccessTokenScope[] = accessTokenScopeOptions('vendor', 'admin').map(
    ({resource}) => `${resource}:write` as const
  );

  it('turns a write the role cannot use into read and drops resources the form does not show', () => {
    const scopes = effectiveAccessTokenScopes(accessTokenScopeOptions('customer', 'read_write'), allWrite);
    expect(scopes).toContain('deployments:write');
    expect(scopes).toContain('applications:read');
    expect(scopes).not.toContain('applications:write');
    expect(scopes.some((scope) => scope.startsWith('partners:'))).toBe(false);
  });
});
