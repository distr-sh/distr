package customdomains

import (
	"context"
	"fmt"
	"regexp"

	internalctx "github.com/distr-sh/distr/internal/context"
	"github.com/distr-sh/distr/internal/db"
	"github.com/distr-sh/distr/internal/env"
	"github.com/distr-sh/distr/internal/types"
	"github.com/distr-sh/distr/internal/userauth"
	"github.com/google/uuid"
	"go.uber.org/zap"
)

var urlSchemeRegex = regexp.MustCompile("^https?://")

func AppDomainOrDefault(ctx context.Context, orgID uuid.UUID, b *types.OrganizationBranding) string {
	return appDomainOrDefault(customDomains(ctx, orgID, nil), b)
}

func appDomainOrDefault(vendorDomains []types.CustomDomain, b *types.OrganizationBranding) string {
	if d := domainOfType(vendorDomains, types.DomainTypeApp); d != nil {
		return withScheme(*d)
	}
	if b != nil && b.AppDomain != nil {
		return withScheme(*b.AppDomain)
	}
	return env.Host()
}

func AppDomain(ctx context.Context, orgID uuid.UUID) *string {
	return domainOfType(customDomains(ctx, orgID, nil), types.DomainTypeApp)
}

// CustomerPortalDomainOrDefault resolves the link host for a member of this organization: customerOrgID
// nil means a vendor team member, who never uses the shared customer portal (loginAppDomainRedirect
// sends them to the app domain too) — only an actual customer user falls through to it.
func CustomerPortalDomainOrDefault(
	ctx context.Context,
	orgID uuid.UUID,
	customerOrgID *uuid.UUID,
	b *types.OrganizationBranding,
) string {
	return customerPortalDomainOrDefault(
		customerDomains(ctx, orgID, customerOrgID), customerOrgID, customDomains(ctx, orgID, nil), b)
}

// UserAccountDomainOrDefault resolves the host for a link that carries a token for the account of user, such as an
// invitation or an email verification. An account is shared by all organizations of its user, so the link points at
// the domain of an organization only if the user belongs to no other one.
func UserAccountDomainOrDefault(
	ctx context.Context,
	user types.UserAccount,
	org types.OrganizationWithBranding,
	customerOrgID *uuid.UUID,
) (string, error) {
	if onlyOrg, err := userauth.OnlyOrganization(ctx, user); err != nil {
		return "", err
	} else if onlyOrg == nil || onlyOrg.ID != org.ID {
		return env.Host(), nil
	} else {
		return CustomerPortalDomainOrDefault(ctx, org.ID, customerOrgID, org.Branding), nil
	}
}

func customerPortalDomainOrDefault(
	customerScopedDomains []types.CustomDomain,
	customerOrgID *uuid.UUID,
	vendorDomains []types.CustomDomain,
	b *types.OrganizationBranding,
) string {
	if customerOrgID != nil {
		if d := portalDomain(customerScopedDomains, vendorDomains); d != nil {
			return withScheme(*d)
		}
	}
	// Falls through to the vendor's app domain (including its legacy branding fallback) rather than
	// straight to env.Host(), so a vendor without a portal domain still keeps its own hostname.
	return appDomainOrDefault(vendorDomains, b)
}

// CustomerPortalDomain is nil for a vendor team member (customerOrgID nil): there is no "customer
// portal" for them, only their app domain, resolved separately by AppDomain.
func CustomerPortalDomain(ctx context.Context, orgID uuid.UUID, customerOrgID *uuid.UUID) *string {
	if customerOrgID == nil {
		return nil
	}
	return portalDomain(customerDomains(ctx, orgID, customerOrgID), customDomains(ctx, orgID, nil))
}

func portalDomain(customerScopedDomains, vendorDomains []types.CustomDomain) *string {
	if d := domainOfType(customerScopedDomains, types.DomainTypeCustomerPortal); d != nil {
		return d
	}
	return domainOfType(vendorDomains, types.DomainTypeCustomerPortal)
}

func customerDomains(ctx context.Context, orgID uuid.UUID, customerOrgID *uuid.UUID) []types.CustomDomain {
	if customerOrgID == nil {
		return nil
	}
	return customDomains(ctx, orgID, customerOrgID)
}

// CONTROLLER_HOST takes precedence over the organization's own domains, since it is set for an instance
// whose app host is not reachable from a customer environment at all.
func ControllerDomainOrDefault(ctx context.Context, orgID uuid.UUID, b *types.OrganizationBranding) string {
	if host := env.ControllerHost(); host != nil {
		return withScheme(*host)
	}
	return AppDomainOrDefault(ctx, orgID, b)
}

func RegistryDomainOrDefault(ctx context.Context, orgID uuid.UUID, b *types.OrganizationBranding) string {
	if d := RegistryDomain(ctx, orgID, b); d != nil {
		return *d
	}
	return env.RegistryHost()
}

func RegistryDomain(ctx context.Context, orgID uuid.UUID, b *types.OrganizationBranding) *string {
	return registryDomain(customDomains(ctx, orgID, nil), b)
}

func registryDomain(vendorDomains []types.CustomDomain, b *types.OrganizationBranding) *string {
	if d := domainOfType(vendorDomains, types.DomainTypeRegistry); d != nil {
		return d
	}
	// Every custom domain serves registry traffic under /v2/ via the Caddy path routing, so the
	// app domain is a valid registry host too.
	if d := domainOfType(vendorDomains, types.DomainTypeApp); d != nil {
		return d
	}
	if b != nil && b.RegistryDomain != nil {
		return b.RegistryDomain
	}
	return nil
}

// customDomains returns the domains that may be used in outbound URLs, which is why it drops the
// unverified ones: a domain that does not point here yet would send users, mail recipients and
// controllers to a host this instance does not serve. Errors are swallowed so callers fall back to the
// legacy branding columns / instance defaults instead of failing outright.
func customDomains(ctx context.Context, orgID uuid.UUID, customerOrgID *uuid.UUID) []types.CustomDomain {
	domains, err := db.GetCustomDomains(ctx, orgID, customerOrgID)
	if err != nil {
		internalctx.GetLogger(ctx).Warn("failed to resolve custom domains", zap.Error(err))
		return nil
	}
	return filterVerified(domains)
}

func domainOfType(domains []types.CustomDomain, domainType types.DomainType) *string {
	for _, d := range domains {
		if d.Type == domainType {
			return &d.Domain
		}
	}
	return nil
}

// Legacy branding app domains may already contain a scheme; self-service ones never do.
func withScheme(domain string) string {
	if urlSchemeRegex.MatchString(domain) {
		return domain
	}
	return fmt.Sprintf("%v://%v", env.HostScheme(), domain)
}
