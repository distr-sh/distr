package deploymentform

import (
	"bytes"
	"errors"
	"fmt"
	"strconv"
	"text/template"
	"text/template/parse"

	"github.com/distr-sh/distr/internal/deploymentvalues"
	"github.com/distr-sh/distr/internal/types"
)

type renderData struct {
	Form        map[string]any
	Secrets     map[string]string
	LicenseKeys map[string]string
}

// Render is the form render: it renders the template of an application version with the form state
// as .Form, into values for a Helm application or an env file for a Docker one. References to
// secrets and license keys, whether written by the vendor or produced by a secret or license key
// field, stay references for the deploy render to resolve, so the result never contains their values.
func Render(
	deploymentType types.DeploymentType,
	templateFileData []byte,
	configuration *Configuration,
	state State,
	choices Choices,
) (valuesYaml []byte, envFileData []byte, err error) {
	rendered, err := render(templateFileData, configuration, state, choices)
	if err != nil {
		return nil, nil, fmt.Errorf("the template of this version cannot be rendered with these answers: %w", err)
	}
	if deploymentType == types.DeploymentTypeDocker {
		return nil, rendered, nil
	}
	return rendered, nil, nil
}

func render(templateFileData []byte, configuration *Configuration, state State, choices Choices) ([]byte, error) {
	tpl, err := parseTemplate(templateFileData)
	if err != nil {
		return nil, err
	}
	data := renderData{
		Form:        templateData(configuration, state),
		Secrets:     make(map[string]string, len(choices.SecretKeys)),
		LicenseKeys: make(map[string]string, len(choices.LicenseKeyNames)),
	}
	for _, key := range choices.SecretKeys {
		data.Secrets[key] = deploymentvalues.SecretReference(key)
	}
	for _, name := range choices.LicenseKeyNames {
		data.LicenseKeys[name] = deploymentvalues.LicenseKeyReference(name)
	}
	var buf bytes.Buffer
	if err := tpl.Execute(&buf, data); err != nil {
		return nil, err
	}
	return buf.Bytes(), nil
}

// validateTemplate checks that the template of a version with a form configuration parses as the
// form render parses it and reads the answers.
func validateTemplate(templateFileData []byte) error {
	tpl, err := parseTemplate(templateFileData)
	if err != nil {
		return err
	}
	for _, t := range tpl.Templates() {
		if t.Tree != nil && readsForm(t.Root) {
			return nil
		}
	}
	return errors.New("it never reads .Form, which holds the answers of the deployment form")
}

func parseTemplate(templateFileData []byte) (*template.Template, error) {
	return template.New("template").
		Option("missingkey=error").
		Funcs(deploymentvalues.TemplateFuncs).
		Funcs(template.FuncMap{"quote": strconv.Quote}).
		Parse(string(templateFileData))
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
