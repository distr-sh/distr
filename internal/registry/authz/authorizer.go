package authz

import (
	"context"
	"errors"
	"fmt"

	"github.com/distr-sh/distr/internal/auth"
	"github.com/distr-sh/distr/internal/authn/authinfo"
	"github.com/distr-sh/distr/internal/db"
	"github.com/distr-sh/distr/internal/distrerr"
	"github.com/distr-sh/distr/internal/registry/name"
	"github.com/distr-sh/distr/internal/types"
	"github.com/opencontainers/go-digest"
)

type Action string

const (
	ActionRead  Action = "read"
	ActionWrite Action = "write"
	// ActionDelete needs the same permissions as ActionWrite, but is also allowed on a pull-through cache artifact.
	ActionDelete Action = "delete"
	ActionStat   Action = "stat"
	// ActionDiscover reads like ActionRead, but lists content rather than pulling it, which is why it stays held
	// to the entitlements for a controller whose organization lets controllers pull any artifact.
	ActionDiscover Action = "discover"
)

type Authorizer interface {
	Authorize(ctx context.Context, name string, action Action) error
	AuthorizeReference(ctx context.Context, name string, reference string, action Action) error
	AuthorizeBlob(ctx context.Context, name string, digest digest.Digest, action Action) error
	AuthorizeCatalog(ctx context.Context) error
}

type authorizer struct{}

func NewAuthorizer() Authorizer {
	return &authorizer{}
}

// requireScope returns the error for an access token without the registry scope the action needs, and nil for every
// other principal.
func requireScope(principal authinfo.AuthInfoWithOrganization, action Action) error {
	if !principal.IsAccessToken() {
		return nil
	}
	permission := types.AccessTokenPermissionWrite
	if action == ActionRead || action == ActionStat || action == ActionDiscover {
		permission = types.AccessTokenPermissionRead
	}
	if !principal.AccessTokenScopes().Allows(types.AccessTokenResourceRegistry, permission) {
		return NewErrAccessDenied(fmt.Sprintf(
			"access token does not have the scope %s",
			types.NewAccessTokenScope(types.AccessTokenResourceRegistry, permission),
		))
	}
	return nil
}

// orPublic answers a request whose access token lacks the scope as a request without credentials, since a host logged
// in to a registry domain sends its credentials for every repository on it. Only a refusal names the missing scope.
func orPublic(scopeErr, publicErr error) error {
	if errors.Is(publicErr, ErrAuthenticationRequired) {
		return scopeErr
	}
	return publicErr
}

// authorizeWrite verifies that the authenticated principal is allowed to perform write actions.
// Customer and partner users may never write, and vendor users require a role other than read-only.
func authorizeWrite(auth authinfo.AuthInfoWithOrganization) error {
	if auth.CurrentCustomerOrgID() != nil {
		return NewErrAccessDenied("customer user can not perform write action")
	}

	if auth.CurrentPartnerOrgID() != nil {
		return NewErrAccessDenied("partner user can not perform write action")
	}

	if auth.CurrentUserRole() == nil {
		return NewErrAccessDenied("user with no role can not perform write action")
	}

	if *auth.CurrentUserRole() == types.UserRoleReadOnly {
		return NewErrAccessDenied("read-only user can not perform write action")
	}

	return nil
}

// authorizeAnonymous is the only thing a request without credentials may do: read an artifact that
// its organization has made public.
func authorizeAnonymous(ctx context.Context, n *name.Name, action Action) error {
	if action != ActionRead && action != ActionStat && action != ActionDiscover {
		return ErrAuthenticationRequired
	} else if err := authorizeAnonymousOrganization(ctx, n); err != nil {
		return err
	} else if artifact, err := db.GetArtifactByName(ctx, n.OrgName, n.ArtifactName); err != nil {
		if errors.Is(err, distrerr.ErrNotFound) {
			return ErrAuthenticationRequired
		}
		return err
	} else if !artifact.Public {
		return ErrAuthenticationRequired
	} else if AnonymousLimitExceeded(ctx) {
		return ErrRateLimited
	}
	return nil
}

func authorizeAnonymousBlob(ctx context.Context, n *name.Name, digest digest.Digest, action Action) error {
	// The blob route carries the repository name, so an anonymous caller is held to the artifact
	// it names rather than to any artifact of the organization that references the digest.
	if action != ActionRead && action != ActionStat {
		return ErrAuthenticationRequired
	} else if err := authorizeAnonymousOrganization(ctx, n); err != nil {
		return err
	} else if belongs, err := db.ArtifactBlobBelongsToPublicArtifact(
		ctx, n.OrgName, n.ArtifactName, digest.String(),
	); err != nil {
		return err
	} else if !belongs {
		return ErrAuthenticationRequired
	} else if AnonymousLimitExceeded(ctx) {
		return ErrRateLimited
	}
	return nil
}

// authorizeAnonymousOrganization holds the public artifacts of a deleted organization, or of one whose
// subscription has expired, to the answer for an artifact that does not exist.
func authorizeAnonymousOrganization(ctx context.Context, n *name.Name) error {
	if org, err := db.GetOrganizationBySlug(ctx, n.OrgName); errors.Is(err, distrerr.ErrNotFound) {
		return ErrAuthenticationRequired
	} else if err != nil {
		return err
	} else if !org.HasActiveSubscription() {
		return ErrAuthenticationRequired
	}
	return nil
}

// authorizeOrganization reports whether the principal's organization owns the reference. A principal
// reading another organization's repository is held to authorizePublic, the check an anonymous caller
// gets, because a host logged in to a registry domain sends its credentials for every repository on it.
func authorizeOrganization(org *types.Organization, n *name.Name, authorizePublic func() error) (bool, error) {
	if org.Slug != nil && *org.Slug == n.OrgName {
		return true, nil
	} else if err := authorizePublic(); !errors.Is(err, ErrAuthenticationRequired) {
		return false, err
	} else if org.Slug == nil {
		return false, NewErrAccessDenied("organization has no slug")
	} else {
		return false, NewErrAccessDenied("organization slug does not match reference")
	}
}

