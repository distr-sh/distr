package main

import (
	"fmt"
	"path"

	"github.com/distr-sh/distr/internal/controllerauth"
	"github.com/distr-sh/distr/internal/envutil"
	dockerconfig "github.com/docker/cli/cli/config"
)

// hostDockerConfigDir is the Docker config mounted from the host. The controller only reads it to copy
// it to DockerConfigDir, so it has to be resolved before the controller points the Docker CLI there.
var hostDockerConfigDir = dockerconfig.Dir()

func ScratchDir() string {
	if dir := envutil.GetEnv("DISTR_CONTROLLER_SCRATCH_DIR"); dir != "" {
		return dir
	}
	return "./scratch"
}

// DockerConfigDir is in the scratch volume because the self-update container reads it as well.
func DockerConfigDir() string {
	return path.Join(ScratchDir(), "docker-config")
}

func WriteDockerConfig() error {
	if err := controllerauth.WriteDockerConfigWithoutCredentialHelpers(
		hostDockerConfigDir,
		DockerConfigDir(),
	); err != nil {
		return fmt.Errorf("failed to copy the docker config of the host: %w", err)
	}
	return nil
}
