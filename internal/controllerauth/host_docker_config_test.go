package controllerauth

import (
	"os"
	"path/filepath"
	"testing"

	dockerconfig "github.com/docker/cli/cli/config"
	. "github.com/onsi/gomega"
)

func TestWriteDockerConfigWithoutCredentialHelpers(t *testing.T) {
	g := NewWithT(t)
	srcDir, dstDir := t.TempDir(), filepath.Join(t.TempDir(), "docker-config")
	g.Expect(os.WriteFile(filepath.Join(srcDir, dockerconfig.ConfigFileName), []byte(`{
		"auths": {
			"registry.example.com": {"auth": "dXNlcjpwYXNz"},
			"ghcr.io": {}
		},
		"credsStore": "desktop",
		"credHelpers": {"123456789012.dkr.ecr.eu-central-1.amazonaws.com": "ecr-login"},
		"currentContext": "desktop-linux",
		"proxies": {"default": {"httpProxy": "http://proxy.example.com:3128"}}
	}`), 0o600)).To(Succeed())

	g.Expect(WriteDockerConfigWithoutCredentialHelpers(srcDir, dstDir)).To(Succeed())

	cfg, err := dockerconfig.Load(dstDir)
	g.Expect(err).NotTo(HaveOccurred())
	g.Expect(cfg.CredentialsStore).To(BeEmpty())
	g.Expect(cfg.CredentialHelpers).To(BeEmpty())
	g.Expect(cfg.CurrentContext).To(BeEmpty())
	g.Expect(cfg.Proxies).To(HaveKeyWithValue("default", HaveField("HTTPProxy", "http://proxy.example.com:3128")))

	auth, err := cfg.GetAuthConfig("registry.example.com")
	g.Expect(err).NotTo(HaveOccurred())
	g.Expect(auth.Username).To(Equal("user"))
	g.Expect(auth.Password).To(Equal("pass"))

	_, err = cfg.GetAuthConfig("123456789012.dkr.ecr.eu-central-1.amazonaws.com")
	g.Expect(err).NotTo(HaveOccurred())
}
