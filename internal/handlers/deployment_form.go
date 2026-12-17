package handlers

import (
	"bytes"
	"context"
	"errors"
	"fmt"
	"net/http"
	"slices"
	"strings"

	"github.com/distr-sh/distr/api"
	"github.com/distr-sh/distr/internal/auth"
	"github.com/distr-sh/distr/internal/db"
	"github.com/distr-sh/distr/internal/deploymentform"
	"github.com/distr-sh/distr/internal/deploymentvalues"
	"github.com/distr-sh/distr/internal/distrerr"
	"github.com/distr-sh/distr/internal/mapping"
	"github.com/distr-sh/distr/internal/respond"
	"github.com/distr-sh/distr/internal/types"
	"github.com/google/uuid"
)

var applicationVersionDoesNotExist = respond.BadRequest("application version does not exist")

// deploymentFormInputError is what only a user can resolve, so that automatic updates wait for it.
type deploymentFormInputError struct{ message string }

func (e deploymentFormInputError) Error() string { return e.message }

func previewDeploymentForm(r *http.Request) (respond.Responder, error) {
	ctx := r.Context()
	authInfo := auth.Authentication.Require(ctx)
	orgID := *authInfo.CurrentOrgID()

	request, resp := decodeJSON[api.DeploymentFormPreviewRequest](r)
	if resp != nil {
		return resp, nil
	}

	var customerOrgID *uuid.UUID
	var existing *types.DeploymentWithLatestRevision
	if request.DeploymentTargetID != nil {
		if target, err := db.GetDeploymentTarget(
			ctx, *request.DeploymentTargetID, &orgID, authInfo.CurrentPartnerOrgID(),
		); errors.Is(err, distrerr.ErrNotFound) {
			return deploymentTargetDoesNotExist, nil
		} else if err != nil {
			return nil, fmt.Errorf("failed to get deployment target: %w", err)
		} else if !isDeploymentTargetVisible(ctx, target) {
			return deploymentTargetDoesNotExist, nil
		} else {
			customerOrgID = target.CustomerOrganizationID
			if request.DeploymentID != nil {
				if index := slices.IndexFunc(target.Deployments, func(d types.DeploymentWithLatestRevision) bool {
					return d.ID == *request.DeploymentID
				}); index < 0 {
					return respond.BadRequest("deployment target has no deployment with the specified ID"), nil
				} else {
					existing = &target.Deployments[index]
				}
			}
		}
	} else if request.DeploymentID != nil {
		return respond.BadRequest("deploymentId needs a deploymentTargetId"), nil
	} else if scope, resp, err := customerScope(ctx, request.CustomerOrganizationID); resp != nil || err != nil {
		return resp, err
	} else {
		customerOrgID = scope
	}

	app, err := db.GetApplicationForApplicationVersionID(ctx, request.ApplicationVersionID, orgID)
	if errors.Is(err, distrerr.ErrNotFound) {
		return applicationVersionDoesNotExist, nil
	} else if err != nil {
		return nil, fmt.Errorf("failed to get application: %w", err)
	} else if existing != nil && existing.Application.ID != app.ID {
		return respond.BadRequest("can not change application of existing deployment"), nil
	}
	version, err := accessibleApplicationVersion(ctx, app.ID, request.ApplicationVersionID)
	if errors.Is(err, distrerr.ErrNotFound) {
		return applicationVersionDoesNotExist, nil
	} else if err != nil {
		return nil, err
	}

	choices, err := deploymentFormChoices(ctx, orgID, customerOrgID)
	if err != nil {
		return nil, err
	}
	response := api.DeploymentFormPreviewResponse{
		LockedFields:    []string{},
		Errors:          []api.DeploymentFormFieldError{},
		SecretKeys:      choices.SecretKeys,
		LicenseKeyNames: choices.LicenseKeyNames,
	}
	if version.FormSpecData == nil {
		return respond.JSON(response), nil
	}

	spec, err := deploymentform.Parse(version.FormSpecData)
	if err != nil {
		return nil, fmt.Errorf("failed to parse the form spec of application version %v: %w", version.ID, err)
	}
	previous, err := deploymentFormPrevious(ctx, existing)
	if err != nil {
		return nil, err
	}
	result := deploymentform.Prepare(spec, request.FormState, previous, choices)
	response.Form = new(mapping.DeploymentFormToAPI(*spec))
	response.FormState = result.State
	response.LockedFields = append(response.LockedFields, result.Locked...)
	response.Errors = mapping.List(result.Errors, mapping.DeploymentFormFieldErrorToAPI)
	if result.Valid() {
		if valuesYaml, envFileData, err := renderDeploymentForm(app.Type, version, spec, result.State, choices); err != nil {
			response.RenderError = err.Error()
		} else {
			response.ValuesYaml = valuesYaml
			response.EnvFileData = envFileData
		}
	}
	return respond.JSON(response), nil
}

