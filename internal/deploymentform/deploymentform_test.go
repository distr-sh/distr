package deploymentform

import (
	"testing"

	. "github.com/onsi/gomega"
)

const discussionSpec = `
fields:
  cloudProvider:
    type: options
    label: Cloud provider
    immutable: true
    options:
      - { value: aws, label: AWS }
      - { value: gcp, label: Google Cloud }
      - { value: hyperv, label: Hyper-V }
    constraints: { required: true }
  licenseKey:
    type: licenseKey
    label: License key
    constraints: { required: true }

groups:
  - id: aws
    label: AWS
    showIf: { field: cloudProvider, in: [aws] }
    fields:
      region:
        type: text
        label: Region
        defaultValue: eu-central-1
        immutable: true
        constraints: { required: true }
      externalDatabase:
        type: boolean
        label: Use external database
        defaultValue: false
        immutable: true
    groups:
      - id: database
        label: External database
        showIf: { field: aws.externalDatabase, in: [true] }
        fields:
          url:
            type: secret
            label: PostgreSQL URL
            constraints: { required: true }

  - id: gcp
    label: Google Cloud
    showIf: { field: cloudProvider, in: [gcp] }
    fields:
      projectId:
        type: text
        label: Project ID
        immutable: true
        constraints: { required: true, pattern: "^[a-z][a-z0-9-]{4,28}[a-z0-9]$" }

  - id: hyperv
    label: Hyper-V
    showIf: { field: cloudProvider, in: [hyperv] }
    fields:
      storageClass:
        type: text
        label: Storage class
        defaultValue: standard
        immutable: true
`

var discussionChoices = Choices{SecretKeys: []string{"POSTGRES_URL"}, LicenseKeyNames: []string{"production"}}

func mustParse(g Gomega, spec string) *Spec {
	parsed, err := Parse([]byte(spec))
	g.Expect(err).NotTo(HaveOccurred())
	return parsed
}

func TestParseKeepsDeclarationOrder(t *testing.T) {
	g := NewWithT(t)
	spec := mustParse(g, discussionSpec)
	g.Expect(spec.Fields).To(HaveLen(2))
	g.Expect(spec.Fields[0].Name).To(Equal("cloudProvider"))
	g.Expect(spec.Fields[1].Name).To(Equal("licenseKey"))
	g.Expect(spec.Groups).To(HaveLen(3))
	g.Expect(spec.Groups[0].Groups[0].ShowIf).To(Equal(&Condition{Field: "aws.externalDatabase", In: []any{true}}))
	g.Expect(spec.Groups[0].Fields[0].DefaultValue).To(Equal("eu-central-1"))
}

// invalidSpecs maps every invalid spec to whether the JSON schema of the website rejects it too.
var invalidSpecs = map[string]struct {
	spec             string
	isSchemaRejected bool
}{
	"unknown key": {`fields: { a: { type: text, showif: x } }`, true},
	"condition on a later group": {`
groups:
  - id: a
    showIf: { field: b.enabled, in: [true] }
    fields: { x: { type: text } }
  - id: b
    fields: { enabled: { type: boolean } }`, false},
	"condition on an own field": {`
groups:
  - id: g
    showIf: { field: g.x, in: [true] }
    fields: { x: { type: boolean } }`, false},
	"condition value of the wrong type": {`
fields: { enabled: { type: boolean } }
groups: [{ id: g, showIf: { field: enabled, in: ["yes"] }, fields: { x: { type: text } } }]`, false},
	"unknown option in condition": {`
fields: { mode: { type: options, options: [{ value: a }] } }
groups: [{ id: g, showIf: { field: mode, in: [b] }, fields: { x: { type: text } } }]`, false},
	"field and group with the same name": {`
fields: { x: { type: text } }
groups: [{ id: x, fields: { y: { type: text } } }]`, false},
	"name that is no identifier":     {`fields: { my-field: { type: text } }`, true},
	"default violating a constraint": {`fields: { a: { type: number, defaultValue: 0, constraints: { min: 1 } } }`, false},
	"default of another type":        {`fields: { a: { type: number, defaultValue: "one" } }`, true},
	"constraint of another type":     {`fields: { a: { type: number, constraints: { pattern: "x" } } }`, true},
	"required boolean":               {`fields: { a: { type: boolean, constraints: { required: true } } }`, true},
	"default for a secret":           {`fields: { a: { type: secret, defaultValue: KEY } }`, true},
	"options without options type":   {`fields: { a: { type: text, options: [{ value: b }] } }`, true},
	"options type without options":   {`fields: { a: { type: options } }`, true},
	"empty spec":                     {`fields: {}`, true},
	"unknown type":                   {`fields: { a: { type: list } }`, true},
	"group without id":               {`groups: [{ fields: { a: { type: text } } }]`, true},
	"invalid pattern":                {`fields: { a: { type: text, constraints: { pattern: "(" } } }`, false},
	"default outside the options": {
		`fields: { a: { type: options, defaultValue: c, options: [{ value: b }] } }`, false,
	},
	"template syntax in a text default": {
		`fields: { a: { type: text, defaultValue: "{{ .Secrets.X }}" } }`, true,
	},
	"closing template delimiters in a text default": {`fields: { a: { type: text, defaultValue: "a }}" } }`, true},
	"infinite max": {`fields: { a: { type: number, constraints: { max: .inf } } }`, false},
	"NaN min":      {`fields: { a: { type: number, constraints: { min: .nan } } }`, false},
}

