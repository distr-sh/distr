package handlers

import (
	"testing"

	"github.com/distr-sh/distr/api"
	"github.com/distr-sh/distr/internal/deploymentform"
	"github.com/distr-sh/distr/internal/types"
	"github.com/google/uuid"
	. "github.com/onsi/gomega"
)

const testFormConfiguration = `
fields:
  region: { type: text, immutable: true, constraints: { required: true } }
  replicas: { type: number, defaultValue: 1 }
`

func formDeploymentFixture(g Gomega) (
	*types.ApplicationVersion, *types.DeploymentWithLatestRevision, *deploymentform.Previous,
) {
	version := &types.ApplicationVersion{
		ID:                    uuid.New(),
		TemplateFileData:      []byte("region: eu\n"),
		FormConfigurationData: []byte(testFormConfiguration),
		FormTemplateFileData:  []byte("region: {{ .Form.region }}\nreplicas: {{ .Form.replicas }}\n"),
	}
	configuration, err := deploymentform.ParseConfiguration(version.FormConfigurationData)
	g.Expect(err).NotTo(HaveOccurred())
	existing := &types.DeploymentWithLatestRevision{
		ConfigurationMode:        types.DeploymentConfigurationModeForm,
		ValuesYaml:               []byte("region: eu\nreplicas: 1\n"),
		FormApplicationVersionID: &version.ID,
	}
	previous := &deploymentform.Previous{
		Configuration: configuration,
		State:         deploymentform.State{"region": "eu", "replicas": 1.0},
	}
	return version, existing, previous
}

func TestApplyDeploymentFormKeepsFormModeForUnchangedConfiguration(t *testing.T) {
	g := NewWithT(t)
	version, existing, previous := formDeploymentFixture(g)
	next := *version
	next.ID = uuid.New()
	next.FormTemplateFileData = []byte("cluster:\n  region: {{ .Form.region }}\n")

	request := api.DeploymentRequest{ValuesYaml: existing.ValuesYaml}
	err := applyDeploymentForm(&request, types.DeploymentTypeKubernetes, &next, existing, previous,
		deploymentform.Choices{})
	g.Expect(err).NotTo(HaveOccurred())
	g.Expect(*request.ConfigurationMode).To(Equal(types.DeploymentConfigurationModeForm))
	g.Expect(string(request.ValuesYaml)).To(Equal("cluster:\n  region: eu\n"))
	g.Expect(*request.FormApplicationVersionID).To(Equal(next.ID))
}

func TestApplyDeploymentFormSwitchesToManualForChangedConfiguration(t *testing.T) {
	g := NewWithT(t)
	version, existing, previous := formDeploymentFixture(g)

	request := api.DeploymentRequest{ValuesYaml: []byte("region: us\n")}
	err := applyDeploymentForm(&request, types.DeploymentTypeKubernetes, version, existing, previous,
		deploymentform.Choices{})
	g.Expect(err).NotTo(HaveOccurred())
	g.Expect(*request.ConfigurationMode).To(Equal(types.DeploymentConfigurationModeManual))
	g.Expect(string(request.ValuesYaml)).To(Equal("region: us\n"))
	g.Expect(request.FormState).To(Equal(previous.State))
}

func TestApplyDeploymentFormKeepsImmutableAnswersInManualMode(t *testing.T) {
	g := NewWithT(t)
	version, existing, previous := formDeploymentFixture(g)

	request := api.DeploymentRequest{
		ConfigurationMode: new(types.DeploymentConfigurationModeManual),
		ValuesYaml:        []byte("region: us\n"),
		FormState:         deploymentform.State{"region": "us", "replicas": 3.0},
	}
	err := applyDeploymentForm(&request, types.DeploymentTypeKubernetes, version, existing, previous,
		deploymentform.Choices{})
	g.Expect(err).NotTo(HaveOccurred())
	g.Expect(request.FormState).To(Equal(deploymentform.State{"region": "eu", "replicas": 3.0}))
}

func TestApplyDeploymentFormRejectsFormModeWithoutForm(t *testing.T) {
	g := NewWithT(t)
	version, existing, previous := formDeploymentFixture(g)
	next := *version
	next.FormConfigurationData, next.FormTemplateFileData = nil, nil

	request := api.DeploymentRequest{}
	err := applyDeploymentForm(&request, types.DeploymentTypeKubernetes, &next, existing, previous,
		deploymentform.Choices{})
	g.Expect(err).To(MatchError(ContainSubstring("has no configuration form")))
}
