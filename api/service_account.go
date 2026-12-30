package api

import (
	"time"

	"github.com/distr-sh/distr/internal/types"
	"github.com/distr-sh/distr/internal/validation"
	"github.com/google/uuid"
)

type ServiceAccount struct {
	ID                     uuid.UUID   `json:"id"`
	CreatedAt              time.Time   `json:"createdAt"`
	Name                   string      `json:"name"`
	CustomerOrganizationID *uuid.UUID  `json:"customerOrganizationId,omitempty"`
	AccessToken            AccessToken `json:"accessToken"`
}

func (obj ServiceAccount) WithKey(key string) ServiceAccountWithKey {
	return ServiceAccountWithKey{obj, key}
}

type ServiceAccountWithKey struct {
	ServiceAccount
	Key string `json:"key"`
}

type CreateServiceAccountRequest struct {
	Name                   string                  `json:"name"`
	CustomerOrganizationID *uuid.UUID              `json:"customerOrganizationId"`
	ExpiresAt              *time.Time              `json:"expiresAt"`
	Scopes                 types.AccessTokenScopes `json:"scopes"`
}

func (r CreateServiceAccountRequest) Validate() error {
	if err := validateServiceAccountName(r.Name); err != nil {
		return err
	} else if err := validateAccessTokenExpiresAt(r.ExpiresAt); err != nil {
		return err
	}
	return validateAccessTokenScopes(r.Scopes)
}

type PatchServiceAccountRequest struct {
	Name string `json:"name"`
}

func (r PatchServiceAccountRequest) Validate() error {
	return validateServiceAccountName(r.Name)
}

func validateServiceAccountName(name string) error {
	if name == "" {
		return validation.NewValidationFailedError("name is required")
	}
	return nil
}
