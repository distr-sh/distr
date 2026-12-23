package handlers

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"

	"github.com/distr-sh/distr/api"
	"github.com/distr-sh/distr/internal/auth"
	"github.com/distr-sh/distr/internal/chartdigest"
	internalctx "github.com/distr-sh/distr/internal/context"
	"github.com/distr-sh/distr/internal/db"
	"github.com/distr-sh/distr/internal/deploymentvalues"
	"github.com/distr-sh/distr/internal/distrerr"
	"github.com/distr-sh/distr/internal/mapping"
	"github.com/distr-sh/distr/internal/middleware"
	"github.com/distr-sh/distr/internal/respond"
	"github.com/distr-sh/distr/internal/types"
	"github.com/distr-sh/distr/internal/util"
	"github.com/google/uuid"
	"github.com/oaswrap/spec/adapter/chiopenapi"
	"github.com/oaswrap/spec/option"
)

func DeploymentsRouter(r chiopenapi.Router) {
	r.WithOptions(option.GroupTags("Deployments"))
	requireAccessTokenScope(r, types.AccessTokenResourceDeployments)
	r.Use(middleware.RequireOrgAndRole)
	r.With(middleware.RequireReadWriteOrAdmin, middleware.BlockSuperAdmin).
		Put("/", respond.Handler(putDeployment)).
		With(option.Description("Create a deployment, or update it when deploymentId is set. " +
			"The response has no body: read the new deployment " +
			"from GET /api/v1/deployment-targets/{deploymentTargetId}.")).
		With(option.Request(api.DeploymentRequest{})).
		With(option.Response(http.StatusNoContent, nil))
	r.With(middleware.RequireReadWriteOrAdmin, middleware.BlockSuperAdmin).
		Post("/form-render", respond.Handler(renderDeploymentForm)).
		With(option.Description("Fill in the form configuration of an application version with the answers " +
			"and render the configuration they produce, without saving anything. " +
			"The answers are carried over from deploymentId when formState is absent.")).
		With(option.Request(api.DeploymentFormRenderRequest{})).
		With(option.Response(http.StatusOK, api.DeploymentForm{}))
	r.With(respond.Middleware(deploymentMiddleware)).Route("/{deploymentId}", func(r chiopenapi.Router) {
		type DeploymentIDRequest struct {
			DeploymentID uuid.UUID `path:"deploymentId"`
		}

		type DeploymentTimeseriesRequest struct {
			DeploymentIDRequest
			TimeseriesRequest
		}

		type ResourceRequest struct {
			Resource []string `query:"resource" required:"true" description:"One or more names from GET logs/resources"`
		}

		r.Get("/revisions", respond.Handler(getDeploymentRevisions)).
			With(option.Description("Get the revisions of a deployment, newest first, " +
				"each with the latest status its controller reported")).
			With(option.Request(DeploymentIDRequest{})).
			With(option.Response(http.StatusOK, []api.DeploymentRevisionResponse{}))
		// These are read-only, controller-pushed timeseries that are safe to serve from the read-only db.
		r.With(middleware.UseReadonlyDB).Group(func(r chiopenapi.Router) {
			r.Get("/metrics", respond.Handler(getDeploymentMetrics)).
				With(option.Description("Get the latest resource metrics reported for a deployment")).
				With(option.Request(DeploymentIDRequest{})).
				With(option.Response(http.StatusOK, api.DeploymentResourceMetrics{}))
			r.Get("/logs", respond.Handler(getDeploymentLogsHandler)).
				With(option.Description("Get the container logs of a deployment")).
				With(option.Request(struct {
					DeploymentTimeseriesRequest
					ResourceRequest
				}{})).
				With(option.Response(http.StatusOK, []api.DeploymentLogRecord{}))
			r.Get("/logs/resources", respond.Handler(getDeploymentLogsResourcesHandler)).
				With(option.Description("Get the containers or Kubernetes resources " +
					"that have logs, for the resource parameter of GET logs")).
				With(option.Request(DeploymentIDRequest{})).
				With(option.Response(http.StatusOK, api.DeploymentLogRecordResourcesResponse{}))
			r.Get("/logs/export", respond.Handler(exportDeploymentLogsHandler)).
				With(option.Description("Export deployment logs")).
				With(option.Request(struct {
					DeploymentIDRequest
					ResourceRequest
					TimeseriesRangeRequest
				}{})).
				With(option.Response(http.StatusOK, nil, option.ContentType("text/plain")))
		})
		r.With(middleware.RequireReadWriteOrAdmin, middleware.BlockSuperAdmin).Group(func(r chiopenapi.Router) {
			r.Delete("/", respond.Handler(deleteDeployment)).
				With(option.Description("Delete a deployment")).
				With(option.Request(DeploymentIDRequest{}))
			r.With(middleware.AutoUpdatesFeatureMiddleware).
				Patch("/", respond.Handler(patchDeployment)).
				With(option.Description("Partially update a deployment")).
				With(option.Request(struct {
					DeploymentIDRequest
					api.PatchDeploymentRequest
				}{}))
		})
	})
}

