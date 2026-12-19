package handlers

import (
	"context"
	"errors"
	"fmt"
	"net/http"

	"github.com/distr-sh/distr/api"
	"github.com/distr-sh/distr/internal/auth"
	"github.com/distr-sh/distr/internal/billing"
	"github.com/distr-sh/distr/internal/controllermanifest"
	"github.com/distr-sh/distr/internal/db"
	"github.com/distr-sh/distr/internal/dbcrypto"
	"github.com/distr-sh/distr/internal/distrerr"
	"github.com/distr-sh/distr/internal/mapping"
	"github.com/distr-sh/distr/internal/middleware"
	"github.com/distr-sh/distr/internal/respond"
	"github.com/distr-sh/distr/internal/types"
	"github.com/distr-sh/distr/internal/util"
	"github.com/distr-sh/distr/internal/validation"
	"github.com/oaswrap/spec/adapter/chiopenapi"
	"github.com/oaswrap/spec/option"
)

func OrganizationRouter(r chiopenapi.Router) {
	r.WithOptions(option.GroupTags("Organizations"))
	r.Use(middleware.RequireOrgAndRole)

	r.Group(WithAccessTokenScope(types.AccessTokenResourceSettings, organizationSettingsRouter))

	r.With(
		middleware.RequireNonAccessToken,
		middleware.RequireVendor,
		middleware.RequireAdmin,
		middleware.BlockCrossOrganizationAction,
		middleware.BlockSuperAdminUnlessOrganizationExpired,
	).
		Delete("/", respond.Handler(deleteOrganizationHandler)).
		With(option.Description("Delete current organization")).
		With(option.Hidden(true))

	r.Route("/branding", WithAccessTokenScope(types.AccessTokenResourceBranding, OrganizationBrandingRouter))
}

func organizationSettingsRouter(r chiopenapi.Router) {
	r.Get("/", respond.Handler(getOrganization)).
		With(option.Description("Get current organization")).
		With(option.Response(http.StatusOK, api.OrganizationResponse{}))

	r.With(
		middleware.BlockSuperAdmin,
		middleware.RequireVendor,
		middleware.RequireAdmin,
		middleware.RequireActiveSubscription,
	).
		Put("/", respond.Handler(updateOrganization)).
		With(option.Description("Update current organization")).
		With(option.Request(api.UpdateOrganizationRequest{})).
		With(option.Response(http.StatusOK, api.OrganizationResponse{}))

	r.Route("/webhook", func(r chiopenapi.Router) {
		r.Use(middleware.RequireVendor, middleware.VendorBillingFeatureMiddleware, middleware.RequireActiveSubscription)

		r.Get("/", respond.Handler(getOrganizationWebhook)).
			With(option.Description("Get vendor webhook configuration status")).
			With(option.Response(http.StatusOK, api.OrganizationWebhookResponse{}))

		r.With(middleware.RequireAdmin, middleware.BlockSuperAdmin).
			Put("/", respond.Handler(updateOrganizationWebhook)).
			With(option.Description("Set vendor Stripe webhook secret")).
			With(option.Request(api.UpdateOrganizationWebhookRequest{}))
	})
}

func getOrganization(r *http.Request) (respond.Responder, error) {
	ctx := r.Context()
	return organizationResponse(ctx, *auth.Authentication.Require(ctx).CurrentOrg())
}

func organizationResponse(ctx context.Context, org types.Organization) (respond.Responder, error) {
	if billableUserCount, err := db.CountBillableUserAccountsByOrgID(ctx, org.ID); err != nil {
		return nil, fmt.Errorf("failed to count billable user accounts: %w", err)
	} else if customerOrgCount, err := db.CountCustomerOrganizationsByOrganizationID(ctx, org.ID); err != nil {
		return nil, fmt.Errorf("failed to count customer organizations: %w", err)
	} else if branding, err := db.GetOrganizationBranding(ctx, org.ID); err != nil &&
		!errors.Is(err, distrerr.ErrNotFound) {
		return nil, fmt.Errorf("failed to get organization branding: %w", err)
	} else {
		repository := controllermanifest.DefaultImageRepository(ctx, org.ID, branding)
		return respond.JSON(mapping.OrganizationToAPI(org, billableUserCount, customerOrgCount, repository)), nil
	}
}

var slugNotAvailable = respond.BadRequest("Slug is not available")

func updateOrganization(r *http.Request) (respond.Responder, error) {
	ctx := r.Context()
	auth := auth.Authentication.Require(ctx)

	body, resp := decodeJSON[api.UpdateOrganizationRequest](r)
	if resp != nil {
		return resp, nil
	}
	body.Normalize()
	var org *types.Organization
	if resp := validateOrganizationRequest(body); resp != nil {
		return resp, nil
	} else if err := body.ValidateControllerImageRepository(); err != nil {
		return respond.BadRequest(err.Error()), nil
	} else if resp, err := runTxRR(ctx, func(ctx context.Context) (respond.Responder, error) {
		var err error
		if org, err = db.GetOrganizationByID(ctx, *auth.CurrentOrgID()); err != nil {
			return nil, fmt.Errorf("failed to get organization: %w", err)
		} else if org.Slug != nil && *org.Slug != "" && (body.Slug == nil || *body.Slug == "") {
			return respond.BadRequest("slug can not get unset"), nil
		} else if err := applyOrganizationUpdate(ctx, org, body); errors.Is(err, distrerr.ErrConflict) {
			return slugNotAvailable, nil
		} else if err != nil {
			return nil, fmt.Errorf("failed to update organization: %w", err)
		} else {
			return nil, nil
		}
	}); resp != nil || err != nil {
		return resp, err
	} else {
		return organizationResponse(ctx, *org)
	}
}

