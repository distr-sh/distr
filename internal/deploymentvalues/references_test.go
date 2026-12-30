package deploymentvalues

import (
	"testing"

	"github.com/distr-sh/distr/internal/types"
	. "github.com/onsi/gomega"
)

func TestDeployRenderFailsOnAMissingLicenseKeyReference(t *testing.T) {
	g := NewWithT(t)
	deployment := renderAndHashAccessor{envFileData: []byte("LICENSE=" + LicenseKeyReference("Distr Enterprise"))}

	_, err := EnvFileReplaceSecrets(deployment, nil, []types.LicenseKey{})
	g.Expect(err).To(MatchError(ErrInvalidTemplate))
}

func TestDeployRenderSkipsAnIndexThatDoesNotRun(t *testing.T) {
	g := NewWithT(t)
	deployment := renderAndHashAccessor{valuesYAML: []byte(`{{ with index .Secrets "OPTIONAL" }}token: {{ . }}{{ end }}`)}

	_, err := RenderAndHash(deployment, []types.SecretWithUpdatedBy{testSecret("OTHER", "x")}, nil)
	g.Expect(err).NotTo(HaveOccurred())
}
