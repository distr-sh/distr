package handlers

import (
	"testing"

	"github.com/distr-sh/distr/internal/auth"
	"github.com/distr-sh/distr/internal/authn/authinfo"
	"github.com/distr-sh/distr/internal/types"
	"github.com/google/uuid"
	. "github.com/onsi/gomega"
)

type userManagerAuthInfo struct {
	authinfo.AuthInfoWithUserAndOrganization
	role          types.UserRole
	customerOrgID *uuid.UUID
	partnerOrgID  *uuid.UUID
}

func (i userManagerAuthInfo) CurrentUserRole() *types.UserRole { return &i.role }
func (i userManagerAuthInfo) CurrentCustomerOrgID() *uuid.UUID { return i.customerOrgID }
func (i userManagerAuthInfo) CurrentPartnerOrgID() *uuid.UUID  { return i.partnerOrgID }

func TestCheckUserAccountWritability(t *testing.T) {
	customerOrgID, partnerOrgID := new(uuid.New()), new(uuid.New())
	vendorUser := types.UserAccountWithUserRole{}
	partnerUser := types.UserAccountWithUserRole{PartnerOrganizationID: partnerOrgID}
	customerUser := types.UserAccountWithUserRole{CustomerOrganizationID: customerOrgID}

	for _, tt := range []struct {
		name                 string
		customerOrgID        *uuid.UUID
		partnerOrgID         *uuid.UUID
		target               types.UserAccountWithUserRole
		isWritableByNonAdmin bool
	}{
		{name: "customer to own team", customerOrgID: customerOrgID, target: customerUser},
		{name: "partner to own team", partnerOrgID: partnerOrgID, target: partnerUser},
		{name: "partner to customer", partnerOrgID: partnerOrgID, target: customerUser, isWritableByNonAdmin: true},
		{name: "vendor to own team", target: vendorUser},
		{name: "vendor to partner", target: partnerUser, isWritableByNonAdmin: true},
		{name: "vendor to customer", target: customerUser, isWritableByNonAdmin: true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			g := NewWithT(t)
			check := func(role types.UserRole) any {
				return checkUserAccountWritability(auth.Authentication.NewContext(t.Context(), userManagerAuthInfo{
					role: role, customerOrgID: tt.customerOrgID, partnerOrgID: tt.partnerOrgID,
				}), tt.target)
			}
			g.Expect(check(types.UserRoleAdmin)).To(BeNil())
			if tt.isWritableByNonAdmin {
				g.Expect(check(types.UserRoleReadWrite)).To(BeNil())
			} else {
				g.Expect(check(types.UserRoleReadWrite)).NotTo(BeNil())
			}
		})
	}
}
