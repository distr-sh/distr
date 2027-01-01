package mapping

import (
	"github.com/distr-sh/distr/api"
	"github.com/distr-sh/distr/internal/authkey"
	"github.com/distr-sh/distr/internal/types"
	"github.com/google/uuid"
)

func ServiceAccountToAPI(model types.AccessTokenWithUserAccount) api.ServiceAccount {
	return api.ServiceAccount{
		ID:                     model.UserAccount.ID,
		CreatedAt:              model.UserAccount.CreatedAt,
		Name:                   model.UserAccount.Name,
		CustomerOrganizationID: model.CustomerOrganizationID,
		AccessToken:            AccessTokenToAPI(model.AccessToken),
	}
}

func CreateServiceAccountToInternal(
	request api.CreateServiceAccountRequest,
	token authkey.SecureToken,
	orgID uuid.UUID,
) types.AccessToken {
	return types.AccessToken{
		Key:            token.Key(),
		Secret1:        &types.AccessTokenSecret{Hash: token.Secret().Hash(), ExpiresAt: request.ExpiresAt},
		OrganizationID: orgID,
		Scopes:         request.Scopes,
	}
}