func putDeployment(r *http.Request) (respond.Responder, error) {
	ctx := r.Context()
	if request, resp := decodeJSON[api.DeploymentRequest](r); resp != nil {
		return resp, nil
	} else if resp, err := runTx(ctx, func(ctx context.Context) (respond.Responder, error) {
		return saveDeployment(ctx, request)
	}); resp != nil || err != nil {
		return resp, err
	} else {
		// TODO: We might need to send a proper deployment object back, but not sure yet what it looks like
		return respond.NoContent(), nil
	}
}

func saveDeployment(ctx context.Context, request api.DeploymentRequest) (respond.Responder, error) {
	request.CreatedByUserAccountID = new(auth.Authentication.Require(ctx).CurrentUserID())
	request.Trigger = types.DeploymentRevisionTriggerUser

	if validationResult, resp, err := validateDeploymentRequest(ctx, &request); resp != nil || err != nil {
		return resp, err
	} else if err := setDeploymentRequestValuesHash(
		&request, validationResult.Secrets, validationResult.LicenseKeys,
	); err != nil {
		return deploymentValuesError(err, "invalid deployment values")
	} else if resp, err := createOrUpdateDeployment(ctx, &request, validationResult); resp != nil || err != nil {
		return resp, err
	} else if err := createDeploymentRevision(
		ctx, *auth.Authentication.Require(ctx).CurrentOrgID(), &request,
	); err != nil {
		return nil, err
	} else {
		return nil, nil
	}
}

func createDeploymentRevision(ctx context.Context, organizationID uuid.UUID, request *api.DeploymentRequest) error {
	if version, err := db.GetApplicationVersion(ctx, request.ApplicationVersionID); err != nil {
		return fmt.Errorf("failed to get application version: %w", err)
	} else if chartDigest, err := chartdigest.Resolve(ctx, organizationID, *version); err != nil {
		return fmt.Errorf("failed to resolve chart digest: %w", err)
	} else if _, err := db.CreateDeploymentRevision(ctx, request, chartDigest); err != nil {
		return fmt.Errorf("failed to create deployment revision: %w", err)
	} else {
		return nil
	}
}

