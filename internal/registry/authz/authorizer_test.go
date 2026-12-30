package authz

import (
	"slices"
	"testing"

	"github.com/distr-sh/distr/internal/authn/authinfo"
	"github.com/distr-sh/distr/internal/registry/name"
	"github.com/distr-sh/distr/internal/types"
	"github.com/google/uuid"
	. "github.com/onsi/gomega"
)

type testPrincipal struct {
	authinfo.AuthInfoWithOrganization
	org                *types.Organization
	customerOrgID      *uuid.UUID
	deploymentTargetID *uuid.UUID
	isAccessToken      bool
	accessTokenScopes  types.AccessTokenScopes
}

func (p testPrincipal) CurrentOrg() *types.Organization            { return p.org }
func (p testPrincipal) CurrentCustomerOrgID() *uuid.UUID           { return p.customerOrgID }
func (p testPrincipal) CurrentDeploymentTargetID() *uuid.UUID      { return p.deploymentTargetID }
func (p testPrincipal) IsAccessToken() bool                        { return p.isAccessToken }
func (p testPrincipal) AccessTokenScopes() types.AccessTokenScopes { return p.accessTokenScopes }

func TestAuthorizeScopeHoldsAccessTokensToTheRegistryScope(t *testing.T) {
	g := NewWithT(t)
	readActions := []Action{ActionRead, ActionStat, ActionDiscover}
	writeActions := []Action{ActionWrite, ActionDelete}
	unrelated := testPrincipal{isAccessToken: true, accessTokenScopes: types.AccessTokenScopes{"applications:write"}}
	reader := testPrincipal{isAccessToken: true, accessTokenScopes: types.AccessTokenScopes{"registry:read"}}
	writer := testPrincipal{isAccessToken: true, accessTokenScopes: types.AccessTokenScopes{"registry:write"}}

	for _, action := range slices.Concat(readActions, writeActions) {
		g.Expect(requireScope(testPrincipal{}, action)).To(Succeed(), "a session is not held to scopes")
		g.Expect(requireScope(unrelated, action)).To(MatchError(ErrAccessDenied))
		g.Expect(requireScope(writer, action)).To(Succeed())
	}
	for _, action := range readActions {
		g.Expect(requireScope(reader, action)).To(Succeed())
	}
	for _, action := range writeActions {
		g.Expect(requireScope(reader, action)).To(MatchError(ErrAccessDenied))
	}
}

func TestRequiresEntitlementExemptsOnlyControllerPulls(t *testing.T) {
	g := NewWithT(t)
	org := &types.Organization{
		ControllerArtifactEntitlementBypassEnabled: true,
		Features: []types.Feature{types.FeatureLicensing},
	}
	user := testPrincipal{org: org, customerOrgID: new(uuid.New())}
	controller := testPrincipal{org: org, customerOrgID: new(uuid.New()), deploymentTargetID: new(uuid.New())}

	g.Expect(requiresEntitlement(controller, ActionRead)).To(BeFalse())
	g.Expect(requiresEntitlement(controller, ActionStat)).To(BeFalse())
	g.Expect(requiresEntitlement(controller, ActionDiscover)).To(BeTrue())
	g.Expect(requiresEntitlement(user, ActionRead)).To(BeTrue())

	org.ControllerArtifactEntitlementBypassEnabled = false
	g.Expect(requiresEntitlement(controller, ActionRead)).To(BeTrue())
}

func TestAuthorizeOrganizationFallsBackToPublicAccessForOtherOrganizations(t *testing.T) {
	g := NewWithT(t)
	org := &types.Organization{Slug: new("vendor")}
	public := func() error { return nil }
	private := func() error { return ErrAuthenticationRequired }

	ownRef, err := name.Parse("vendor/app")
	g.Expect(err).NotTo(HaveOccurred())
	owned, err := authorizeOrganization(org, ownRef, func() error {
		t.Fatal("an owned reference must not be authorized as public, which would skip the entitlement check")
		return nil
	})
	g.Expect(err).NotTo(HaveOccurred())
	g.Expect(owned).To(BeTrue())

	foreignRef, err := name.Parse("distr-sh/distr/docker-controller")
	g.Expect(err).NotTo(HaveOccurred())
	owned, err = authorizeOrganization(org, foreignRef, public)
	g.Expect(err).NotTo(HaveOccurred())
	g.Expect(owned).To(BeFalse())

	_, err = authorizeOrganization(org, foreignRef, private)
	g.Expect(err).To(MatchError(ErrAccessDenied))

	_, err = authorizeOrganization(&types.Organization{}, foreignRef, private)
	g.Expect(err).To(MatchError(ErrAccessDenied))
}
