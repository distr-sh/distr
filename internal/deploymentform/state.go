package deploymentform

import (
	"encoding/json"
	"fmt"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"github.com/distr-sh/distr/internal/deploymentvalues"
)

// State is the form state of a deployment revision: the answers nested by group id, holding a
// string, a float64, a bool or nil per field. Secret and license key fields hold the key or the
// name, never the value. Hidden groups are absent.
type State = map[string]any

// UnmarshalState decodes the JSON a revision stores its form state as, which is nil for none.
func UnmarshalState(data []byte) (State, error) {
	if len(data) == 0 {
		return nil, nil
	}
	var state State
	if err := json.Unmarshal(data, &state); err != nil {
		return nil, fmt.Errorf("invalid form state: %w", err)
	}
	return state, nil
}

// Previous is the form state of the latest revision together with the form configuration it was saved
// with.
type Previous struct {
	Configuration *Configuration
	State         State
}

// Choices are the secrets and license keys a deployment can reference.
type Choices struct {
	SecretKeys      []string
	LicenseKeyNames []string
}

type FieldError struct {
	Path    string
	Message string
}

type Result struct {
	State State
	// Locked are the paths of the immutable fields whose value was carried over and cannot change.
	Locked []string
	// Errors are in the order the form shows the fields.
	Errors []FieldError
}

func (r Result) Valid() bool {
	return len(r.Errors) == 0
}

// Prepare resolves the form state a revision with the form configuration gets.
//
// The state is carried over from previous: fields with the same path and the same type keep their
// value, and all others start with their default. Answers replace these values field by field, except
// for the immutable fields previous already answered, which keep their value. Only visible fields end
// up in the state, and each of them is validated.
func Prepare(configuration *Configuration, answers State, previous *Previous, choices Choices) Result {
	var previousFields map[string]Field
	if previous != nil && previous.Configuration != nil {
		previousFields = previous.Configuration.fieldsByPath()
	}
	carried := func(path string, field Field) (any, bool) {
		if previousField, ok := previousFields[path]; !ok || previousField.Type != field.Type {
			return nil, false
		}
		return lookup(previous.State, path)
	}

	result := Result{State: State{}}
	resolved := map[string]any{}
	var walk func(prefix string, fields []Field, groups []Group, target State)
	walk = func(prefix string, fields []Field, groups []Group, target State) {
		for _, field := range fields {
			path := joinPath(prefix, field.Name)
			var value any
			var present bool
			if previousValue, ok := carried(path, field); ok && field.Immutable {
				value, present = previousValue, true
				result.Locked = append(result.Locked, path)
			} else if value, present = lookup(answers, path); !present {
				value, present = previousValue, ok
			}
			if !present {
				value = field.initialValue()
			}
			value = normalize(value)
			target[field.Name] = value
			resolved[path] = value
			if message := validateValue(field, value, &choices); message != "" {
				result.Errors = append(result.Errors, FieldError{Path: path, Message: message})
			}
		}
		for _, group := range groups {
			if group.ShowIf != nil && !group.ShowIf.matches(resolved) {
				continue
			}
			nested := State{}
			target[group.ID] = nested
			walk(joinPath(prefix, group.ID), group.Fields, group.Groups, nested)
		}
	}
	walk("", configuration.Fields, configuration.Groups, result.State)
	return result
}

// templateNumber keeps a template from printing a large float64 with an exponent, such as 1e+06.
type templateNumber float64

func (n templateNumber) String() string {
	return strconv.FormatFloat(float64(n), 'f', -1, 64)
}

// templateData is the state as a template reads it in .Form: a secret or license key field holds the
// reference that the deploy render resolves, rather than the key or name.
func templateData(configuration *Configuration, state State) map[string]any {
	var copyContainer func(fields []Field, groups []Group, source State) map[string]any
	copyContainer = func(fields []Field, groups []Group, source State) map[string]any {
		data := map[string]any{}
		for _, field := range fields {
			value, ok := source[field.Name]
			if !ok {
				continue
			}
			if name, isString := value.(string); isString && name != "" {
				switch field.Type {
				case FieldTypeSecret:
					value = deploymentvalues.SecretReference(name)
				case FieldTypeLicenseKey:
					value = deploymentvalues.LicenseKeyReference(name)
				}
			} else if number, isNumber := value.(float64); isNumber {
				value = templateNumber(number)
			}
			data[field.Name] = value
		}
		for _, group := range groups {
			if nested, ok := source[group.ID].(State); ok {
				data[group.ID] = copyContainer(group.Fields, group.Groups, nested)
			}
		}
		return data
	}
	return copyContainer(configuration.Fields, configuration.Groups, state)
}

