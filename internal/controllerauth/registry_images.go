package controllerauth

import (
	"os"
	"strings"

	"github.com/compose-spec/compose-go/v2/dotenv"
	"github.com/compose-spec/compose-go/v2/interpolation"
	"github.com/distr-sh/distr/api"
	"github.com/distr-sh/distr/internal/controllerenv"
	"gopkg.in/yaml.v3"
)

// HasDistrRegistryImages reports whether one of the services in the compose file of the deployment uses an image
// hosted on [controllerenv.DistrRegistryHost]. Image references are interpolated like Docker Compose does, with
// the environment of the controller taking precedence over the env file of the deployment.
func HasDistrRegistryImages(deployment api.ControllerDeployment) bool {
	if !controllerenv.DistrRegistryEnabled() {
		return false
	}

	var compose map[string]any
	if err := yaml.Unmarshal(deployment.ComposeFile, &compose); err != nil {
		return false
	}

	envFile, err := dotenv.UnmarshalBytesWithLookup(deployment.EnvFile, os.LookupEnv)
	if err != nil {
		return false
	}

	compose, err = interpolation.Interpolate(compose, interpolation.Options{
		LookupValue: func(key string) (string, bool) {
			if value, ok := os.LookupEnv(key); ok {
				return value, true
			}
			value, ok := envFile[key]
			return value, ok
		},
	})
	if err != nil {
		return false
	}

	services, _ := compose["services"].(map[string]any)
	for _, svc := range services {
		svc, _ := svc.(map[string]any)
		if image, _ := svc["image"].(string); strings.HasPrefix(image, controllerenv.DistrRegistryHost) {
			return true
		}
	}
	return false
}
