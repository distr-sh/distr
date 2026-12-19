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
	schemaPath      = "configuration-form.schema.json"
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

func validateAgainstSchema(g Gomega, schema *jsonschema.Schema, spec []byte) error {
	var value any
	g.Expect(yaml.Unmarshal(spec, &value)).To(Succeed())
	data, err := json.Marshal(value)
	g.Expect(err).NotTo(HaveOccurred())
	instance, err := jsonschema.UnmarshalJSON(bytes.NewReader(data))
	g.Expect(err).NotTo(HaveOccurred())
	return schema.Validate(instance)
}

func TestSchemaAcceptsValidSpecs(t *testing.T) {
	g := NewWithT(t)
	schema := compileSchema(g)
	docsExample, err := os.ReadFile(docsExamplePath)
	g.Expect(err).NotTo(HaveOccurred())
	for _, spec := range [][]byte{[]byte(discussionSpec), docsExample} {
		mustParse(g, string(spec))
		g.Expect(validateAgainstSchema(g, schema, spec)).To(Succeed())
	}
}

func TestSchemaRejectsInvalidSpecs(t *testing.T) {
	schema := compileSchema(NewWithT(t))
	for name, invalid := range invalidSpecs {
		if !invalid.isSchemaRejected {
			continue
		}
		t.Run(name, func(t *testing.T) {
			g := NewWithT(t)
			g.Expect(validateAgainstSchema(g, schema, []byte(invalid.spec))).NotTo(Succeed())
		})
	}
}
