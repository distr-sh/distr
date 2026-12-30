package handlers

import (
	"errors"
	"fmt"
	"net/http"
	"strconv"

	"github.com/distr-sh/distr/api"
	"github.com/distr-sh/distr/internal/auth"
	"github.com/distr-sh/distr/internal/authkey"
	"github.com/distr-sh/distr/internal/db"
	"github.com/distr-sh/distr/internal/distrerr"
	"github.com/distr-sh/distr/internal/mapping"
	"github.com/distr-sh/distr/internal/respond"
	"github.com/distr-sh/distr/internal/types"
	"github.com/google/uuid"
)

const accessTokenEntityName = "access token"

func accessTokenCredentialsExhausted(entityName string) respond.Responder {
	return respond.BadRequest(fmt.Sprintf(
		"This %v already has two tokens. Delete the one you want to replace before adding another.", entityName))
}

func accessTokenLastCredential(entityName string) respond.Responder {
	return respond.BadRequest(fmt.Sprintf(
		"This %[1]v must keep at least one token. Add the replacement first, or delete the %[1]v itself.", entityName))
}

func getAccessTokensHandler(r *http.Request) (respond.Responder, error) {
	ctx := r.Context()
	auth := auth.Authentication.Require(ctx)
	if tokens, err := db.GetAccessTokens(ctx, auth.CurrentUserID(), *auth.CurrentOrgID()); err != nil {
		return nil, fmt.Errorf("error getting tokens: %w", err)
	} else {
		return respond.JSON(mapping.List(tokens, mapping.AccessTokenToAPI)), nil
	}
}

func createAccessTokenHandler(r *http.Request) (respond.Responder, error) {
	ctx := r.Context()
	auth := auth.Authentication.Require(ctx)
	if request, resp := decodeJSON[api.CreateAccessTokenRequest](r); resp != nil {
		return resp, nil
	} else if err := request.Validate(); err != nil {
		return respond.BadRequest(err.Error()), nil
	} else if newToken, err := authkey.NewToken(); err != nil {
		return nil, fmt.Errorf("error creating token: %w", err)
	} else {
		token := types.AccessToken{
			Label:         request.Label,
			UserAccountID: auth.CurrentUserID(),
			Key:           newToken.Key(),
			Secret1: &types.AccessTokenSecret{
				Hash:      newToken.Secret().Hash(),
				ExpiresAt: request.ExpiresAt,
			},
			OrganizationID: *auth.CurrentOrgID(),
			Scopes:         request.Scopes,
		}
		if err := db.CreateAccessToken(ctx, &token); err != nil {
			return nil, fmt.Errorf("error creating token: %w", err)
		} else {
			return respond.JSON(mapping.AccessTokenToAPI(token).WithKey(newToken.Serialize())).
				WithStatus(http.StatusCreated), nil
		}
	}
}

func patchAccessTokenHandler(r *http.Request) (respond.Responder, error) {
	ctx := r.Context()
	auth := auth.Authentication.Require(ctx)
	if tokenID, err := uuid.Parse(r.PathValue("accessTokenId")); err != nil {
		return accessTokenNotFound, nil
	} else if patch, resp := decodeJSON[api.PatchAccessTokenRequest](r); resp != nil {
		return resp, nil
	} else if updated, err := db.UpdateAccessTokenLabel(
		ctx, tokenID, auth.CurrentUserID(), *auth.CurrentOrgID(), patch.Label,
	); errors.Is(err, distrerr.ErrNotFound) {
		return accessTokenNotFound, nil
	} else if err != nil {
		return nil, fmt.Errorf("error updating token: %w", err)
	} else {
		return respond.JSON(mapping.AccessTokenToAPI(*updated)), nil
	}
}

func updateAccessTokenScopesHandler(r *http.Request) (respond.Responder, error) {
	ctx := r.Context()
	auth := auth.Authentication.Require(ctx)
	if tokenID, err := uuid.Parse(r.PathValue("accessTokenId")); err != nil {
		return accessTokenNotFound, nil
	} else if request, resp := decodeJSON[api.UpdateAccessTokenScopesRequest](r); resp != nil {
		return resp, nil
	} else if err := request.Validate(); err != nil {
		return respond.BadRequest(err.Error()), nil
	} else if updated, err := db.UpdateAccessTokenScopes(
		ctx, tokenID, auth.CurrentUserID(), *auth.CurrentOrgID(), request.Scopes,
	); errors.Is(err, distrerr.ErrNotFound) {
		return accessTokenNotFound, nil
	} else if err != nil {
		return nil, fmt.Errorf("error updating token scopes: %w", err)
	} else {
		return respond.JSON(mapping.AccessTokenToAPI(*updated)), nil
	}
}

func deleteAccessTokenHandler(r *http.Request) (respond.Responder, error) {
	ctx := r.Context()
	auth := auth.Authentication.Require(ctx)
	if tokenID, err := uuid.Parse(r.PathValue("accessTokenId")); err != nil {
		return accessTokenNotFound, nil
	} else if err := db.DeleteAccessToken(ctx, tokenID, auth.CurrentUserID()); err != nil {
		return nil, fmt.Errorf("error deleting token: %w", err)
	} else {
		return respond.NoContent(), nil
	}
}

