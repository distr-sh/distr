package routing

import (
	"github.com/distr-sh/distr/internal/handlers"
	"github.com/distr-sh/distr/internal/types"
	"github.com/oaswrap/spec/openapi"
)

// declareAccessTokenScopesPerMethod replaces the resource that the routers declare for a whole group with the scope
// each operation needs, since a group option cannot depend on the method. It has to assign the permissions the way
// middleware.RequireAccessTokenScope checks them.
func declareAccessTokenScopesPerMethod(doc *openapi.Document) {
	for _, item := range doc.Paths {
		for _, op := range []*openapi.Operation{item.Get, item.Head} {
			declareAccessTokenScope(op, types.AccessTokenPermissionRead)
		}
		for _, op := range []*openapi.Operation{item.Post, item.Put, item.Patch, item.Delete} {
			declareAccessTokenScope(op, types.AccessTokenPermissionWrite)
		}
	}
}

func declareAccessTokenScope(op *openapi.Operation, permission types.AccessTokenPermission) {
	if op == nil {
		return
	}
	for _, requirement := range op.Security {
		if resources, ok := requirement[handlers.AccessTokenSecurityScheme]; ok {
			scope := types.NewAccessTokenScope(types.AccessTokenResource(resources[0]), permission)
			// Operations of the same group share the slice, so it must not be written in place.
			requirement[handlers.AccessTokenSecurityScheme] = []string{string(scope)}
		}
	}
}
