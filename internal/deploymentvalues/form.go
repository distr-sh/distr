package deploymentvalues

import (
	"errors"
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"text/template"
	"text/template/parse"
)

var identifierPattern = regexp.MustCompile(`^[A-Za-z_][A-Za-z0-9_]*$`)

// SecretReference is how the form render writes a secret into the configuration, for the deploy
// render to resolve. Secret keys are always identifiers.
func SecretReference(key string) string {
	return "{{ .Secrets." + key + " }}"
}

// LicenseKeyReference is how the form render writes a license key into the configuration, for the
// deploy render to resolve. A name that is not an identifier is quoted with backticks rather than
// double quotes, so that the reference survives a template that quotes it with printf "%q".
func LicenseKeyReference(name string) string {
	if identifierPattern.MatchString(name) {
		return "{{ .LicenseKeys." + name + " }}"
	} else if !strings.Contains(name, "`") {
		return "{{ mustIndex .LicenseKeys `" + name + "` }}"
	} else {
		return "{{ mustIndex .LicenseKeys " + strconv.Quote(name) + " }}"
	}
}

type formTemplateData struct {
	Form        map[string]any
	Secrets     map[string]string
	LicenseKeys map[string]string
}

// RenderForm is the form render: it renders the template of an application version with the form
// state as .Form. References to secrets and license keys, whether written by the vendor or produced
// by a secret or license key field, stay references for the deploy render to resolve, so the result
// never contains their values.
func RenderForm(
	name string,
	templateData []byte,
	form map[string]any,
	secretKeys []string,
	licenseKeyNames []string,
) ([]byte, error) {
	tpl, err := parseFormTemplate(name, templateData)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrInvalidTemplate, err)
	}
	data := formTemplateData{
		Form:        form,
		Secrets:     make(map[string]string, len(secretKeys)),
		LicenseKeys: make(map[string]string, len(licenseKeyNames)),
	}
	for _, key := range secretKeys {
		data.Secrets[key] = SecretReference(key)
	}
	for _, name := range licenseKeyNames {
		data.LicenseKeys[name] = LicenseKeyReference(name)
	}
	result, err := executeTemplate(tpl, data)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrInvalidTemplate, err)
	}
	return result, nil
}

// ValidateFormTemplate checks that the template of a version with a form spec parses as the form
// render parses it and reads the answers.
func ValidateFormTemplate(templateData []byte) error {
	tpl, err := parseFormTemplate("template", templateData)
	if err != nil {
		return err
	}
	for _, t := range tpl.Templates() {
		if t.Tree != nil && readsForm(t.Root) {
			return nil
		}
	}
	return errors.New("it never reads .Form, which holds the answers of the configuration form")
}

func parseFormTemplate(name string, templateData []byte) (*template.Template, error) {
	return template.New(name).
		Option("missingkey=error").
		Funcs(templateFuncs).
		Funcs(template.FuncMap{"quote": strconv.Quote}).
		Parse(string(templateData))
}

func readsForm(node parse.Node) bool {
	switch n := node.(type) {
	case *parse.FieldNode:
		return n.Ident[0] == "Form"
	case *parse.VariableNode:
		return len(n.Ident) > 1 && n.Ident[0] == "$" && n.Ident[1] == "Form"
	case *parse.ChainNode:
		return readsForm(n.Node)
	case *parse.ListNode:
		if n != nil {
			for _, child := range n.Nodes {
				if readsForm(child) {
					return true
				}
			}
		}
	case *parse.ActionNode:
		return readsForm(n.Pipe)
	case *parse.IfNode:
		return readsFormInBranch(&n.BranchNode)
	case *parse.RangeNode:
		return readsFormInBranch(&n.BranchNode)
	case *parse.WithNode:
		return readsFormInBranch(&n.BranchNode)
	case *parse.TemplateNode:
		return readsForm(n.Pipe)
	case *parse.PipeNode:
		if n != nil {
			for _, cmd := range n.Cmds {
				if readsForm(cmd) {
					return true
				}
			}
		}
	case *parse.CommandNode:
		for _, arg := range n.Args {
			if readsForm(arg) {
				return true
			}
		}
	}
	return false
}

func readsFormInBranch(n *parse.BranchNode) bool {
	return readsForm(n.Pipe) || readsForm(n.List) || readsForm(n.ElseList)
}
