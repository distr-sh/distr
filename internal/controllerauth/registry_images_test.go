package controllerauth

import (
	"os"
	"testing"

	"github.com/distr-sh/distr/api"
	"github.com/distr-sh/distr/internal/controllerenv"
	. "github.com/onsi/gomega"
)

func TestHasDistrRegistryImages(t *testing.T) {
	g := NewWithT(t)
	previousHost := controllerenv.DistrRegistryHost
	controllerenv.DistrRegistryHost = "registry.distr.sh"
	t.Cleanup(func() { controllerenv.DistrRegistryHost = previousHost })
	t.Setenv("REGISTRY", "")
	g.Expect(os.Unsetenv("REGISTRY")).To(Succeed())

	composeFile := []byte(`
services:
  backend:
    image: ${REGISTRY:-registry.distr.sh}/example/app@sha256:0123456789abcdef
  db:
    image: postgres:17
`)

	g.Expect(HasDistrRegistryImages(api.ControllerDeployment{ComposeFile: composeFile})).To(BeTrue())
	g.Expect(HasDistrRegistryImages(api.ControllerDeployment{
		ComposeFile: composeFile,
		EnvFile:     []byte("REGISTRY=mirror.example.com\n"),
	})).To(BeFalse())

	t.Setenv("REGISTRY_HOST", "mirror.example.com")
	g.Expect(HasDistrRegistryImages(api.ControllerDeployment{
		ComposeFile: composeFile,
		EnvFile:     []byte("REGISTRY=${REGISTRY_HOST}\n"),
	})).To(BeFalse())

	t.Setenv("REGISTRY", "registry.distr.sh")
	g.Expect(HasDistrRegistryImages(api.ControllerDeployment{
		ComposeFile: composeFile,
		EnvFile:     []byte("REGISTRY=mirror.example.com\n"),
	})).To(BeTrue())
}
