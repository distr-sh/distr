package routing

import (
	"fmt"
	"strings"

	"github.com/distr-sh/distr/internal/handlers"
	"github.com/distr-sh/distr/internal/types"
	"github.com/oaswrap/spec/openapi"
)

// declareAccessTokenScopesPerMethod moves the resource that the routers declare for a whole group into the description
// of each operation, as the scope the operation needs, since a group option cannot depend on the method. It has to
// assign the permissions the way middleware.RequireAccessTokenScope checks them.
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
			op.Description = strings.TrimSpace(fmt.Sprintf("%s\n\nAccess token scope: `%s`", op.Description, scope))
			// Stoplight Elements would show the placeholder as "Roles".
			requirement[handlers.AccessTokenSecurityScheme] = []string{}
		}
	}
}