func createOrUpdateDeployment(
	ctx context.Context,
	request *api.DeploymentRequest,
	validationResult *deploymentRequestValidationResult,
) (respond.Responder, error) {
	authInfo := auth.Authentication.Require(ctx)
	if request.DeploymentID == nil {
		// The docker controller skips a deployment without a docker type, and it cannot be set later.
		if validationResult.Target.Type == types.DeploymentTypeDocker && request.DockerType == nil {
			request.DockerType = new(types.DockerTypeCompose)
		}
		request.AutomaticApplicationUpdatesEnabled = &validationResult.AutomaticApplicationUpdatesEnabled
		if err := db.CreateDeployment(ctx, request); errors.Is(err, distrerr.ErrConflict) {
			return respond.BadRequest("release name must be unique per deployment target"), nil
		} else if err != nil {
			return nil, fmt.Errorf("failed to create deployment: %w", err)
		} else {
			return nil, nil
		}
	} else if deployment, err := db.GetDeployment(
		ctx,
		*request.DeploymentID,
		authInfo.CurrentUserID(),
		*authInfo.CurrentOrgID(),
		authInfo.CurrentCustomerOrgID(),
		authInfo.CurrentPartnerOrgID(),
	); err != nil {
		return nil, fmt.Errorf("failed to get deployment: %w", err)
	} else {
		if deployment.ApplicationEntitlementID == nil && request.ApplicationEntitlementID != nil {
			deployment.ApplicationEntitlementID = request.ApplicationEntitlementID
			if err := db.UpdateDeploymentEntitlement(ctx, deployment); err != nil {
				return nil, fmt.Errorf("failed to set entitlement for deployment: %w", err)
			}
		}
		if requested := request.AutomaticApplicationUpdatesEnabled; requested != nil &&
			deployment.AutomaticApplicationUpdatesEnabled != *requested {
			deployment.AutomaticApplicationUpdatesEnabled = *requested
			if err := db.UpdateDeploymentAutomaticApplicationUpdates(ctx, deployment); err != nil {
				return nil, fmt.Errorf("failed to set automatic updates for deployment: %w", err)
			}
		}
		return nil, nil
	}
}

func patchDeployment(r *http.Request) (respond.Responder, error) {
	ctx := r.Context()
	deployment := internalctx.GetDeployment(ctx)
	if patch, resp := decodeJSON[api.PatchDeploymentRequest](r); resp != nil {
		return resp, nil
	} else if patch.AutomaticApplicationUpdatesEnabled == nil {
		return respond.NoContent(), nil
	} else if resp, err := runTx(ctx, func(ctx context.Context) (respond.Responder, error) {
		return setDeploymentAutomaticUpdates(ctx, deployment, *patch.AutomaticApplicationUpdatesEnabled)
	}); resp != nil || err != nil {
		return resp, err
	} else {
		return respond.NoContent(), nil
	}
}

func setDeploymentAutomaticUpdates(
	ctx context.Context,
	deployment *types.Deployment,
	enabled bool,
) (respond.Responder, error) {
	authInfo := auth.Authentication.Require(ctx)
	if target, err := db.GetDeploymentTargetForDeploymentID(ctx, deployment.ID); err != nil {
		return nil, fmt.Errorf("failed to get deployment target: %w", err)
	} else if target.OrganizationID != *authInfo.CurrentOrgID() || !isDeploymentTargetVisible(ctx, target) {
		return deploymentNotFound, nil
	} else if index := slices.IndexFunc(target.Deployments, func(d types.DeploymentWithLatestRevision) bool {
		return d.ID == deployment.ID
	}); index < 0 {
		return deploymentNotFound, nil
	} else if application, err := db.GetApplication(
		ctx, target.Deployments[index].Application.ID, target.OrganizationID,
	); err != nil {
		return nil, fmt.Errorf("failed to get application: %w", err)
	} else if enabled && !automaticUpdatesAllowed(authInfo.CurrentOrg(), application) {
		return respond.BadRequest("this application does not allow automatic updates"), nil
	} else {
		if deployment.AutomaticApplicationUpdatesEnabled != enabled {
			deployment.AutomaticApplicationUpdatesEnabled = enabled
			if err := db.UpdateDeploymentAutomaticApplicationUpdates(ctx, deployment); err != nil {
				return nil, fmt.Errorf("failed to update deployment: %w", err)
			}
		}

		// Enabling has to catch the deployment up, otherwise it would stay behind until the next
		// version is created.
		if enabled {
			if err := triggerAutomaticUpdateOfDeployment(
				ctx, authInfo.CurrentOrg(), application.ID, deployment.ID, new(authInfo.CurrentUserID()),
			); err != nil {
				return nil, fmt.Errorf("failed to trigger automatic update: %w", err)
			}
		}
		return nil, nil
	}
}

