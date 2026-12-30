// Package deploymentform implements the deployment forms of application versions: the form
// configuration a vendor publishes with a version and the form state a deployment revision stores as
// the answers of the customer. The form configuration only describes the form; where an answer ends
// up is decided by the version's form template, which reads the state as .Form.
package deploymentform

import (
	"errors"
	"fmt"
	"math"
	"regexp"
	"slices"
	"strings"

	"github.com/distr-sh/distr/internal/openapischema"
	"github.com/oaswrap/spec/openapi"
	"gopkg.in/yaml.v3"
)

type FieldType string

const (
	FieldTypeText       FieldType = "text"
	FieldTypeNumber     FieldType = "number"
	FieldTypeBoolean    FieldType = "boolean"
	FieldTypeOptions    FieldType = "options"
	FieldTypeSecret     FieldType = "secret"
	FieldTypeLicenseKey FieldType = "licenseKey"
)

var fieldTypes = []FieldType{
	FieldTypeText, FieldTypeNumber, FieldTypeBoolean, FieldTypeOptions, FieldTypeSecret, FieldTypeLicenseKey,
}

func (FieldType) OpenAPISchema() *openapi.Schema {
	return openapischema.StringEnum(fieldTypes...)
}

// Configuration keeps the fields and groups in the order the vendor declared them, which is the
// order the form shows them in.
type Configuration struct {
	Fields []Field
	Groups []Group
}

type Field struct {
	Name        string
	Type        FieldType
	Label       string
	Description string
	// DefaultValue is a string, a float64 or a bool, depending on Type, or nil.
	DefaultValue any
	Immutable    bool
	Options      []Option
	Constraints  Constraints
}

type Option struct {
	Value string
	Label string
}

type Constraints struct {
	Required  bool
	Min       *float64
	Max       *float64
	MinLength *int
	MaxLength *int
	Pattern   string
}

type Group struct {
	ID          string
	Label       string
	Description string
	ShowIf      *Condition
	Fields      []Field
	Groups      []Group
}

// Condition shows a group when the field at the absolute dotted path Field has one of the values In.
type Condition struct {
	Field string
	In    []any
}

