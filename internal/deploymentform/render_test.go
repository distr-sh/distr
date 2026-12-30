package deploymentform

import (
	"bytes"
	"testing"
	"text/template"

	"github.com/distr-sh/distr/internal/deploymentvalues"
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

func TestRenderKeepsReferences(t *testing.T) {
	g := NewWithT(t)
	configuration := mustParseConfiguration(g, discussionConfiguration)
	state := State{
		"cloudProvider": "aws",
		"licenseKey":    "production",
		"aws":           State{"region": "eu-central-1", "externalDatabase": true, "database": State{"url": "POSTGRES_URL"}},
	}

	rendered, err := render([]byte(discussionValuesTemplate), configuration, state, discussionChoices)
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

func TestRenderFailsOnAFieldOfAHiddenGroup(t *testing.T) {
	g := NewWithT(t)
	configuration := mustParseConfiguration(g, discussionConfiguration)
	_, err := render([]byte(`projectId: {{ .Form.gcp.projectId }}`), configuration,
		State{"cloudProvider": "aws", "licenseKey": "production"}, discussionChoices)
	g.Expect(err).To(HaveOccurred())
}

func TestRenderPrintsNumbersWithoutExponent(t *testing.T) {
	g := NewWithT(t)
	configuration := mustParseConfiguration(g, `fields: { size: { type: number }, ratio: { type: number } }`)

	rendered, err := render(
		[]byte(`{{ .Form.size }} {{ printf "%v" .Form.size }} {{ .Form.ratio }} {{ gt .Form.size 1.5 }}`),
		configuration, State{"size": 25000000.0, "ratio": 0.00001}, Choices{})
	g.Expect(err).NotTo(HaveOccurred())
	g.Expect(string(rendered)).To(Equal("25000000 25000000 0.00001 true"))
}

func TestQuotedLicenseKeyReferenceResolvesAtDeploy(t *testing.T) {
	g := NewWithT(t)
	configuration := mustParseConfiguration(g, `fields: { licenseKey: { type: licenseKey } }`)

	rendered, err := render([]byte(`licenseKey: {{ printf "%q" .Form.licenseKey }}`), configuration,
		State{"licenseKey": "Distr Enterprise"}, Choices{LicenseKeyNames: []string{"Distr Enterprise"}})
	g.Expect(err).NotTo(HaveOccurred())

	tpl, err := template.New("values").Option("missingkey=error").Funcs(deploymentvalues.TemplateFuncs).
		Parse(string(rendered))
	g.Expect(err).NotTo(HaveOccurred())
	var resolved bytes.Buffer
	g.Expect(tpl.Execute(&resolved, struct{ LicenseKeys map[string]string }{
		LicenseKeys: map[string]string{"Distr Enterprise": "TOKEN"},
	})).To(Succeed())
	g.Expect(resolved.String()).To(Equal(`licenseKey: "TOKEN"`))
}

func TestValidateTemplateRequiresReadingTheForm(t *testing.T) {
	g := NewWithT(t)
	g.Expect(validateTemplate([]byte(discussionValuesTemplate))).To(Succeed())
	g.Expect(validateTemplate([]byte(`{{ define "x" }}{{ $.Form.a }}{{ end }}{{ template "x" . }}`))).To(Succeed())
	g.Expect(validateTemplate([]byte(`replicaCount: 2`))).NotTo(Succeed())
}
