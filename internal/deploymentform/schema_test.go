package deploymentform

import (
	"bytes"
	"encoding/json"
	"os"
	"testing"

	. "github.com/onsi/gomega"
	"github.com/santhosh-tekuri/jsonschema/v6"
	"gopkg.in/yaml.v3"
)

const (
	schemaPath      = "form-configuration.schema.json"
	docsExamplePath = "../../website/src/content/docs/docs/controllers/configuration/configuration-forms/form.yaml"
)

func compileSchema(g Gomega) *jsonschema.Schema {
	file, err := os.Open(schemaPath)
	g.Expect(err).NotTo(HaveOccurred())
	defer file.Close()
	doc, err := jsonschema.UnmarshalJSON(file)
	g.Expect(err).NotTo(HaveOccurred())
	compiler := jsonschema.NewCompiler()
	g.Expect(compiler.AddResource(schemaPath, doc)).To(Succeed())
	schema, err := compiler.Compile(schemaPath)
	g.Expect(err).NotTo(HaveOccurred())
	return schema
}

func validateAgainstSchema(g Gomega, schema *jsonschema.Schema, configuration []byte) error {
	var value any
	g.Expect(yaml.Unmarshal(configuration, &value)).To(Succeed())
	data, err := json.Marshal(value)
	g.Expect(err).NotTo(HaveOccurred())
	instance, err := jsonschema.UnmarshalJSON(bytes.NewReader(data))
	g.Expect(err).NotTo(HaveOccurred())
	return schema.Validate(instance)
}

func TestSchemaAcceptsValidConfigurations(t *testing.T) {
	g := NewWithT(t)
	schema := compileSchema(g)
	docsExample, err := os.ReadFile(docsExamplePath)
	g.Expect(err).NotTo(HaveOccurred())
	for _, configuration := range [][]byte{[]byte(discussionConfiguration), docsExample} {
		mustParseConfiguration(g, string(configuration))
		g.Expect(validateAgainstSchema(g, schema, configuration)).To(Succeed())
	}
}

func TestSchemaRejectsInvalidConfigurations(t *testing.T) {
	schema := compileSchema(NewWithT(t))
	for name, invalid := range invalidConfigurations {
		if !invalid.isSchemaRejected {
			continue
		}
		t.Run(name, func(t *testing.T) {
			g := NewWithT(t)
			g.Expect(validateAgainstSchema(g, schema, []byte(invalid.configuration))).NotTo(Succeed())
		})
	}
}
