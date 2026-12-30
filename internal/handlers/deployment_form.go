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

func renderDeploymentForm(r *http.Request) (respond.Responder, error) {
	ctx := r.Context()
	authInfo := auth.Authentication.Require(ctx)
	orgID := *authInfo.CurrentOrgID()

	request, resp := decodeJSON[api.DeploymentFormRenderRequest](r)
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

	if version.FormConfigurationData == nil {
		return formConfigurationNotFound, nil
	} else if configuration, err := deploymentform.ParseConfiguration(version.FormConfigurationData); err != nil {
		return nil, fmt.Errorf("failed to parse the form configuration of application version %v: %w", version.ID, err)
	} else if choices, err := deploymentFormChoices(ctx, orgID, customerOrgID); err != nil {
		return nil, err
	} else if previous, err := deploymentFormPrevious(ctx, existing); err != nil {
		return nil, err
	} else {
		result := deploymentform.Prepare(configuration, request.FormState, previous, choices)
		var valuesYaml, envFileData []byte
		var renderErr error
		if result.Valid() {
			valuesYaml, envFileData, renderErr = deploymentform.Render(
				app.Type, version.FormTemplateFileData, configuration, result.State, choices)
		}
		return respond.JSON(mapping.DeploymentFormToAPI(result, choices, valuesYaml, envFileData, renderErr)), nil
	}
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
// form configuration it was saved with, or nil for a deployment that has none yet.
func deploymentFormPrevious(
	ctx context.Context,
	deployment *types.DeploymentWithLatestRevision,
) (*deploymentform.Previous, error) {
	if deployment == nil || deployment.FormApplicationVersionID == nil {
		return nil, nil
	} else if version, err := db.GetApplicationVersion(ctx, *deployment.FormApplicationVersionID); err != nil {
		return nil, fmt.Errorf("failed to get the application version of the form state: %w", err)
	} else if configuration, err := deploymentform.ParseConfiguration(version.FormConfigurationData); err != nil {
		return nil, fmt.Errorf("failed to parse the form configuration of application version %v: %w", version.ID, err)
	} else if state, err := deploymentform.UnmarshalState(deployment.FormState); err != nil {
		return nil, fmt.Errorf("failed to read the form state of deployment %v: %w", deployment.ID, err)
	} else {
		return &deploymentform.Previous{Configuration: configuration, State: state}, nil
	}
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

	var configuration *deploymentform.Configuration
	if version.FormConfigurationData != nil {
		var err error
		if configuration, err = deploymentform.ParseConfiguration(version.FormConfigurationData); err != nil {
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
		if configuration == nil {
			return deploymentFormInputError{"this version has no configuration form, " +
				"so the deployment can only be updated to it with a manually edited configuration"}
		}
		result := deploymentform.Prepare(configuration, answers, previous, choices)
		if !result.Valid() {
			return deploymentFormInputError{
				"the configuration form needs to be completed: " + formErrorsMessage(result.Errors),
			}
		}
		valuesYaml, envFileData, err := deploymentform.Render(
			deploymentType, version.FormTemplateFileData, configuration, result.State, choices)
		if err != nil {
			return err
		}
		request.ValuesYaml, request.EnvFileData = valuesYaml, envFileData
		request.FormState, request.FormApplicationVersionID = result.State, &version.ID
	case types.DeploymentConfigurationModeManual:
		if configuration != nil && answers != nil {
			if result := deploymentform.Prepare(configuration, answers, previous, choices); result.Valid() {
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