func deleteDeployment(r *http.Request) (respond.Responder, error) {
	ctx := r.Context()
	auth := auth.Authentication.Require(ctx)
	deployment := internalctx.GetDeployment(ctx)
	if resp, err := runTx(ctx, func(ctx context.Context) (respond.Responder, error) {
		if target, err := db.GetDeploymentTargetForDeploymentID(ctx, deployment.ID); err != nil {
			return nil, fmt.Errorf("failed to get deployment target: %w", err)
		} else if target.OrganizationID != *auth.CurrentOrgID() || !isDeploymentTargetVisible(ctx, target) {
			return deploymentNotFound, nil
		} else if err := db.DeleteDeploymentWithID(ctx, deployment.ID); err != nil {
			return nil, fmt.Errorf("failed to delete deployment: %w", err)
		} else {
			return nil, nil
		}
	}); resp != nil || err != nil {
		return resp, err
	} else {
		return respond.NoContent(), nil
	}
}

// validateDeploymentRequest also completes the request: it fills in what an update keeps from the
// deployment and renders the configuration of a deployment in form mode.
func validateDeploymentRequest(
	ctx context.Context,
	request *api.DeploymentRequest,
) (*deploymentRequestValidationResult, respond.Responder, error) {
	auth := auth.Authentication.Require(ctx)
	orgId := *auth.CurrentOrgID()

	var entitlement *types.ApplicationEntitlement
	var app *types.Application
	var version *types.ApplicationVersion
	var target *types.DeploymentTargetFull
	var secrets []types.SecretWithUpdatedBy
	var licenseKeys []types.LicenseKey

	org := auth.CurrentOrg()
	var resp respond.Responder
	var err error

	if app, err = db.GetApplicationForApplicationVersionID(
		ctx, request.ApplicationVersionID, orgId,
	); errors.Is(err, distrerr.ErrNotFound) {
		return nil, respond.BadRequest("application does not exist"), nil
	} else if err != nil {
		return nil, nil, fmt.Errorf("failed to get application: %w", err)
	}

	if version, err = db.GetApplicationVersion(ctx, request.ApplicationVersionID); errors.Is(err, distrerr.ErrNotFound) {
		return nil, respond.BadRequest("application version does not exist"), nil
	} else if err != nil {
		return nil, nil, fmt.Errorf("failed to get application version: %w", err)
	}

	if target, err = db.GetDeploymentTarget(
		ctx,
		request.DeploymentTargetID,
		&orgId,
		auth.CurrentPartnerOrgID(),
	); errors.Is(err, distrerr.ErrNotFound) {
		return nil, deploymentTargetDoesNotExist, nil
	} else if err != nil {
		return nil, nil, fmt.Errorf("failed to get deployment target: %w", err)
	}

	if secrets, err = db.GetSecretsForDeploymentTarget(ctx, target.DeploymentTarget); err != nil {
		return nil, nil, fmt.Errorf("failed to get secrets: %w", err)
	}

	if licenseKeys, err = db.GetLicenseKeysForDeploymentTarget(ctx, target.DeploymentTarget); err != nil {
		return nil, nil, fmt.Errorf("failed to get license keys: %w", err)
	}

	var existingDeployment *types.DeploymentWithLatestRevision
	if request.DeploymentID != nil {
		for _, d := range target.Deployments {
			if d.ID == *request.DeploymentID {
				existingDeployment = &d
				break
			}
		}
		if existingDeployment == nil {
			return nil, respond.BadRequest("deployment target has no deployment with the specified ID"), nil
		}
	}

	if existingDeployment != nil {
		if request.ApplicationEntitlementID == nil {
			if existingDeployment.ApplicationEntitlementID != nil {
				request.ApplicationEntitlementID = existingDeployment.ApplicationEntitlementID
			}
		} else if existingDeployment.ApplicationEntitlementID == nil {
			// Allow setting an entitlement once when the existing deployment has no entitlement but the request provides one.
		} else if *request.ApplicationEntitlementID != *existingDeployment.ApplicationEntitlementID {
			return nil, respond.BadRequest("can not update entitlement"), nil
		}

		if existingDeployment.Application.ID != app.ID {
			return nil, respond.BadRequest("can not change application of existing deployment"), nil
		}
	}

	if entitlement, resp, err = resolveDeploymentEntitlement(ctx, *request, org); resp != nil || err != nil {
		return nil, resp, err
	}

	automaticUpdates := util.PtrDerefOrDefault(request.AutomaticApplicationUpdatesEnabled)
	var currentVersionID *uuid.UUID
	if existingDeployment != nil {
		currentVersionID = &existingDeployment.ApplicationVersionID
		if request.AutomaticApplicationUpdatesEnabled == nil {
			automaticUpdates = existingDeployment.AutomaticApplicationUpdatesEnabled &&
				automaticUpdatesAllowed(org, app)
		}
	}

	if resp := validateDeploymentRequestEntitlement(
		ctx, *request, entitlement, app, target, existingDeployment,
	); resp != nil {
		return nil, resp, nil
	} else if resp := validateDeploymentRequestDeploymentType(target, app); resp != nil {
		return nil, resp, nil
	} else if resp := validateDeploymentRequestDeploymentTarget(ctx, *request, target); resp != nil {
		return nil, resp, nil
	} else if resp, err := completeDeploymentConfiguration(
		ctx, request, app.Type, version, existingDeployment, secrets, licenseKeys,
	); resp != nil || err != nil {
		return nil, resp, err
	} else if resp := validateAutomaticApplicationUpdates(
		request.ApplicationVersionID, currentVersionID, automaticUpdates, entitlement, app, org,
	); resp != nil {
		return nil, resp, nil
	} else {
		return &deploymentRequestValidationResult{
			Target:                             target.DeploymentTarget,
			Secrets:                            secrets,
			LicenseKeys:                        licenseKeys,
			AutomaticApplicationUpdatesEnabled: automaticUpdates,
		}, nil, nil
	}
}

