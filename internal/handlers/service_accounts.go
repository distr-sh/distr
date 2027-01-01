package handlers

import (
	"errors"
	"fmt"
	"net/http"

	"github.com/distr-sh/distr/api"
	"github.com/distr-sh/distr/internal/auth"
	"github.com/distr-sh/distr/internal/authkey"
	"github.com/distr-sh/distr/internal/db"
	"github.com/distr-sh/distr/internal/distrerr"
	"github.com/distr-sh/distr/internal/mapping"
	"github.com/distr-sh/distr/internal/middleware"
	"github.com/distr-sh/distr/internal/respond"
	"github.com/distr-sh/distr/internal/types"
	"github.com/distr-sh/distr/internal/util"
	"github.com/google/uuid"
	"github.com/oaswrap/spec/adapter/chiopenapi"
	"github.com/oaswrap/spec/option"
)

const serviceAccountEntityName = "service account"

var serviceAccountNameTaken = respond.BadRequest("A service account with this name already exists")

func ServiceAccountsRouter(r chiopenapi.Router) {
	// Like a personal access token, a service account is managed in the web UI only, since a client
	// that already holds a token has no business minting another.
	r.WithOptions(option.GroupHidden())
	r.Use(
		middleware.RequireOrgAndRole,
		middleware.RequireNonAccessToken,
		middleware.ServiceAccountsFeatureMiddleware,
		middleware.ServiceAccountsCustomerFeatureMiddleware,
	)

	r.Get("/", respond.Handler(getServiceAccountsHandler))

	r.With(middleware.RequireAdmin, middleware.BlockSuperAdmin).Group(func(r chiopenapi.Router) {
		r.Post("/", respond.Handler(createServiceAccountHandler))
		r.Route("/{serviceAccountId}", func(r chiopenapi.Router) {
			r.Patch("/", respond.Handler(patchServiceAccountHandler))
			r.Delete("/", respond.Handler(deleteServiceAccountHandler))
			r.Put("/scopes", respond.Handler(updateServiceAccountScopesHandler))
			r.Post("/secrets", respond.Handler(createServiceAccountSecretHandler))
			r.Delete("/secrets/{slot}", respond.Handler(deleteServiceAccountSecretHandler))
		})
	})
}

func getServiceAccountsHandler(r *http.Request) (respond.Responder, error) {
	ctx := r.Context()
	auth := auth.Authentication.Require(ctx)
	if customerOrgID, resp, err := customerScopeFromQuery(r); resp != nil || err != nil {
		return resp, err
	} else if serviceAccounts, err := db.GetServiceAccounts(ctx, *auth.CurrentOrgID(), customerOrgID); err != nil {
		return nil, fmt.Errorf("failed to get service accounts: %w", err)
	} else {
		return respond.JSON(mapping.List(serviceAccounts, mapping.ServiceAccountToAPI)), nil
	}
}

func createServiceAccountHandler(r *http.Request) (respond.Responder, error) {
	ctx := r.Context()
	auth := auth.Authentication.Require(ctx)
	if request, resp := decodeJSON[api.CreateServiceAccountRequest](r); resp != nil {
		return resp, nil
	} else if err := request.Validate(); err != nil {
		return respond.BadRequest(err.Error()), nil
	} else if customerOrgID, resp, err := customerScope(ctx, request.CustomerOrganizationID); resp != nil || err != nil {
		return resp, err
	} else if resp, err := checkCustomerServiceAccountsFeature(ctx, customerOrgID); resp != nil || err != nil {
		return resp, err
	} else if token, err := authkey.NewToken(); err != nil {
		return nil, fmt.Errorf("failed to generate token of service account: %w", err)
	} else if created, err := db.CreateServiceAccount(
		ctx, request.Name, customerOrgID,
		mapping.CreateServiceAccountToInternal(request, token, *auth.CurrentOrgID()),
	); errors.Is(err, distrerr.ErrConflict) {
		return serviceAccountNameTaken, nil
	} else if err != nil {
		return nil, fmt.Errorf("failed to create service account: %w", err)
	} else {
		return respond.JSON(mapping.ServiceAccountToAPI(*created).WithKey(token.Serialize())).
			WithStatus(http.StatusCreated), nil
	}
}