func requiresEntitlement(principal authinfo.AuthInfoWithOrganization, action Action) bool {
	return principal.CurrentCustomerOrgID() != nil &&
		principal.CurrentOrg().HasFeature(types.FeatureLicensing) &&
		!isEntitlementBypassedForControllerPull(principal, action)
}

func isEntitlementBypassedForControllerPull(principal authinfo.AuthInfoWithOrganization, action Action) bool {
	return principal.CurrentDeploymentTargetID() != nil &&
		action != ActionDiscover &&
		principal.CurrentOrg().ControllerArtifactEntitlementBypassEnabled
}

// authorizeUpstreamWrite rejects a push to a pull-through cache artifact.
func authorizeUpstreamWrite(ctx context.Context, n *name.Name) error {
	if artifact, err := db.GetArtifactByName(ctx, n.OrgName, n.ArtifactName); err != nil {
		if !errors.Is(err, distrerr.ErrNotFound) {
			return err
		}
	} else if artifact.UpstreamURL != nil {
		return NewErrAccessDenied("cannot push to a pull-through cache artifact")
	}
	return nil
}

// Authorize implements ArtifactsAuthorizer.
func (a *authorizer) Authorize(ctx context.Context, nameStr string, action Action) error {
	n, err := name.Parse(nameStr)
	if err != nil {
		return err
	}

	principal, ok := auth.ArtifactsPrincipal(ctx)
	if !ok {
		return authorizeAnonymous(ctx, n, action)
	}

	if err := requireScope(principal, action); err != nil {
		return orPublic(err, authorizeAnonymous(ctx, n, action))
	}

	if action == ActionWrite || action == ActionDelete {
		if err := authorizeWrite(principal); err != nil {
			return err
		}
	}

	org := principal.CurrentOrg()
	if owned, err := authorizeOrganization(org, n, func() error {
		return authorizeAnonymous(ctx, n, action)
	}); !owned || err != nil {
		return err
	}

	if action == ActionWrite {
		return authorizeUpstreamWrite(ctx, n)
	}

	return nil
}

// AuthorizeReference implements ArtifactsAuthorizer.
func (a *authorizer) AuthorizeReference(ctx context.Context, nameStr string, reference string, action Action) error {
	n, err := name.Parse(nameStr)
	if err != nil {
		return err
	}

	principal, ok := auth.ArtifactsPrincipal(ctx)
	if !ok {
		return authorizeAnonymous(ctx, n, action)
	}

	if err := requireScope(principal, action); err != nil {
		return orPublic(err, authorizeAnonymous(ctx, n, action))
	}

	if action == ActionWrite || action == ActionDelete {
		if err := authorizeWrite(principal); err != nil {
			return err
		}
	}

	org := principal.CurrentOrg()
	if owned, err := authorizeOrganization(org, n, func() error {
		return authorizeAnonymous(ctx, n, action)
	}); !owned || err != nil {
		return err
	}

	if action == ActionWrite {
		return authorizeUpstreamWrite(ctx, n)
	}

	if requiresEntitlement(principal, action) {
		err := db.CheckEntitlementForArtifact(ctx,
			n.OrgName,
			n.ArtifactName,
			reference,
			*principal.CurrentCustomerOrgID(),
			*principal.CurrentOrgID(),
		)
		if errors.Is(err, distrerr.ErrForbidden) {
			return NewErrAccessDenied("entitlement required")
		} else if err != nil {
			return err
		}
	}

	return nil
}

// AuthorizeCatalog implements ArtifactsAuthorizer.
func (a *authorizer) AuthorizeCatalog(ctx context.Context) error {
	if principal, ok := auth.ArtifactsPrincipal(ctx); ok {
		return requireScope(principal, ActionDiscover)
	}
	return ErrAuthenticationRequired
}

// AuthorizeBlob implements ArtifactsAuthorizer.
func (a *authorizer) AuthorizeBlob(
	ctx context.Context,
	nameStr string,
	digest digest.Digest,
	action Action,
) error {
	n, err := name.Parse(nameStr)
	if err != nil {
		return err
	}

	principal, ok := auth.ArtifactsPrincipal(ctx)
	if !ok {
		return authorizeAnonymousBlob(ctx, n, digest, action)
	}

	if err := requireScope(principal, action); err != nil {
		return orPublic(err, authorizeAnonymousBlob(ctx, n, digest, action))
	}

	// For writes we skip ownership checks: the push may (re)associate this digest with the org, even if it already exists.
	if action == ActionWrite {
		return authorizeWrite(principal)
	}

	org := principal.CurrentOrg()
	if owned, err := authorizeOrganization(org, n, func() error {
		return authorizeAnonymousBlob(ctx, n, digest, action)
	}); !owned || err != nil {
		return err
	}

	// A pushing client stats every blob after uploading it and before any manifest references it.
	if action != ActionStat {
		if belongs, err := db.ArtifactBlobBelongsToOrg(ctx, org.ID, digest.String()); err != nil {
			return err
		} else if !belongs {
			return distrerr.ErrNotFound
		}
	}

	if requiresEntitlement(principal, action) {
		err := db.CheckEntitlementForArtifactBlob(
			ctx, digest.String(), n.ArtifactName, *principal.CurrentCustomerOrgID(), *principal.CurrentOrgID())
		if errors.Is(err, distrerr.ErrForbidden) {
			return NewErrAccessDenied("entitlement required")
		} else if err != nil {
			return err
		}
	}

	return nil
}
