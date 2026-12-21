package mapping

import (
	"github.com/distr-sh/distr/api"
	"github.com/distr-sh/distr/internal/deploymentform"
)

func DeploymentFormConfigurationToAPI(configuration deploymentform.Configuration) api.DeploymentFormConfiguration {
	return api.DeploymentFormConfiguration{
		Fields: List(configuration.Fields, deploymentFormFieldToAPI),
		Groups: List(configuration.Groups, deploymentFormGroupToAPI),
	}
}

func deploymentFormFieldToAPI(field deploymentform.Field) api.DeploymentFormField {
	return api.DeploymentFormField{
		Name:         field.Name,
		Type:         field.Type,
		Label:        field.Label,
		Description:  field.Description,
		DefaultValue: field.DefaultValue,
		Immutable:    field.Immutable,
		Options:      List(field.Options, deploymentFormOptionToAPI),
		Constraints:  api.DeploymentFormConstraints(field.Constraints),
	}
}

func deploymentFormOptionToAPI(option deploymentform.Option) api.DeploymentFormOption {
	return api.DeploymentFormOption(option)
}

func deploymentFormGroupToAPI(group deploymentform.Group) api.DeploymentFormGroup {
	return api.DeploymentFormGroup{
		ID:          group.ID,
		Label:       group.Label,
		Description: group.Description,
		ShowIf:      PtrOrNil(group.ShowIf, deploymentFormConditionToAPI),
		Fields:      List(group.Fields, deploymentFormFieldToAPI),
		Groups:      List(group.Groups, deploymentFormGroupToAPI),
	}
}

func deploymentFormConditionToAPI(condition deploymentform.Condition) api.DeploymentFormCondition {
	return api.DeploymentFormCondition(condition)
}

// DeploymentFormToAPI combines the resolved form state with the configuration it renders, which is
// nil while the state has errors.
func DeploymentFormToAPI(
	result deploymentform.Result,
	choices deploymentform.Choices,
	valuesYaml, envFileData []byte,
	renderErr error,
) api.DeploymentForm {
	form := api.DeploymentForm{
		FormState:       result.State,
		LockedFields:    append([]string{}, result.Locked...),
		Errors:          List(result.Errors, deploymentFormFieldErrorToAPI),
		ValuesYaml:      valuesYaml,
		EnvFileData:     envFileData,
		SecretKeys:      choices.SecretKeys,
		LicenseKeyNames: choices.LicenseKeyNames,
	}
	if renderErr != nil {
		form.RenderError = renderErr.Error()
	}
	return form
}

func deploymentFormFieldErrorToAPI(fieldError deploymentform.FieldError) api.DeploymentFormFieldError {
	return api.DeploymentFormFieldError(fieldError)
}