func (c *Configuration) fieldsByPath() map[string]Field {
	result := map[string]Field{}
	var walk func(prefix string, fields []Field, groups []Group)
	walk = func(prefix string, fields []Field, groups []Group) {
		for _, field := range fields {
			result[joinPath(prefix, field.Name)] = field
		}
		for _, group := range groups {
			walk(joinPath(prefix, group.ID), group.Fields, group.Groups)
		}
	}
	walk("", c.Fields, c.Groups)
	return result
}

// initialValue is what a field holds before it is answered. Every visible field is present in the
// state, so that a template can read an optional field without failing on a missing key.
func (f Field) initialValue() any {
	if f.DefaultValue != nil {
		return f.DefaultValue
	}
	switch f.Type {
	case FieldTypeBoolean:
		return false
	case FieldTypeNumber:
		return nil
	default:
		return ""
	}
}

func (c Condition) matches(resolved map[string]any) bool {
	value, ok := resolved[c.Field]
	return ok && slices.Contains(c.In, value)
}

func lookup(state State, path string) (any, bool) {
	segments := strings.Split(path, ".")
	current := state
	for _, segment := range segments[:len(segments)-1] {
		nested, ok := current[segment].(map[string]any)
		if !ok {
			return nil, false
		}
		current = nested
	}
	value, ok := current[segments[len(segments)-1]]
	return value, ok
}

// normalize converts the numbers a decoder may produce into the float64 a JSON round trip yields,
// so that a carried value compares equal to a showIf value.
func normalize(value any) any {
	switch v := value.(type) {
	case int:
		return float64(v)
	case int64:
		return float64(v)
	case float32:
		return float64(v)
	default:
		return value
	}
}

// validateValue returns the message the form shows next to the field, or "" for a valid value.
// choices is nil while validating a default value, which cannot reference a secret or license key.
func validateValue(field Field, value any, choices *Choices) string {
	c := field.Constraints
	switch field.Type {
	case FieldTypeBoolean:
		if _, ok := value.(bool); !ok {
			return "Must be true or false"
		}
	case FieldTypeNumber:
		if value == nil {
			if c.Required {
				return "This field is required"
			}
			return ""
		}
		number, ok := value.(float64)
		if !ok {
			return "Must be a number"
		}
		if c.Min != nil && number < *c.Min {
			return fmt.Sprintf("Must be at least %v", *c.Min)
		}
		if c.Max != nil && number > *c.Max {
			return fmt.Sprintf("Must be at most %v", *c.Max)
		}
	default:
		text, ok := value.(string)
		if !ok {
			return "Must be text"
		}
		if text == "" {
			if c.Required {
				return "This field is required"
			}
			return ""
		}
		switch field.Type {
		case FieldTypeText:
			return validateText(c, text)
		case FieldTypeOptions:
			if !field.hasOption(text) {
				return fmt.Sprintf("%q is not one of the offered options", text)
			}
		case FieldTypeSecret:
			if choices != nil && !slices.Contains(choices.SecretKeys, text) {
				return fmt.Sprintf("The secret %s does not exist", text)
			}
		case FieldTypeLicenseKey:
			if choices != nil && !slices.Contains(choices.LicenseKeyNames, text) {
				return fmt.Sprintf("The license key %s does not exist", text)
			}
			// The reference to such a name breaks once the form template quotes it.
			if strings.ContainsAny(text, "\"\\`") {
				return fmt.Sprintf("The license key %s cannot be used in a form, "+
					"because its name contains a double quote, a backslash or a backtick", text)
			}
		}
	}
	return ""
}

func validateText(c Constraints, text string) string {
	// The rendered configuration is a template itself, which the deploy render would interpret.
	if strings.Contains(text, "{{") || strings.Contains(text, "}}") {
		return "Must not contain {{ or }}"
	}
	length := utf8.RuneCountInString(text)
	if c.MinLength != nil && length < *c.MinLength {
		return fmt.Sprintf("Must be at least %d characters long", *c.MinLength)
	}
	if c.MaxLength != nil && length > *c.MaxLength {
		return fmt.Sprintf("Must be at most %d characters long", *c.MaxLength)
	}
	if c.Pattern != "" {
		if pattern, err := regexp.Compile(c.Pattern); err == nil && !pattern.MatchString(text) {
			return fmt.Sprintf("Must match the pattern %s", c.Pattern)
		}
	}
	return ""
}
