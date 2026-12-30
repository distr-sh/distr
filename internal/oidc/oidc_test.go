package oidc_test

import (
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/distr-sh/distr/internal/oidc"
	. "github.com/onsi/gomega"
	"golang.org/x/oauth2"
)

func TestNormalizeScopes(t *testing.T) {
	g := NewWithT(t)

	expected := map[string][]string{
		"":                   {"openid"},
		"email":              {"openid", "email"},
		"email,profile":      {"openid", "email", "profile"},
		"email profile":      {"openid", "email", "profile"},
		"openid, email":      {"openid", "email"},
		" email , profile  ": {"openid", "email", "profile"},
	}
	for value, scopes := range expected {
		g.Expect(oidc.NormalizeScopes([]string{value})).To(Equal(scopes), value)
	}

	g.Expect(oidc.NormalizeScopes([]string{"profile", "email", "email", ""})).
		To(Equal([]string{"openid", "profile", "email"}))
	g.Expect(oidc.NormalizeScopes(nil)).To(Equal([]string{"openid"}))
}

func TestIsLoginRejected(t *testing.T) {
	const jsonType, formType = "application/json", "application/x-www-form-urlencoded; charset=utf-8"

	for _, tc := range []struct {
		name        string
		status      int
		contentType string
		body        string
		expected    bool
	}{
		{"invalid code", http.StatusBadRequest, jsonType, `{"error":"invalid_grant"}`, true},
		{"invalid code at GitHub", http.StatusOK, formType, "error=bad_verification_code", true},
		{"wrong client secret", http.StatusUnauthorized, jsonType, `{"error":"invalid_client"}`, false},
		{"provider outage", http.StatusServiceUnavailable, "text/html", "<html></html>", false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			g := NewWithT(t)
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
				w.Header().Set("Content-Type", tc.contentType)
				w.WriteHeader(tc.status)
				_, _ = w.Write([]byte(tc.body))
			}))
			defer server.Close()

			config := oauth2.Config{Endpoint: oauth2.Endpoint{TokenURL: server.URL}}
			_, err := config.Exchange(t.Context(), "code")
			g.Expect(err).To(HaveOccurred())
			g.Expect(oidc.IsLoginRejected(err)).To(Equal(tc.expected))
		})
	}
}
