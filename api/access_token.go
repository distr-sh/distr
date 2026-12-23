package api

import (
	"fmt"
	"time"

	"github.com/distr-sh/distr/internal/types"
	"github.com/distr-sh/distr/internal/validation"
	"github.com/google/uuid"
)

type AccessToken struct {
	ID         uuid.UUID               `json:"id"`
	KeyID      string                  `json:"keyId"`
	CreatedAt  time.Time               `json:"createdAt"`
	LastUsedAt *time.Time              `json:"lastUsedAt,omitempty"`
	Label      *string                 `json:"label,omitempty"`
	UserRole   *types.UserRole         `json:"userRole,omitempty"`
	Scopes     types.AccessTokenScopes `json:"scopes"`
	LegacyKey  *AccessTokenLegacyKey   `json:"legacyKey,omitempty"`
	Secrets    []AccessTokenSecret     `json:"secrets"`
}

type AccessTokenSecret struct {
	Slot       types.AccessTokenSecretSlot `json:"slot"`
	CreatedAt  time.Time                   `json:"createdAt"`
	ExpiresAt  *time.Time                  `json:"expiresAt,omitempty"`
	LastUsedAt *time.Time                  `json:"lastUsedAt,omitempty"`
}

// AccessTokenLegacyKey is present while the key authenticates on its own, which is the format that
// predates secrets. Its KeyID is the hex encoding the token was issued in, so it differs from the
// one every other credential of the same token is shown with.
type AccessTokenLegacyKey struct {
	KeyID      string     `json:"keyId"`
	CreatedAt  time.Time  `json:"createdAt"`
	ExpiresAt  *time.Time `json:"expiresAt,omitempty"`
	LastUsedAt *time.Time `json:"lastUsedAt,omitempty"`
}

func (obj AccessToken) WithKey(key string) AccessTokenWithKey {
	return AccessTokenWithKey{obj, key}
}

type AccessTokenWithKey struct {
	AccessToken
	Key string `json:"key"`
}

type CreateAccessTokenRequest struct {
	ExpiresAt *time.Time              `json:"expiresAt"`
	Label     *string                 `json:"label"`
	Scopes    types.AccessTokenScopes `json:"scopes"`
}

func (r CreateAccessTokenRequest) Validate() error {
	if err := validateAccessTokenExpiresAt(r.ExpiresAt); err != nil {
		return err
	}
	return validateAccessTokenScopes(r.Scopes)
}

type PatchAccessTokenRequest struct {
	Label string `json:"label"`
}

type UpdateAccessTokenScopesRequest struct {
	Scopes types.AccessTokenScopes `json:"scopes"`
}

func (r UpdateAccessTokenScopesRequest) Validate() error {
	return validateAccessTokenScopes(r.Scopes)
}

func validateAccessTokenScopes(scopes types.AccessTokenScopes) error {
	if len(scopes) == 0 {
		return validation.NewValidationFailedError("select at least one scope")
	}
	resources := make(map[types.AccessTokenResource]struct{}, len(scopes))
	for _, scope := range scopes {
		if _, ok := resources[scope.Resource()]; ok {
			return validation.NewValidationFailedError(
				fmt.Sprintf("select either read or write for %v, not both", scope.Resource()))
		}
		resources[scope.Resource()] = struct{}{}
	}
	return nil
}

type CreateAccessTokenSecretRequest struct {
	ExpiresAt *time.Time `json:"expiresAt"`
}

func (r CreateAccessTokenSecretRequest) Validate() error {
	return validateAccessTokenExpiresAt(r.ExpiresAt)
}

// An expiration that has already passed would create a credential that is dead on arrival, and
// since a secret's expiration cannot be changed, the only way out of it is to create another one.
func validateAccessTokenExpiresAt(expiresAt *time.Time) error {
	if expiresAt != nil && !expiresAt.After(time.Now()) {
		return validation.NewValidationFailedError("the expiration date must be in the future")
	}
	return nil
}
