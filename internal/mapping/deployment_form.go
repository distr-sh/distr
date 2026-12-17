package mapping

import (
	"github.com/distr-sh/distr/api"
	"github.com/distr-sh/distr/internal/deploymentform"
)

func DeploymentFormToAPI(spec deploymentform.Spec) api.DeploymentForm {
	return api.DeploymentForm{
		Fields: List(spec.Fields, deploymentFormFieldToAPI),
		Groups: List(spec.Groups, deploymentFormGroupToAPI),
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

func DeploymentFormFieldErrorToAPI(fieldError deploymentform.FieldError) api.DeploymentFormFieldError {
	return api.DeploymentFormFieldError(fieldError)
}