func TestParseRejectsInvalidSpecs(t *testing.T) {
	for name, invalid := range invalidSpecs {
		t.Run(name, func(t *testing.T) {
			_, err := Parse([]byte(invalid.spec))
			NewWithT(t).Expect(err).To(HaveOccurred())
		})
	}
}

func TestPrepareNewDeployment(t *testing.T) {
	g := NewWithT(t)
	spec := mustParse(g, discussionSpec)

	initial := Prepare(spec, nil, nil, discussionChoices)
	g.Expect(initial.State).To(Equal(State{"cloudProvider": "", "licenseKey": ""}))
	g.Expect(initial.Errors).To(Equal([]FieldError{
		{Path: "cloudProvider", Message: "This field is required"},
		{Path: "licenseKey", Message: "This field is required"},
	}))

	answered := Prepare(spec, State{
		"cloudProvider": "aws",
		"licenseKey":    "production",
		"aws":           map[string]any{"externalDatabase": true, "database": map[string]any{"url": "POSTGRES_URL"}},
		"gcp":           map[string]any{"projectId": "ignored"},
	}, nil, discussionChoices)
	g.Expect(answered.Valid()).To(BeTrue())
	g.Expect(answered.State).To(Equal(State{
		"cloudProvider": "aws",
		"licenseKey":    "production",
		"aws": State{
			"region":           "eu-central-1",
			"externalDatabase": true,
			"database":         State{"url": "POSTGRES_URL"},
		},
	}))
}

func TestPrepareValidatesVisibleFieldsOnly(t *testing.T) {
	g := NewWithT(t)
	spec := mustParse(g, discussionSpec)

	result := Prepare(spec, State{
		"cloudProvider": "gcp",
		"licenseKey":    "staging",
		"gcp":           map[string]any{"projectId": "Invalid Project"},
		"aws":           map[string]any{"region": ""},
	}, nil, discussionChoices)
	g.Expect(result.Errors).To(Equal([]FieldError{
		{Path: "licenseKey", Message: "The license key staging does not exist"},
		{Path: "gcp.projectId", Message: "Must match the pattern ^[a-z][a-z0-9-]{4,28}[a-z0-9]$"},
	}))
}

func TestPrepareCarriesStateToTheNextVersion(t *testing.T) {
	g := NewWithT(t)
	previousSpec := mustParse(g, discussionSpec)
	previous := &Previous{Spec: previousSpec, State: State{
		"cloudProvider": "aws",
		"licenseKey":    "production",
		"aws":           map[string]any{"region": "us-east-1", "externalDatabase": false},
	}}
	nextSpec := mustParse(g, `
fields:
  cloudProvider:
    type: options
    immutable: true
    options: [{ value: aws }, { value: gcp }]
  licenseKey:
    type: text
groups:
  - id: aws
    showIf: { field: cloudProvider, in: [aws] }
    fields:
      region: { type: text, immutable: true }
      replicas: { type: number, defaultValue: 2 }
      bucket: { type: text, constraints: { required: true } }
`)

	carried := Prepare(nextSpec, nil, previous, discussionChoices)
	g.Expect(carried.State).To(Equal(State{
		"cloudProvider": "aws",
		"licenseKey":    "",
		"aws":           State{"region": "us-east-1", "replicas": float64(2), "bucket": ""},
	}))
	g.Expect(carried.Locked).To(Equal([]string{"cloudProvider", "aws.region"}))
	g.Expect(carried.Errors).To(Equal([]FieldError{{Path: "aws.bucket", Message: "This field is required"}}))

	tampered := Prepare(nextSpec, State{
		"cloudProvider": "gcp",
		"aws":           map[string]any{"region": "eu-west-1", "replicas": 3, "bucket": "backups"},
	}, previous, discussionChoices)
	g.Expect(tampered.Valid()).To(BeTrue())
	g.Expect(tampered.State).To(Equal(State{
		"cloudProvider": "aws",
		"licenseKey":    "",
		"aws":           State{"region": "us-east-1", "replicas": float64(3), "bucket": "backups"},
	}))
}

func TestPrepareKeepsAHiddenImmutableGroupHidden(t *testing.T) {
	g := NewWithT(t)
	spec := mustParse(g, discussionSpec)
	previous := &Previous{Spec: spec, State: State{
		"cloudProvider": "aws",
		"licenseKey":    "production",
		"aws":           map[string]any{"region": "eu-central-1", "externalDatabase": false},
	}}

	result := Prepare(spec, State{
		"cloudProvider": "aws",
		"licenseKey":    "production",
		"aws":           map[string]any{"region": "eu-central-1", "externalDatabase": true},
	}, previous, discussionChoices)
	g.Expect(result.Valid()).To(BeTrue())
	g.Expect(result.State["aws"]).To(Equal(State{"region": "eu-central-1", "externalDatabase": false}))
}

func TestTemplateDataReplacesReferences(t *testing.T) {
	g := NewWithT(t)
	spec := mustParse(g, discussionSpec)
	data := TemplateData(spec, State{
		"cloudProvider": "aws",
		"licenseKey":    "production",
		"aws":           State{"region": "eu-central-1", "externalDatabase": true, "database": State{"url": "POSTGRES_URL"}},
	}, func(key string) string { return "secret:" + key }, func(name string) string { return "license:" + name })
	g.Expect(data).To(Equal(map[string]any{
		"cloudProvider": "aws",
		"licenseKey":    "license:production",
		"aws": map[string]any{
			"region":           "eu-central-1",
			"externalDatabase": true,
			"database":         map[string]any{"url": "secret:POSTGRES_URL"},
		},
	}))
}