// validateAutomaticApplicationUpdates keeps a deployment with automatic updates on the newest
// version the customer is entitled to, so that the next update does not immediately supersede the
// revision this request creates. A deployment may stay on the version it is on, which is behind
// when an automatic update is waiting for answers to the new version's configuration form.
func validateAutomaticApplicationUpdates(
	applicationVersionID uuid.UUID,
	currentVersionID *uuid.UUID,
	enabled bool,
	entitlement *types.ApplicationEntitlement,
	app *types.Application,
	org *types.Organization,
) respond.Responder {
	if !enabled {
		return nil
	}
	if !org.HasFeature(types.FeatureAutoUpdates) {
		return respond.BadRequest("automatic updates are not enabled for this organization")
	}
	if !automaticUpdatesAllowed(org, app) {
		return respond.BadRequest("this application does not allow automatic updates")
	}
	if currentVersionID != nil && *currentVersionID == applicationVersionID {
		return nil
	}
	versions := app.Versions
	if entitlement != nil && len(entitlement.Versions) > 0 {
		versions = entitlement.Versions
	}
	latest := types.LatestApplicationVersion(
		types.ApplicationVersionComparator(app.VersioningStrategy, app.Versions),
		versions,
	)
	if latest == nil || latest.ID != applicationVersionID {
		return respond.BadRequest("a deployment with automatic updates must use the latest application version")
	}
	return nil
}

type deploymentRequestValidationResult struct {
	Target                             types.DeploymentTarget
	Secrets                            []types.SecretWithUpdatedBy
	LicenseKeys                        []types.LicenseKey
	AutomaticApplicationUpdatesEnabled bool
}

func setDeploymentRequestValuesHash(
	request *api.DeploymentRequest,
	secrets []types.SecretWithUpdatedBy,
	licenseKeys []types.LicenseKey,
) error {
	hash, err := deploymentvalues.RenderAndHash(request, secrets, licenseKeys)
	if err != nil {
		return err
	}
	request.ValuesHash = hash[:]
	return nil
}