func deploymentFormChoices(
	ctx context.Context,
	orgID uuid.UUID,
	customerOrgID *uuid.UUID,
) (deploymentform.Choices, error) {
	if secrets, err := db.GetSecretsByScope(ctx, orgID, customerOrgID); err != nil {
		return deploymentform.Choices{}, fmt.Errorf("failed to get secrets: %w", err)
	} else if licenseKeys, err := db.GetLicenseKeysByScope(ctx, orgID, customerOrgID); err != nil {
		return deploymentform.Choices{}, fmt.Errorf("failed to get license keys: %w", err)
	} else {
		return choicesOf(secrets, licenseKeys), nil
	}
}

func choicesOf(secrets []types.SecretWithUpdatedBy, licenseKeys []types.LicenseKey) deploymentform.Choices {
	choices := deploymentform.Choices{
		SecretKeys:      make([]string, len(secrets)),
		LicenseKeyNames: make([]string, len(licenseKeys)),
	}
	for i, secret := range secrets {
		choices.SecretKeys[i] = secret.Key
	}
	for i, licenseKey := range licenseKeys {
		choices.LicenseKeyNames[i] = licenseKey.Name
	}
	return choices
}

// deploymentFormPrevious loads the form state of the latest revision of a deployment along with the
// spec it was saved with, or nil for a deployment that has none yet.
func deploymentFormPrevious(
	ctx context.Context,
	deployment *types.DeploymentWithLatestRevision,
) (*deploymentform.Previous, error) {
	if deployment == nil || deployment.FormApplicationVersionID == nil {
		return nil, nil
	} else if version, err := db.GetApplicationVersion(ctx, *deployment.FormApplicationVersionID); err != nil {
		return nil, fmt.Errorf("failed to get the application version of the form state: %w", err)
	} else if spec, err := deploymentform.Parse(version.FormSpecData); err != nil {
		return nil, fmt.Errorf("failed to parse the form spec of application version %v: %w", version.ID, err)
	} else if state, err := deploymentform.UnmarshalState(deployment.FormState); err != nil {
		return nil, fmt.Errorf("failed to read the form state of deployment %v: %w", deployment.ID, err)
	} else {
		return &deploymentform.Previous{Spec: spec, State: state}, nil
	}
}

// renderDeploymentForm returns the configuration a form state produces, as values for a Helm
// application or as an env file for a Docker one.
func renderDeploymentForm(
	deploymentType types.DeploymentType,
	version *types.ApplicationVersion,
	spec *deploymentform.Spec,
	state deploymentform.State,
	choices deploymentform.Choices,
) (valuesYaml []byte, envFileData []byte, err error) {
	data := deploymentform.TemplateData(
		spec, state, deploymentvalues.SecretReference, deploymentvalues.LicenseKeyReference)
	rendered, err := deploymentvalues.RenderForm(
		"template", version.TemplateFileData, data, choices.SecretKeys, choices.LicenseKeyNames)
	if err != nil {
		return nil, nil, fmt.Errorf("the template of this version cannot be rendered with these answers: %w", err)
	}
	if deploymentType == types.DeploymentTypeDocker {
		return nil, rendered, nil
	}
	return rendered, nil, nil
}

