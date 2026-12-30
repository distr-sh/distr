package types

import (
	"testing"

	. "github.com/onsi/gomega"
)

func TestEffectiveUserRole(t *testing.T) {
	g := NewWithT(t)

	mk := func(tokenRole *UserRole, orgRole UserRole) AccessTokenWithUserAccount {
		return AccessTokenWithUserAccount{
			AccessToken: AccessToken{UserRole: tokenRole},
			UserRole:    orgRole,
		}
	}

	// Explicit PAT role caps the org role.
	g.Expect(mk(new(UserRoleReadOnly), UserRoleAdmin).EffectiveUserRole()).
		To(Equal(UserRoleReadOnly))
	g.Expect(mk(new(UserRoleReadWrite), UserRoleAdmin).EffectiveUserRole()).
		To(Equal(UserRoleReadWrite))

	// PAT role above org role is clamped to org role (e.g. user demoted after PAT issued).
	g.Expect(mk(new(UserRoleAdmin), UserRoleReadOnly).EffectiveUserRole()).
		To(Equal(UserRoleReadOnly))

	// No PAT role → inherit org role (legacy behavior for pre-migration tokens).
	g.Expect(mk(nil, UserRoleAdmin).EffectiveUserRole()).To(Equal(UserRoleAdmin))
	g.Expect(mk(nil, UserRoleReadOnly).EffectiveUserRole()).To(Equal(UserRoleReadOnly))

	// Equal roles return the role unchanged.
	g.Expect(mk(new(UserRoleReadWrite), UserRoleReadWrite).EffectiveUserRole()).
		To(Equal(UserRoleReadWrite))
}

func TestAccessTokenScopesAllows(t *testing.T) {
	g := NewWithT(t)

	scopes := AccessTokenScopes{"registry:read", "applications:write"}

	g.Expect(scopes.Allows(AccessTokenResourceRegistry, AccessTokenPermissionRead)).To(BeTrue())
	g.Expect(scopes.Allows(AccessTokenResourceRegistry, AccessTokenPermissionWrite)).To(BeFalse())

	// Write includes read.
	g.Expect(scopes.Allows(AccessTokenResourceApplications, AccessTokenPermissionRead)).To(BeTrue())
	g.Expect(scopes.Allows(AccessTokenResourceApplications, AccessTokenPermissionWrite)).To(BeTrue())

	// A resource the token was not given grants nothing, and neither does a token without any scope.
	g.Expect(scopes.Allows(AccessTokenResourceDeployments, AccessTokenPermissionRead)).To(BeFalse())
	g.Expect(AccessTokenScopes{}.Allows(AccessTokenResourceRegistry, AccessTokenPermissionRead)).To(BeFalse())
	g.Expect(AccessTokenScopes(nil).Allows(AccessTokenResourceRegistry, AccessTokenPermissionRead)).To(BeFalse())

	// A permission outside the known ones is never granted, even if the token holds a scope named like it.
	g.Expect(AccessTokenScopes{"applications:admin"}.Allows(AccessTokenResourceApplications, "admin")).To(BeFalse())
}