func resolveDeploymentEntitlement(
	ctx context.Context,
	request api.DeploymentRequest,
	org *types.Organization,
) (*types.ApplicationEntitlement, respond.Responder, error) {
	if !org.HasFeature(types.FeatureLicensing) {
		if request.ApplicationEntitlementID != nil {
			return nil, respond.BadRequest("unexpected applicationEntitlementId"), nil
		}
		return nil, nil, nil
	}

	authInfo := auth.Authentication.Require(ctx)

	if request.ApplicationEntitlementID != nil {
		if entitlement, err := db.GetApplicationEntitlementByID(
			ctx, *request.ApplicationEntitlementID,
		); errors.Is(err, distrerr.ErrNotFound) {
			return nil, entitlementDoesNotExist, nil
		} else if err != nil {
			return nil, nil, fmt.Errorf("failed to get application entitlement: %w", err)
		} else {
			return entitlement, nil, nil
		}
	}

	if authInfo.CurrentCustomerOrgID() != nil {
		if entitlements, err := db.GetApplicationEntitlementsWithOrganizationID(
			ctx, *authInfo.CurrentOrgID(), nil,
		); err != nil {
			return nil, nil, fmt.Errorf("failed to get application entitlements: %w", err)
		} else if len(entitlements) > 0 {
			// entitlement ID is required for customer but optional for vendor
			return nil, respond.BadRequest("applicationEntitlementId is required"), nil
		}
	}

	return nil, nil, nil
}

var (
	entitlementDoesNotExist = respond.BadRequest("entitlement does not exist")
	invalidEntitlement      = respond.BadRequest("invalid entitlement")
)

func validateDeploymentRequestEntitlement(
	ctx context.Context,
	request api.DeploymentRequest,
	entitlement *types.ApplicationEntitlement,
	app *types.Application,
	target *types.DeploymentTargetFull,
	deployment *types.DeploymentWithLatestRevision,
) respond.Responder {
	if entitlement != nil {
		auth := auth.Authentication.Require(ctx)

		if entitlement.OrganizationID != *auth.CurrentOrgID() {
			return entitlementDoesNotExist
		}
		if entitlement.CustomerOrganizationID == nil {
			return invalidEntitlement
		}
		if auth.CurrentCustomerOrgID() != nil && *entitlement.CustomerOrganizationID != *auth.CurrentCustomerOrgID() {
			return entitlementDoesNotExist
		}
		if target.CustomerOrganizationID == nil || *target.CustomerOrganizationID != *entitlement.CustomerOrganizationID {
			return invalidEntitlement
		}
		if len(entitlement.Versions) > 0 && !entitlement.HasVersionWithID(request.ApplicationVersionID) {
			return invalidEntitlement
		}
		if app.ID != entitlement.ApplicationID {
			return invalidEntitlement
		}
		if deployment != nil && deployment.Application.ID != entitlement.ApplicationID {
			return respond.BadRequest("entitlement and deployment have applicationId mismatch")
		}
	}
	return nil
}

func validateDeploymentRequestDeploymentType(
	target *types.DeploymentTargetFull,
	application *types.Application,
) respond.Responder {
	if target.Type != application.Type {
		return respond.BadRequest("application and deployment target must have the same type")
	}
	return nil
}

var deploymentTargetDoesNotExist = respond.BadRequest("deployment target does not exist")

func validateDeploymentRequestDeploymentTarget(
	ctx context.Context,
	request api.DeploymentRequest,
	target *types.DeploymentTargetFull,
) respond.Responder {
	if !isDeploymentTargetVisible(ctx, target) {
		return deploymentTargetDoesNotExist
	}

	if request.DeploymentID == nil && len(target.Deployments) > 0 {
		if err := target.ControllerVersion.CheckMultiDeploymentSupported(); err != nil {
			return respond.BadRequest(err.Error())
		}
	}

	if request.IgnoreRevisionSkew && target.Type != types.DeploymentTypeKubernetes {
		return respond.BadRequest("IgnoreRevisionSkew is only supported for Kubernetes deployments")
	}

	return nil
}