func requireAccessToken(r *http.Request) (*types.AccessToken, respond.Responder, error) {
	ctx := r.Context()
	auth := auth.Authentication.Require(ctx)
	if tokenID, err := uuid.Parse(r.PathValue("accessTokenId")); err != nil {
		return nil, accessTokenNotFound, nil
	} else if token, err := db.GetAccessToken(
		ctx, tokenID, auth.CurrentUserID(), *auth.CurrentOrgID(),
	); errors.Is(err, distrerr.ErrNotFound) {
		return nil, accessTokenNotFound, nil
	} else if err != nil {
		return nil, nil, fmt.Errorf("error getting token: %w", err)
	} else {
		return token, nil, nil
	}
}

func createAccessTokenSecretHandler(r *http.Request) (respond.Responder, error) {
	if token, resp, err := requireAccessToken(r); resp != nil || err != nil {
		return resp, err
	} else {
		return createAccessTokenSecret(r, *token, accessTokenEntityName)
	}
}

func deleteAccessTokenSecretHandler(r *http.Request) (respond.Responder, error) {
	if token, resp, err := requireAccessToken(r); resp != nil || err != nil {
		return resp, err
	} else {
		return deleteAccessTokenSecret(r, *token, accessTokenEntityName)
	}
}

// createAccessTokenSecret leaves it to the caller to check that the request may manage the token.
// The entity name is what the user knows the owner of the secrets as.
func createAccessTokenSecret(
	r *http.Request, token types.AccessToken, entityName string,
) (respond.Responder, error) {
	ctx := r.Context()
	if request, resp := decodeJSON[api.CreateAccessTokenSecretRequest](r); resp != nil {
		return resp, nil
	} else if err := request.Validate(); err != nil {
		return respond.BadRequest(err.Error()), nil
	} else if slot := token.FreeSecretSlot(); slot == nil || token.CredentialCount() >= 2 {
		return accessTokenCredentialsExhausted(entityName), nil
	} else if newSecret, err := authkey.NewSecret(); err != nil {
		return nil, fmt.Errorf("error creating token secret: %w", err)
	} else {
		secret := types.AccessTokenSecret{Hash: newSecret.Hash(), ExpiresAt: request.ExpiresAt}
		if updated, err := db.CreateAccessTokenSecret(
			ctx, token.ID, token.UserAccountID, token.OrganizationID, *slot, secret,
		); errors.Is(err, distrerr.ErrConflict) {
			return accessTokenCredentialsExhausted(entityName), nil
		} else if err != nil {
			return nil, fmt.Errorf("error creating token secret: %w", err)
		} else {
			rotated := authkey.NewSecureToken(updated.Key, newSecret)
			return respond.JSON(mapping.AccessTokenToAPI(*updated).WithKey(rotated.Serialize())).
				WithStatus(http.StatusCreated), nil
		}
	}
}

// deleteAccessTokenSecret leaves it to the caller to check that the request may manage the token.
func deleteAccessTokenSecret(
	r *http.Request, token types.AccessToken, entityName string,
) (respond.Responder, error) {
	if slotValue, err := strconv.Atoi(r.PathValue("slot")); err != nil {
		return accessTokenSecretNotFound, nil
	} else if slot := types.AccessTokenSecretSlot(slotValue); !slot.Valid() {
		return accessTokenSecretNotFound, nil
	} else if token.Secret(slot) == nil {
		return accessTokenSecretNotFound, nil
	} else if token.CredentialCount() < 2 {
		return accessTokenLastCredential(entityName), nil
	} else if err := db.DeleteAccessTokenSecret(
		r.Context(), token.ID, token.UserAccountID, token.OrganizationID, slot,
	); errors.Is(err, distrerr.ErrConflict) {
		return accessTokenLastCredential(entityName), nil
	} else if err != nil {
		return nil, fmt.Errorf("error deleting token secret: %w", err)
	} else {
		return respond.NoContent(), nil
	}
}

// deleteAccessTokenKeyHandler retires the key as a credential of its own, which is the last step of
// migrating a token issued before secrets existed.
func deleteAccessTokenKeyHandler(r *http.Request) (respond.Responder, error) {
	ctx := r.Context()
	auth := auth.Authentication.Require(ctx)
	if tokenID, err := uuid.Parse(r.PathValue("accessTokenId")); err != nil {
		return accessTokenNotFound, nil
	} else if token, err := db.GetAccessToken(
		ctx, tokenID, auth.CurrentUserID(), *auth.CurrentOrgID(),
	); errors.Is(err, distrerr.ErrNotFound) || (err == nil && !token.KeyIsCredential) {
		return accessTokenNotFound, nil
	} else if err != nil {
		return nil, fmt.Errorf("error getting token: %w", err)
	} else if !token.HasSecrets() {
		return accessTokenLastCredential(accessTokenEntityName), nil
	} else if err := db.RetireAccessTokenKeyCredential(
		ctx, tokenID, auth.CurrentUserID(), *auth.CurrentOrgID(),
	); errors.Is(err, distrerr.ErrConflict) {
		return accessTokenLastCredential(accessTokenEntityName), nil
	} else if err != nil {
		return nil, fmt.Errorf("error retiring token key: %w", err)
	} else {
		return respond.NoContent(), nil
	}
}
