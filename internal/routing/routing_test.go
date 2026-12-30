package routing

import (
	"net/http"
	"net/http/httptest"
	"reflect"
	"slices"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/distr-sh/distr/internal/auth"
	"github.com/distr-sh/distr/internal/middleware"
	"github.com/distr-sh/distr/internal/tracers"
	"github.com/go-chi/chi/v5"
	"github.com/oaswrap/spec/adapter/chiopenapi"
	. "github.com/onsi/gomega"
	"go.uber.org/zap"
)

// TestEveryUserRouteDecidesOnAccessTokens fails for a route behind user authentication that neither requires an
// access token scope nor rejects access tokens, which would let every access token through regardless of its scopes.
func TestEveryUserRouteDecidesOnAccessTokens(t *testing.T) {
	g := NewWithT(t)
	baseRouter := chi.NewRouter()
	chiopenapi.NewRouter(baseRouter).
		Route("/api", ApiRouter(zap.NewNop(), nil, nil, nil, &tracers.Tracers{}, nil, nil, nil))

	isUserAuthenticated := hasMiddleware(auth.Authentication.Middleware)
	var decided, undecided []string
	err := chi.Walk(baseRouter, func(method, route string, _ http.Handler, mws ...func(http.Handler) http.Handler) error {
		if !slices.ContainsFunc(mws, isUserAuthenticated) {
			return nil
		} else if slices.ContainsFunc(mws, middleware.IsAccessTokenGuard) {
			decided = append(decided, method+" "+route)
		} else {
			undecided = append(undecided, method+" "+route)
		}
		return nil
	})

	g.Expect(err).NotTo(HaveOccurred())
	g.Expect(undecided).To(BeEmpty())
	g.Expect(decided).To(ContainElements("GET /api/v1/applications/", "GET /api/v1/settings/tokens/"))
}

// TestSettingsRejectTokensWithoutOrganization fails for a settings route that accepts the tokens from password reset,
// invitation and verification mails.
func TestSettingsRejectTokensWithoutOrganization(t *testing.T) {
	g := NewWithT(t)
	baseRouter := chi.NewRouter()
	chiopenapi.NewRouter(baseRouter).
		Route("/api", ApiRouter(zap.NewNop(), nil, nil, nil, &tracers.Tracers{}, nil, nil, nil))

	requiresOrg := hasMiddleware(middleware.RequireOrgAndRole)
	var guarded, unguarded []string
	err := chi.Walk(baseRouter, func(method, route string, _ http.Handler, mws ...func(http.Handler) http.Handler) error {
		if !strings.HasPrefix(route, "/api/v1/settings/") {
			return nil
		} else if slices.ContainsFunc(mws, requiresOrg) {
			guarded = append(guarded, method+" "+route)
		} else {
			unguarded = append(unguarded, method+" "+route)
		}
		return nil
	})

	g.Expect(err).NotTo(HaveOccurred())
	g.Expect(unguarded).To(BeEmpty())
	g.Expect(guarded).To(ContainElements("POST /api/v1/settings/user/", "POST /api/v1/settings/mfa/disable"))
}

// hasMiddleware compares code pointers, since functions cannot be compared in Go. All method values of the same
// method share one.
func hasMiddleware(mw func(http.Handler) http.Handler) func(func(http.Handler) http.Handler) bool {
	pointer := reflect.ValueOf(mw).Pointer()
	return func(other func(http.Handler) http.Handler) bool {
		return reflect.ValueOf(other).Pointer() == pointer
	}
}

func TestStaticFileHandler(t *testing.T) {
	handler := staticFileHandler(fstest.MapFS{
		"index.html": {Data: []byte("<app-root></app-root>")},
		"chunk-a.js": {Data: []byte("export {};")},
	})
	serve := func(path string) *httptest.ResponseRecorder {
		w := httptest.NewRecorder()
		handler.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
		return w
	}

	t.Run("missing asset is not answered with index.html", func(t *testing.T) {
		g := NewWithT(t)
		w := serve("/chunk-missing.js")
		g.Expect(w.Code).To(Equal(http.StatusNotFound))
		g.Expect(w.Header().Get("Cache-Control")).To(Equal("no-store"))
	})

	for _, path := range []string{"/", "/deployments"} {
		t.Run("route "+path+" serves uncached index.html", func(t *testing.T) {
			g := NewWithT(t)
			w := serve(path)
			g.Expect(w.Code).To(Equal(http.StatusOK))
			g.Expect(w.Body.String()).To(Equal("<app-root></app-root>"))
			g.Expect(w.Header().Get("Cache-Control")).To(Equal("no-cache"))
		})
	}
}
