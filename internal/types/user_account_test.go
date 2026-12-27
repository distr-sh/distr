package types

import (
	"testing"

	. "github.com/onsi/gomega"
)

func TestOrganizationMembershipMayAuthenticate(t *testing.T) {
	orgFeature := []Feature{FeatureServiceAccounts}
	withFeature := &CustomerOrganization{
		Features: []CustomerOrganizationFeature{CustomerOrganizationFeatureServiceAccounts},
	}
	withoutFeature := &CustomerOrganization{}

	for _, tc := range []struct {
		name        string
		email       string
		orgFeatures []Feature
		customerOrg *CustomerOrganization
		expected    bool
	}{
		{"user without any feature", "user@example.com", nil, withoutFeature, true},
		{"vendor service account", "", orgFeature, nil, true},
		{"vendor service account without the feature", "", nil, nil, false},
		{"customer service account", "", orgFeature, withFeature, true},
		{"customer service account without the customer feature", "", orgFeature, withoutFeature, false},
		{"customer service account without the organization feature", "", nil, withFeature, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			g := NewWithT(t)
			membership := OrganizationMembership{
				User:                 UserAccountWithUserRole{Email: tc.email},
				Organization:         OrganizationWithBranding{Organization: Organization{Features: tc.orgFeatures}},
				CustomerOrganization: tc.customerOrg,
			}
			g.Expect(membership.MayAuthenticate()).To(Equal(tc.expected))
		})
	}
}
