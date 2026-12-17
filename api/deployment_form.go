package api

import (
	"github.com/distr-sh/distr/internal/deploymentform"
	"github.com/google/uuid"
)

type DeploymentFormPreviewRequest struct {
	DeploymentTargetID     *uuid.UUID     `json:"deploymentTargetId,omitempty"`
	CustomerOrganizationID *uuid.UUID     `json:"customerOrganizationId,omitempty" description:"Scopes the secrets and license keys while the deployment target does not exist yet"` //nolint:lll
	DeploymentID           *uuid.UUID     `json:"deploymentId,omitempty" description:"The deployment whose latest revision the answers are carried over from"`                       //nolint:lll
	ApplicationVersionID   uuid.UUID      `json:"applicationVersionId"`
	FormState              map[string]any `json:"formState,omitempty" description:"The answers so far. Without them, the answers are carried over from the deployment, or start with the defaults for a new one"` //nolint:lll
}

type DeploymentFormPreviewResponse struct {
	Form            *DeploymentForm            `json:"form,omitempty" description:"Absent for a version without a configuration form"` //nolint:lll
	FormState       map[string]any             `json:"formState,omitempty"`
	LockedFields    []string                   `json:"lockedFields"`
	Errors          []DeploymentFormFieldError `json:"errors"`
	RenderError     string                     `json:"renderError,omitempty"`
	ValuesYaml      []byte                     `json:"valuesYaml,omitempty"`
	EnvFileData     []byte                     `json:"envFileData,omitempty"`
	SecretKeys      []string                   `json:"secretKeys"`
	LicenseKeyNames []string                   `json:"licenseKeyNames"`
}

type FormSpecPreviewRequest struct {
	FormSpec string `json:"formSpec" trim:"-"`
}

type DeploymentForm struct {
	Fields []DeploymentFormField `json:"fields"`
	Groups []DeploymentFormGroup `json:"groups"`
}

type DeploymentFormField struct {
	Name         string                    `json:"name"`
	Type         deploymentform.FieldType  `json:"type"`
	Label        string                    `json:"label,omitempty"`
	Description  string                    `json:"description,omitempty"`
	DefaultValue any                       `json:"defaultValue,omitempty"`
	Immutable    bool                      `json:"immutable"`
	Options      []DeploymentFormOption    `json:"options,omitempty"`
	Constraints  DeploymentFormConstraints `json:"constraints"`
}

type DeploymentFormOption struct {
	Value string `json:"value"`
	Label string `json:"label,omitempty"`
}

type DeploymentFormConstraints struct {
	Required  bool     `json:"required"`
	Min       *float64 `json:"min,omitempty"`
	Max       *float64 `json:"max,omitempty"`
	MinLength *int     `json:"minLength,omitempty"`
	MaxLength *int     `json:"maxLength,omitempty"`
	Pattern   string   `json:"pattern,omitempty"`
}

type DeploymentFormGroup struct {
	ID          string                   `json:"id"`
	Label       string                   `json:"label,omitempty"`
	Description string                   `json:"description,omitempty"`
	ShowIf      *DeploymentFormCondition `json:"showIf,omitempty"`
	Fields      []DeploymentFormField    `json:"fields"`
	Groups      []DeploymentFormGroup    `json:"groups"`
}

type DeploymentFormCondition struct {
	Field string `json:"field"`
	In    []any  `json:"in"`
}

type DeploymentFormFieldError struct {
	Path    string `json:"path"`
	Message string `json:"message"`
}