func patchServiceAccountHandler(r *http.Request) (respond.Responder, error) {
	ctx := r.Context()
	if serviceAccount, resp, err := requireServiceAccount(r); resp != nil || err != nil {
		return resp, err
	} else if request, resp := decodeJSON[api.PatchServiceAccountRequest](r); resp != nil {
		return resp, nil
	} else if err := request.Validate(); err != nil {
		return respond.BadRequest(err.Error()), nil
	} else if err := db.RenameServiceAccount(
		ctx, serviceAccount.UserAccountID, serviceAccount.OrganizationID, serviceAccount.CustomerOrganizationID,
		request.Name,
	); errors.Is(err, distrerr.ErrConflict) {
		return serviceAccountNameTaken, nil
	} else if errors.Is(err, distrerr.ErrNotFound) {
		return serviceAccountNotFound, nil
	} else if err != nil {
		return nil, fmt.Errorf("failed to rename service account: %w", err)
	} else {
		serviceAccount.UserAccount.Name = request.Name
		return respond.JSON(mapping.ServiceAccountToAPI(*serviceAccount)), nil
	}
}

func deleteServiceAccountHandler(r *http.Request) (respond.Responder, error) {
	if serviceAccount, resp, err := requireServiceAccount(r); resp != nil || err != nil {
		return resp, err
	} else if err := db.DeleteServiceAccount(
		r.Context(), serviceAccount.UserAccountID, serviceAccount.OrganizationID,
	); errors.Is(err, distrerr.ErrNotFound) {
		return serviceAccountNotFound, nil
	} else if err != nil {
		return nil, fmt.Errorf("failed to delete service account: %w", err)
	} else {
		return respond.NoContent(), nil
	}
}

func updateServiceAccountScopesHandler(r *http.Request) (respond.Responder, error) {
	if serviceAccount, resp, err := requireServiceAccount(r); resp != nil || err != nil {
		return resp, err
	} else if request, resp := decodeJSON[api.UpdateAccessTokenScopesRequest](r); resp != nil {
		return resp, nil
	} else if err := request.Validate(); err != nil {
		return respond.BadRequest(err.Error()), nil
	} else if updated, err := db.UpdateAccessTokenScopes(
		r.Context(), serviceAccount.ID, serviceAccount.UserAccountID, serviceAccount.OrganizationID,
		request.Scopes,
	); errors.Is(err, distrerr.ErrNotFound) {
		return serviceAccountNotFound, nil
	} else if err != nil {
		return nil, fmt.Errorf("failed to update scopes of service account: %w", err)
	} else {
		serviceAccount.AccessToken = *updated
		return respond.JSON(mapping.ServiceAccountToAPI(*serviceAccount)), nil
	}
}

func createServiceAccountSecretHandler(r *http.Request) (respond.Responder, error) {
	if serviceAccount, resp, err := requireServiceAccount(r); resp != nil || err != nil {
		return resp, err
	} else {
		return createAccessTokenSecret(r, serviceAccount.AccessToken, serviceAccountEntityName)
	}
}

func deleteServiceAccountSecretHandler(r *http.Request) (respond.Responder, error) {
	if serviceAccount, resp, err := requireServiceAccount(r); resp != nil || err != nil {
		return resp, err
	} else {
		return deleteAccessTokenSecret(r, serviceAccount.AccessToken, serviceAccountEntityName)
	}
}

func requireServiceAccount(r *http.Request) (*types.AccessTokenWithUserAccount, respond.Responder, error) {
	ctx := r.Context()
	auth := auth.Authentication.Require(ctx)
	if id, err := uuid.Parse(r.PathValue("serviceAccountId")); err != nil {
		return nil, serviceAccountNotFound, nil
	} else if serviceAccount, err := db.GetServiceAccount(
		ctx, id, *auth.CurrentOrgID(),
	); errors.Is(err, distrerr.ErrNotFound) {
		return nil, serviceAccountNotFound, nil
	} else if err != nil {
		return nil, nil, fmt.Errorf("failed to get service account: %w", err)
	} else if customerOrgID := auth.CurrentCustomerOrgID(); customerOrgID != nil &&
		!util.PtrEq(serviceAccount.CustomerOrganizationID, customerOrgID) {
		return nil, serviceAccountNotFound, nil
	} else if resp, err := checkReachableByPartner(
		ctx, serviceAccount.CustomerOrganizationID, serviceAccountNotFound,
	); resp != nil || err != nil {
		return nil, resp, err
	} else {
		return serviceAccount, nil, nil
	}
}
