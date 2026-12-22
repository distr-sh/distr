package handlers

import (
	"github.com/distr-sh/distr/internal/middleware"
	"github.com/distr-sh/distr/internal/types"
	"github.com/oaswrap/spec/adapter/chiopenapi"
	"github.com/oaswrap/spec/option"
)

const AccessTokenSecurityScheme = "accessToken"

// requireAccessTokenScope makes the routes of r require a scope for resource from an access token. The resource it
// declares on the access token security requirement of every operation is a placeholder, which the document
// customizer in internal/routing moves into the operation's description as the scope its method needs.
func requireAccessTokenScope(r chiopenapi.Router, resource types.AccessTokenResource) {
	r.WithOptions(option.GroupSecurity(AccessTokenSecurityScheme, string(resource)))
	r.Use(middleware.RequireAccessTokenScope(resource))
}