func completeDeploymentConfiguration(
	ctx context.Context,
	request *api.DeploymentRequest,
	deploymentType types.DeploymentType,
	version *types.ApplicationVersion,
	existing *types.DeploymentWithLatestRevision,
	secrets []types.SecretWithUpdatedBy,
	licenseKeys []types.LicenseKey,
) (respond.Responder, error) {
	if previous, err := deploymentFormPrevious(ctx, existing); err != nil {
		return nil, err
	} else if err := applyDeploymentForm(
		request, deploymentType, version, existing, previous, choicesOf(secrets, licenseKeys),
	); err != nil {
		return respond.BadRequest(err.Error()), nil
	} else {
		return validateDeploymentRequestValues(*request, version, secrets, licenseKeys)
	}
}

func validateDeploymentRequestValues(
	deploymentRequest api.DeploymentRequest,
	appVersion *types.ApplicationVersion,
	secrets []types.SecretWithUpdatedBy,
	licenseKeys []types.LicenseKey,
) (respond.Responder, error) {
	if deploymentValues, err := deploymentvalues.ParsedValuesFileReplaceSecrets(
		&deploymentRequest, secrets, licenseKeys,
	); err != nil {
		return deploymentValuesError(err, "invalid values")
	} else if appVersionValues, err := appVersion.ParsedValuesFile(); err != nil {
		return nil, fmt.Errorf("failed to parse values file of application version: %w", err)
	} else if _, err := util.MergeAllRecursive(appVersionValues, deploymentValues); err != nil {
		return respond.BadRequest(fmt.Sprintf("values cannot be merged with base: %v", err)), nil
	} else if _, err := deploymentvalues.EnvFileReplaceSecrets(&deploymentRequest, secrets, licenseKeys); err != nil {
		return deploymentValuesError(err, "invalid env file")
	} else {
		return nil, nil
	}
}

// deploymentValuesError answers an invalid template with 400 and treats every other error as
// unexpected.
func deploymentValuesError(err error, clientMsg string) (respond.Responder, error) {
	if errors.Is(err, deploymentvalues.ErrInvalidTemplate) {
		return respond.BadRequest(fmt.Sprintf("%s: %v", clientMsg, err)), nil
	} else {
		return nil, fmt.Errorf("%s: %w", clientMsg, err)
	}
}

func getDeploymentRevisions(r *http.Request) (respond.Responder, error) {
	ctx := r.Context()
	deployment := internalctx.GetDeployment(ctx)
	authInfo := auth.Authentication.Require(ctx)
	if revisions, err := db.GetDeploymentRevisions(ctx, deployment.ID); err != nil {
		return nil, fmt.Errorf("failed to get deployment revisions: %w", err)
	} else {
		return respond.JSON(mapping.List(revisions, mapping.DeploymentRevisionToAPI(
			authInfo.CurrentCustomerOrgID(),
			authInfo.CurrentPartnerOrgID(),
		))), nil
	}
}

func getDeploymentMetrics(r *http.Request) (respond.Responder, error) {
	ctx := r.Context()
	deployment := internalctx.GetDeployment(ctx)
	if metrics, err := db.GetLatestDeploymentMetricsForDeploymentID(ctx, deployment.ID); err != nil {
		return nil, fmt.Errorf("failed to get deployment resource metrics: %w", err)
	} else if metrics == nil {
		return respond.NoContent(), nil
	} else {
		return respond.JSON(mapping.DeploymentMetricsToAPI(*metrics)), nil
	}
}

func deploymentMiddleware(r *http.Request) (*http.Request, respond.Responder, error) {
	ctx := r.Context()
	auth := auth.Authentication.Require(ctx)
	if deploymentId, err := uuid.Parse(r.PathValue("deploymentId")); err != nil {
		return nil, deploymentNotFound, nil
	} else if deployment, err := db.GetDeployment(
		ctx,
		deploymentId,
		auth.CurrentUserID(),
		*auth.CurrentOrgID(),
		auth.CurrentCustomerOrgID(),
		auth.CurrentPartnerOrgID(),
	); errors.Is(err, distrerr.ErrNotFound) {
		return nil, deploymentNotFound, nil
	} else if err != nil {
		return nil, nil, fmt.Errorf("failed to get deployment: %w", err)
	} else {
		return r.WithContext(internalctx.WithDeployment(ctx, deployment)), nil, nil
	}
}