// resolveConfigurationMode keeps a deployment in form mode for a client that does not send the mode,
// as long as it sends the configuration of the latest revision unchanged or none at all.
func resolveConfigurationMode(
	request *api.DeploymentRequest,
	existing *types.DeploymentWithLatestRevision,
) types.DeploymentConfigurationMode {
	if request.ConfigurationMode != nil {
		return *request.ConfigurationMode
	} else if existing == nil || existing.ConfigurationMode != types.DeploymentConfigurationModeForm {
		return types.DeploymentConfigurationModeManual
	} else if (len(request.ValuesYaml) == 0 || bytes.Equal(request.ValuesYaml, existing.ValuesYaml)) &&
		(len(request.EnvFileData) == 0 || bytes.Equal(request.EnvFileData, existing.EnvFileData)) {
		return types.DeploymentConfigurationModeForm
	} else {
		return types.DeploymentConfigurationModeManual
	}
}

// applyDeploymentForm resolves the configuration mode of a request and the form state it saves.
//
// In form mode, it renders the configuration from the form state, replacing whatever configuration
// the request holds. In manual mode, it keeps the configuration and carries the form state along,
// replacing it only with answers the form accepts, so that switching back cannot get around the
// immutable fields.
//
// Every error it returns is meant for the user who made the request.
func applyDeploymentForm(
	request *api.DeploymentRequest,
	deploymentType types.DeploymentType,
	version *types.ApplicationVersion,
	existing *types.DeploymentWithLatestRevision,
	previous *deploymentform.Previous,
	choices deploymentform.Choices,
) error {
	mode := resolveConfigurationMode(request, existing)
	request.ConfigurationMode = &mode

	var spec *deploymentform.Spec
	if version.FormSpecData != nil {
		var err error
		if spec, err = deploymentform.Parse(version.FormSpecData); err != nil {
			return fmt.Errorf("the configuration form of this version is invalid: %w", err)
		}
	}

	answers := request.FormState
	request.FormState, request.FormApplicationVersionID = nil, nil
	if previous != nil && existing != nil {
		request.FormState, request.FormApplicationVersionID = previous.State, existing.FormApplicationVersionID
	}

	switch mode {
	case types.DeploymentConfigurationModeForm:
		if spec == nil {
			return deploymentFormInputError{"this version has no configuration form, " +
				"so the deployment can only be updated to it with a manually edited configuration"}
		}
		result := deploymentform.Prepare(spec, answers, previous, choices)
		if !result.Valid() {
			return deploymentFormInputError{
				"the configuration form needs to be completed: " + formErrorsMessage(result.Errors),
			}
		}
		valuesYaml, envFileData, err := renderDeploymentForm(deploymentType, version, spec, result.State, choices)
		if err != nil {
			return err
		}
		request.ValuesYaml, request.EnvFileData = valuesYaml, envFileData
		request.FormState, request.FormApplicationVersionID = result.State, &version.ID
	case types.DeploymentConfigurationModeManual:
		if spec != nil && answers != nil {
			if result := deploymentform.Prepare(spec, answers, previous, choices); result.Valid() {
				request.FormState, request.FormApplicationVersionID = result.State, &version.ID
			}
		}
	default:
		return fmt.Errorf("unknown configuration mode %q", mode)
	}
	return nil
}

func formErrorsMessage(fieldErrors []deploymentform.FieldError) string {
	messages := make([]string, len(fieldErrors))
	for i, fieldError := range fieldErrors {
		messages[i] = fieldError.Path + ": " + fieldError.Message
	}
	return strings.Join(messages, "; ")
}
