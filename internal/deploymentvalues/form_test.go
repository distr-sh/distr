package deploymentvalues

import (
	"testing"

	"github.com/distr-sh/distr/internal/types"
	. "github.com/onsi/gomega"
)

const discussionValuesTemplate = `global:
  cloudProvider: {{ .Form.cloudProvider }}
  licenseKey: {{ .Form.licenseKey }}

{{- if eq .Form.cloudProvider "aws" }}
aws:
  region: {{ printf "%q" .Form.aws.region }}
postgresql:
  enabled: {{ not .Form.aws.externalDatabase }}
{{- if .Form.aws.externalDatabase }}
externalDatabase:
  enabled: true
  url: {{ .Form.aws.database.url }}
{{- end }}
{{- end }}

{{- if eq .Form.cloudProvider "gcp" }}
gcp:
  projectId: {{ .Form.gcp.projectId }}
{{- end }}
`

func TestRenderFormKeepsReferences(t *testing.T) {
	g := NewWithT(t)
	form := map[string]any{
		"cloudProvider": "aws",
		"licenseKey":    LicenseKeyReference("production"),
		"aws": map[string]any{
			"region":           "eu-central-1",
			"externalDatabase": true,
			"database":         map[string]any{"url": SecretReference("POSTGRES_URL")},
		},
	}

	rendered, err := RenderForm("values", []byte(discussionValuesTemplate), form,
		[]string{"POSTGRES_URL"}, []string{"production"})
	g.Expect(err).NotTo(HaveOccurred())
	g.Expect(string(rendered)).To(Equal(`global:
  cloudProvider: aws
  licenseKey: {{ .LicenseKeys.production }}
aws:
  region: "eu-central-1"
postgresql:
  enabled: false
externalDatabase:
  enabled: true
  url: {{ .Secrets.POSTGRES_URL }}
`))
}

func TestRenderFormFailsOnAFieldOfAHiddenGroup(t *testing.T) {
	g := NewWithT(t)
	_, err := RenderForm("values", []byte(`projectId: {{ .Form.gcp.projectId }}`),
		map[string]any{"cloudProvider": "aws"}, nil, nil)
	g.Expect(err).To(MatchError(ErrInvalidTemplate))
}

func TestQuotedLicenseKeyReferenceResolvesAtDeploy(t *testing.T) {
	g := NewWithT(t)
	form := map[string]any{"licenseKey": LicenseKeyReference("Distr Enterprise")}

	rendered, err := RenderForm("values", []byte(`licenseKey: {{ printf "%q" .Form.licenseKey }}`),
		form, nil, []string{"Distr Enterprise"})
	g.Expect(err).NotTo(HaveOccurred())

	tpl, err := parseTemplateBytes("values", rendered)
	g.Expect(err).NotTo(HaveOccurred())
	resolved, err := executeTemplate(tpl, templateData{LicenseKeys: map[string]string{"Distr Enterprise": "TOKEN"}})
	g.Expect(err).NotTo(HaveOccurred())
	g.Expect(string(resolved)).To(Equal(`licenseKey: "TOKEN"`))
}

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

func TestValidateFormTemplateRequiresReadingTheForm(t *testing.T) {
	g := NewWithT(t)
	g.Expect(ValidateFormTemplate([]byte(discussionValuesTemplate))).To(Succeed())
	g.Expect(ValidateFormTemplate([]byte(`{{ define "x" }}{{ $.Form.a }}{{ end }}{{ template "x" . }}`))).To(Succeed())
	g.Expect(ValidateFormTemplate([]byte(`replicaCount: 2`))).NotTo(Succeed())
}
