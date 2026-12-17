package handlers

import (
	"github.com/distr-sh/distr/internal/middleware"
	"github.com/distr-sh/distr/internal/types"
	"github.com/oaswrap/spec/adapter/chiopenapi"
	"github.com/oaswrap/spec/option"
)

const AccessTokenSecurityScheme = "accessToken"

// WithAccessTokenScope makes the routes of router require a scope for resource from an access token. The resource
// it declares on the access token security requirement of every operation is a placeholder, which the document
// customizer in internal/routing replaces with the scope the operation's method needs.
func WithAccessTokenScope(resource types.AccessTokenResource, router func(chiopenapi.Router)) func(chiopenapi.Router) {
	return func(r chiopenapi.Router) {
		r.WithOptions(option.GroupSecurity(AccessTokenSecurityScheme, string(resource)))
		r.Use(middleware.RequireAccessTokenScope(resource))
		router(r)
	}
}