func validateOrganizationRequest(organization api.UpdateOrganizationRequest) respond.Responder {
	if organization.Name == "" {
		return respond.BadRequest("name is required")
	}
	if organization.Slug != nil {
		if err := validation.ValidateSlug(*organization.Slug); err != nil {
			return respond.BadRequest(err.Error())
		}
	}
	return nil
}

func applyOrganizationUpdate(
	ctx context.Context,
	org *types.Organization,
	request api.UpdateOrganizationRequest,
) error {
	needsUpdate := false

	if org.Name != request.Name {
		org.Name = request.Name
		needsUpdate = true
	}

	if !util.PtrEq(org.Slug, request.Slug) {
		org.Slug = request.Slug
		needsUpdate = true
	}

	if !util.PtrEq(org.DockerPreConnectScript, request.DockerPreConnectScript) {
		org.DockerPreConnectScript = request.DockerPreConnectScript
		needsUpdate = true
	}

	if !util.PtrEq(org.DockerPostConnectScript, request.DockerPostConnectScript) {
		org.DockerPostConnectScript = request.DockerPostConnectScript
		needsUpdate = true
	}

	if !util.PtrEq(org.ControllerImageRepository, request.ControllerImageRepository) {
		org.ControllerImageRepository = request.ControllerImageRepository
		needsUpdate = true
	}

	if request.ControllerArtifactEntitlementBypassEnabled != org.ControllerArtifactEntitlementBypassEnabled {
		org.ControllerArtifactEntitlementBypassEnabled = request.ControllerArtifactEntitlementBypassEnabled
		needsUpdate = true
	}

	if request.DockerConnectScriptIsSudo != org.DockerConnectScriptIsSudo {
		org.DockerConnectScriptIsSudo = request.DockerConnectScriptIsSudo
		needsUpdate = true
	}

	if !util.PtrEq(org.KubernetesPreConnectScript, request.KubernetesPreConnectScript) {
		org.KubernetesPreConnectScript = request.KubernetesPreConnectScript
		needsUpdate = true
	}

	if !util.PtrEq(org.KubernetesPostConnectScript, request.KubernetesPostConnectScript) {
		org.KubernetesPostConnectScript = request.KubernetesPostConnectScript
		needsUpdate = true
	}

	if request.ArtifactVersionMutable != org.HasFeature(types.FeatureArtifactVersionMutable) {
		org.SetFeature(types.FeatureArtifactVersionMutable, request.ArtifactVersionMutable)
		needsUpdate = true
	}

	if request.PrePostScriptsEnabled != org.HasFeature(types.FeaturePrePostScripts) {
		org.SetFeature(types.FeaturePrePostScripts, request.PrePostScriptsEnabled)
		needsUpdate = true
	}

	if needsUpdate {
		return db.UpdateOrganization(ctx, org)
	}

	return nil
}

func deleteOrganizationHandler(r *http.Request) (respond.Responder, error) {
	ctx := r.Context()
	auth := auth.Authentication.Require(ctx)

	if resp, err := runTx(ctx, func(ctx context.Context) (respond.Responder, error) {
		if stripeSubscriptionID, err := db.SetOrganizationDeletedAtNow(ctx, *auth.CurrentOrgID()); err != nil {
			return nil, fmt.Errorf("could not soft-delete organization: %w", err)
		} else if stripeSubscriptionID != nil && *stripeSubscriptionID != "" {
			if err := billing.CancelSubscription(ctx, *stripeSubscriptionID); err != nil {
				return nil, fmt.Errorf("could not cancel stripe subscription: %w", err)
			}
		}
		return nil, nil
	}); resp != nil || err != nil {
		return resp, err
	} else {
		return respond.NoContent(), nil
	}
}

func getOrganizationWebhook(r *http.Request) (respond.Responder, error) {
	authCtx := auth.Authentication.Require(r.Context())
	return respond.JSON(api.OrganizationWebhookResponse{
		Configured: authCtx.CurrentOrg().StripeWebhookSecretConfigured,
	}), nil
}

func updateOrganizationWebhook(r *http.Request) (respond.Responder, error) {
	ctx := r.Context()
	authCtx := auth.Authentication.Require(ctx)

	if body, resp := decodeJSON[api.UpdateOrganizationWebhookRequest](r); resp != nil {
		return resp, nil
	} else if err := body.Validate(); err != nil {
		return respond.BadRequest(err.Error()), nil
	} else {
		secret := dbcrypto.StringPtr(body.WebhookSecret)
		if err := db.SetOrganizationStripeWebhookSecret(ctx, *authCtx.CurrentOrgID(), secret); err != nil {
			return nil, fmt.Errorf("failed to update stripe webhook secret: %w", err)
		} else {
			return respond.NoContent(), nil
		}
	}
}
