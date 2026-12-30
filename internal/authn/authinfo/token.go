package authinfo

import (
	"context"
	"errors"
	"fmt"

	"github.com/distr-sh/distr/internal/authkey"
	"github.com/distr-sh/distr/internal/authn"
	"github.com/distr-sh/distr/internal/db"
	"github.com/distr-sh/distr/internal/distrerr"
)

func FromAuthKey(ctx context.Context, token authkey.Token) (AuthInfo, error) {
	at, err := db.AuthenticateAccessToken(ctx, token)
	if err != nil {
		if errors.Is(err, distrerr.ErrNotFound) {
			err = fmt.Errorf("%w: %w", authn.ErrBadAuthentication, err)
		}
		return nil, err
	}

	role := at.EffectiveUserRole()
	return &SimpleAuthInfo{
		userID:                 at.UserAccount.ID,
		userEmail:              at.UserAccount.Email,
		emailVerified:          at.UserAccount.EmailVerifiedAt != nil,
		organizationID:         &at.OrganizationID,
		customerOrganizationID: at.CustomerOrganizationID,
		isAccessToken:          true,
		accessTokenScopes:      at.Scopes,
		userRole:               &role,
		rawToken:               token,
	}, nil
}

func AuthKeyAuthenticator() authn.Authenticator[authkey.Token, AuthInfo] {
	return authn.AuthenticatorFunc[authkey.Token, AuthInfo](FromAuthKey)
}