// Field and group names become keys of .Form in a template, where only an identifier can be read
// with the dot syntax.
var namePattern = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]*$`)

// ParseConfiguration reads and validates a form configuration. Its errors are meant for the vendor who
// wrote it.
func ParseConfiguration(data []byte) (*Configuration, error) {
	var doc yaml.Node
	if err := yaml.Unmarshal(data, &doc); err != nil {
		return nil, fmt.Errorf("form configuration is not valid YAML: %w", err)
	}
	if len(doc.Content) == 0 {
		return nil, errors.New("form configuration is empty")
	}
	root := doc.Content[0]
	if err := checkKeys(root, "form configuration", "fields", "groups"); err != nil {
		return nil, err
	}
	configuration := &Configuration{}
	var err error
	if configuration.Fields, configuration.Groups, err = parseContainer(root, ""); err != nil {
		return nil, err
	}
	if len(configuration.Fields) == 0 && len(configuration.Groups) == 0 {
		return nil, errors.New("form configuration has no fields")
	}
	if err := configuration.validate(); err != nil {
		return nil, err
	}
	return configuration, nil
}

// ValidateConfiguration checks the form configuration of a version together with the form template
// that reads its answers. Its errors are meant for the vendor who uploads them.
func ValidateConfiguration(configurationData, templateData []byte) error {
	if len(configurationData) == 0 {
		return errors.New("a form template needs a form configuration that defines its fields")
	} else if len(templateData) == 0 {
		return errors.New("a form configuration needs a form template that reads its answers")
	} else if _, err := ParseConfiguration(configurationData); err != nil {
		return fmt.Errorf("invalid form configuration: %w", err)
	} else if err := validateTemplate(templateData); err != nil {
		return fmt.Errorf("invalid form template: %w", err)
	}
	return nil
}

func parseContainer(node *yaml.Node, prefix string) ([]Field, []Group, error) {
	var fields []Field
	var groups []Group
	for key, value := range mappingPairs(node) {
		switch key.Value {
		case "fields":
			if value.Kind != yaml.MappingNode {
				return nil, nil, nodeError(value, "fields must be a mapping of field names to fields")
			}
			for nameNode, fieldNode := range mappingPairs(value) {
				field, err := parseField(nameNode.Value, joinPath(prefix, nameNode.Value), fieldNode)
				if err != nil {
					return nil, nil, err
				}
				fields = append(fields, field)
			}
		case "groups":
			if value.Kind != yaml.SequenceNode {
				return nil, nil, nodeError(value, "groups must be a list")
			}
			for _, groupNode := range value.Content {
				group, err := parseGroup(groupNode, prefix)
				if err != nil {
					return nil, nil, err
				}
				groups = append(groups, group)
			}
		}
	}
	return fields, groups, nil
}

func parseField(name, path string, node *yaml.Node) (Field, error) {
	where := fmt.Sprintf("field %q", path)
	if err := checkKeys(node, where,
		"type", "label", "description", "defaultValue", "immutable", "options", "constraints"); err != nil {
		return Field{}, err
	}
	var raw struct {
		Type        FieldType `yaml:"type"`
		Label       string    `yaml:"label"`
		Description string    `yaml:"description"`
		Immutable   bool      `yaml:"immutable"`
	}
	if err := decodeWithout(node, &raw, "defaultValue", "options", "constraints"); err != nil {
		return Field{}, nodeError(node, "%s: %v", where, err)
	}
	field := Field{
		Name:        name,
		Type:        raw.Type,
		Label:       raw.Label,
		Description: raw.Description,
		Immutable:   raw.Immutable,
	}
	if defaultNode := child(node, "defaultValue"); defaultNode != nil {
		value, err := scalarValue(defaultNode)
		if err != nil {
			return Field{}, nodeError(defaultNode, "%s: defaultValue %v", where, err)
		}
		field.DefaultValue = value
	}
	if value := child(node, "options"); value != nil {
		if value.Kind != yaml.SequenceNode {
			return Field{}, nodeError(value, "%s: options must be a list", where)
		}
		for _, optionNode := range value.Content {
			if err := checkKeys(optionNode, where+" option", "value", "label"); err != nil {
				return Field{}, err
			}
			var option struct {
				Value string `yaml:"value"`
				Label string `yaml:"label"`
			}
			if err := optionNode.Decode(&option); err != nil {
				return Field{}, nodeError(optionNode, "%s: %v", where, err)
			}
			field.Options = append(field.Options, Option{Value: option.Value, Label: option.Label})
		}
	}
	if constraintsNode := child(node, "constraints"); constraintsNode != nil {
		if err := checkKeys(constraintsNode, where+" constraints",
			"required", "min", "max", "minLength", "maxLength", "pattern"); err != nil {
			return Field{}, err
		}
		var constraints struct {
			Required  bool     `yaml:"required"`
			Min       *float64 `yaml:"min"`
			Max       *float64 `yaml:"max"`
			MinLength *int     `yaml:"minLength"`
			MaxLength *int     `yaml:"maxLength"`
			Pattern   string   `yaml:"pattern"`
		}
		if err := constraintsNode.Decode(&constraints); err != nil {
			return Field{}, nodeError(constraintsNode, "%s: constraints: %v", where, err)
		}
		field.Constraints = Constraints(constraints)
	}
	return field, nil
}

func parseGroup(node *yaml.Node, prefix string) (Group, error) {
	if err := checkKeys(node, "group", "id", "label", "description", "showIf", "fields", "groups"); err != nil {
		return Group{}, err
	}
	var raw struct {
		ID          string `yaml:"id"`
		Label       string `yaml:"label"`
		Description string `yaml:"description"`
	}
	if err := decodeWithout(node, &raw, "showIf", "fields", "groups"); err != nil {
		return Group{}, nodeError(node, "group: %v", err)
	}
	if raw.ID == "" {
		return Group{}, nodeError(node, "group without id")
	}
	path := joinPath(prefix, raw.ID)
	where := fmt.Sprintf("group %q", path)
	group := Group{ID: raw.ID, Label: raw.Label, Description: raw.Description}
	if showIfNode := child(node, "showIf"); showIfNode != nil {
		if err := checkKeys(showIfNode, where+" showIf", "field", "in"); err != nil {
			return Group{}, err
		}
		var condition struct {
			Field string `yaml:"field"`
		}
		if err := decodeWithout(showIfNode, &condition, "in"); err != nil {
			return Group{}, nodeError(showIfNode, "%s: showIf: %v", where, err)
		}
		group.ShowIf = &Condition{Field: condition.Field}
		if inNode := child(showIfNode, "in"); inNode != nil {
			if inNode.Kind != yaml.SequenceNode {
				return Group{}, nodeError(inNode, "%s: showIf in must be a list", where)
			}
			for _, valueNode := range inNode.Content {
				value, err := scalarValue(valueNode)
				if err != nil {
					return Group{}, nodeError(valueNode, "%s: showIf value %v", where, err)
				}
				group.ShowIf.In = append(group.ShowIf.In, value)
			}
		}
	}
	var err error
	if group.Fields, group.Groups, err = parseContainer(node, path); err != nil {
		return Group{}, err
	}
	return group, nil
}

// validate checks what parsing cannot see on its own, most of all the references between fields.
func (c *Configuration) validate() error {
	declared := map[string]Field{}
	var validateContainer func(prefix string, fields []Field, groups []Group) error
	validateContainer = func(prefix string, fields []Field, groups []Group) error {
		names := map[string]bool{}
		for _, field := range fields {
			path := joinPath(prefix, field.Name)
			if err := checkName(names, field.Name, fmt.Sprintf("field %q", path)); err != nil {
				return err
			}
			if err := validateField(field); err != nil {
				return fmt.Errorf("field %q: %w", path, err)
			}
			declared[path] = field
		}
		for _, group := range groups {
			path := joinPath(prefix, group.ID)
			if err := checkName(names, group.ID, fmt.Sprintf("group %q", path)); err != nil {
				return err
			}
			if group.ShowIf != nil {
				if err := validateCondition(*group.ShowIf, declared); err != nil {
					return fmt.Errorf("group %q: showIf: %w", path, err)
				}
			}
			if err := validateContainer(path, group.Fields, group.Groups); err != nil {
				return err
			}
		}
		return nil
	}
	return validateContainer("", c.Fields, c.Groups)
}

func checkName(names map[string]bool, name, where string) error {
	if !namePattern.MatchString(name) {
		return fmt.Errorf("%s: names may only contain letters, digits and underscores "+
			"and must not start with a digit", where)
	}
	if names[name] {
		return fmt.Errorf("%s: a field or group with this name already exists at this level", where)
	}
	names[name] = true
	return nil
}

func validateField(field Field) error {
	if !slices.Contains(fieldTypes, field.Type) {
		return fmt.Errorf("unknown type %q", field.Type)
	}
	if field.Type == FieldTypeOptions {
		if len(field.Options) == 0 {
			return errors.New("options fields need at least one option")
		}
		values := map[string]bool{}
		for _, option := range field.Options {
			if option.Value == "" {
				return errors.New("option without a value")
			}
			if values[option.Value] {
				return fmt.Errorf("option %q is listed twice", option.Value)
			}
			values[option.Value] = true
		}
	} else if len(field.Options) > 0 {
		return errors.New("only options fields have options")
	}
	if err := validateConstraints(field.Type, field.Constraints); err != nil {
		return err
	}
	if field.DefaultValue != nil {
		if field.Type == FieldTypeSecret || field.Type == FieldTypeLicenseKey {
			return fmt.Errorf("%s fields cannot have a default value", field.Type)
		}
		if message := validateValue(field, field.DefaultValue, nil); message != "" {
			return fmt.Errorf("invalid defaultValue: %s", message)
		}
	}
	return nil
}

func validateConstraints(fieldType FieldType, c Constraints) error {
	if c.Required && fieldType == FieldTypeBoolean {
		return errors.New("required does not apply to boolean fields")
	}
	if (c.Min != nil || c.Max != nil) && fieldType != FieldTypeNumber {
		return errors.New("min and max only apply to number fields")
	}
	if !isFinite(c.Min) || !isFinite(c.Max) {
		return errors.New("min and max must be finite numbers")
	}
	if c.Min != nil && c.Max != nil && *c.Min > *c.Max {
		return errors.New("min is greater than max")
	}
	if (c.MinLength != nil || c.MaxLength != nil || c.Pattern != "") && fieldType != FieldTypeText {
		return errors.New("minLength, maxLength and pattern only apply to text fields")
	}
	if (c.MinLength != nil && *c.MinLength < 0) || (c.MaxLength != nil && *c.MaxLength < 0) {
		return errors.New("minLength and maxLength must not be negative")
	}
	if c.MinLength != nil && c.MaxLength != nil && *c.MinLength > *c.MaxLength {
		return errors.New("minLength is greater than maxLength")
	}
	if c.Pattern != "" {
		if _, err := regexp.Compile(c.Pattern); err != nil {
			return fmt.Errorf("invalid pattern: %w", err)
		}
	}
	return nil
}

// validateCondition requires the field of a condition to be declared before the group, which rules
// out a group depending on its own fields and two groups depending on each other.
func validateCondition(condition Condition, declared map[string]Field) error {
	field, ok := declared[condition.Field]
	if !ok {
		return fmt.Errorf("field %q is not declared before this group", condition.Field)
	}
	if len(condition.In) == 0 {
		return errors.New("in needs at least one value")
	}
	for _, value := range condition.In {
		if !hasValueType(field.Type, value) {
			return fmt.Errorf("value %v does not match the %s field %q", value, field.Type, condition.Field)
		}
		if field.Type == FieldTypeOptions && !field.hasOption(value.(string)) {
			return fmt.Errorf("%q is not an option of field %q", value, condition.Field)
		}
	}
	return nil
}

func (f Field) hasOption(value string) bool {
	return slices.ContainsFunc(f.Options, func(o Option) bool { return o.Value == value })
}

func hasValueType(fieldType FieldType, value any) bool {
	switch value.(type) {
	case string:
		return fieldType != FieldTypeNumber && fieldType != FieldTypeBoolean
	case float64:
		return fieldType == FieldTypeNumber
	case bool:
		return fieldType == FieldTypeBoolean
	default:
		return false
	}
}

// scalarValue decodes a YAML scalar into the representation form state uses after a JSON round
// trip: every number is a float64.
func scalarValue(node *yaml.Node) (any, error) {
	if node.Kind != yaml.ScalarNode {
		return nil, errors.New("must be a string, a number or a boolean")
	}
	var value any
	if err := node.Decode(&value); err != nil {
		return nil, err
	}
	switch v := value.(type) {
	case nil:
		return nil, nil
	case string, bool:
		return v, nil
	case int:
		return float64(v), nil
	case uint64:
		return float64(v), nil
	case float64:
		if math.IsNaN(v) || math.IsInf(v, 0) {
			return nil, errors.New("must be a finite number")
		}
		return v, nil
	default:
		return nil, errors.New("must be a string, a number or a boolean")
	}
}

func isFinite(number *float64) bool {
	return number == nil || !math.IsNaN(*number) && !math.IsInf(*number, 0)
}

// mappingPairs yields the keys and values of a mapping node in document order.
func mappingPairs(node *yaml.Node) func(yield func(*yaml.Node, *yaml.Node) bool) {
	return func(yield func(*yaml.Node, *yaml.Node) bool) {
		if node.Kind != yaml.MappingNode {
			return
		}
		for i := 0; i+1 < len(node.Content); i += 2 {
			if !yield(node.Content[i], node.Content[i+1]) {
				return
			}
		}
	}
}

func child(node *yaml.Node, key string) *yaml.Node {
	for k, value := range mappingPairs(node) {
		if k.Value == key {
			return value
		}
	}
	return nil
}

// decodeWithout decodes the scalar keys of a mapping into out, leaving out the nested keys a
// caller reads node by node.
func decodeWithout(node *yaml.Node, out any, nested ...string) error {
	scalars := &yaml.Node{Kind: yaml.MappingNode, Tag: node.Tag, Line: node.Line, Column: node.Column}
	for key, value := range mappingPairs(node) {
		if !slices.Contains(nested, key.Value) {
			scalars.Content = append(scalars.Content, key, value)
		}
	}
	return scalars.Decode(out)
}

// checkKeys rejects keys a form configuration does not know, which would otherwise be ignored silently, so that a
// misspelled showIf or constraint does not go unnoticed. A null would be ignored the same way, except as a
// defaultValue, where it means none.
func checkKeys(node *yaml.Node, where string, allowed ...string) error {
	if node.Kind != yaml.MappingNode {
		return nodeError(node, "%s must be a mapping", where)
	}
	for key, value := range mappingPairs(node) {
		if !slices.Contains(allowed, key.Value) {
			return nodeError(key, "%s: unknown key %q, expected one of %s", where, key.Value, strings.Join(allowed, ", "))
		}
		if key.Value != "defaultValue" && value.ShortTag() == "!!null" {
			return nodeError(key, "%s: %s must not be empty", where, key.Value)
		}
	}
	return nil
}

func nodeError(node *yaml.Node, format string, args ...any) error {
	return fmt.Errorf("line %d: %s", node.Line, fmt.Sprintf(format, args...))
}

func joinPath(prefix, name string) string {
	if prefix == "" {
		return name
	}
	return prefix + "." + name
}
