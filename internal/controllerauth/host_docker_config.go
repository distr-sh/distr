package controllerauth

import (
	"path"

	dockerconfig "github.com/docker/cli/cli/config"
)

// WriteDockerConfigWithoutCredentialHelpers copies the Docker config in srcDir to dstDir without its
// credential helpers and its current context. The helper programs and the contexts directory of the
// host do not exist in the controller container, and a configured helper the Docker CLI cannot run
// fails every pull, even of a public image.
func WriteDockerConfigWithoutCredentialHelpers(srcDir, dstDir string) error {
	cfg, err := dockerconfig.Load(srcDir)
	if err != nil {
		return err
	}
	cfg.CredentialsStore = ""
	cfg.CredentialHelpers = nil
	cfg.CurrentContext = ""
	cfg.Filename = path.Join(dstDir, dockerconfig.ConfigFileName)
	return cfg.Save()
}
