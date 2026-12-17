package deploymentvalues

import (
	"bytes"
	"fmt"
	"text/template"
	"text/template/parse"

	"github.com/distr-sh/distr/internal/env"
	"github.com/distr-sh/distr/internal/licensekey"
	"github.com/distr-sh/distr/internal/types"
)

type templateData struct {
	Secrets     map[string]string
	LicenseKeys map[string]string
}

type templateDataConfig struct {
	valueInterceptor func(string) string
}

type templateDataOption = func(*templateDataConfig)

func chain[T any](fns ...func(T) T) func(T) T {
	return func(v T) T {
		for _, f := range fns {
			if f != nil {
				v = f(v)
			}
		}
		return v
	}
}

func ident[T any](v T) T { return v }

func withValueInterceptor(f func(string) string) templateDataOption {
	return func(config *templateDataConfig) {
		config.valueInterceptor = chain(config.valueInterceptor, f)
	}
}

func getTemplateData(
	secrets []types.SecretWithUpdatedBy,
	licenseKeys []types.LicenseKey,
	options ...templateDataOption,
) (templateData, error) {
	config := templateDataConfig{valueInterceptor: ident[string]}
	for _, opt := range options {
		opt(&config)
	}

	data := templateData{
		Secrets:     make(map[string]string),
		LicenseKeys: make(map[string]string),
	}
	for _, secret := range secrets {
		data.Secrets[secret.Key] = config.valueInterceptor(string(secret.Value))
	}
	for _, lk := range licenseKeys {
		token, err := licensekey.GenerateToken(licensekey.FromLicenseKey(lk), env.Host())
		if err != nil {
			return templateData{}, fmt.Errorf("could not generate license key token for %q: %w", lk.Name, err)
		}
		data.LicenseKeys[lk.Name] = token
	}

	return data, nil
}

func parseTemplateBytes(name string, data []byte) (*template.Template, error) {
	return template.New(name).Option("missingkey=error").Parse(string(data))
}

// renderTemplate executes a deployment configuration with the resolved secrets and license keys.
func renderTemplate(tpl *template.Template, data templateData) ([]byte, error) {
	if err := checkIndexedReferences(tpl, data.Secrets, data.LicenseKeys); err != nil {
		return nil, err
	}
	return executeTemplate(tpl, data)
}

// checkIndexedReferences fails for an index into .Secrets or .LicenseKeys with a literal key that
// does not exist. missingkey=error only covers the dot syntax, while the builtin index returns the
// zero value for a missing map key, which would leave a secret or license key silently empty.
func checkIndexedReferences(tpl *template.Template, secrets, licenseKeys map[string]string) error {
	for _, t := range tpl.Templates() {
		if t.Tree == nil || t.Root == nil {
			continue
		}
		if err := walkCommands(t.Root, func(cmd *parse.CommandNode) error {
			if len(cmd.Args) < 3 {
				return nil
			} else if ident, ok := cmd.Args[0].(*parse.IdentifierNode); !ok || ident.Ident != "index" {
				return nil
			} else if key, ok := cmd.Args[2].(*parse.StringNode); !ok {
				return nil
			} else {
				switch referencedMap(cmd.Args[1]) {
				case "Secrets":
					if _, exists := secrets[key.Text]; !exists {
						return fmt.Errorf("secret %q does not exist", key.Text)
					}
				case "LicenseKeys":
					if _, exists := licenseKeys[key.Text]; !exists {
						return fmt.Errorf("license key %q does not exist", key.Text)
					}
				}
				return nil
			}
		}); err != nil {
			return err
		}
	}
	return nil
}

func referencedMap(node parse.Node) string {
	switch n := node.(type) {
	case *parse.FieldNode:
		if len(n.Ident) == 1 {
			return n.Ident[0]
		}
	case *parse.VariableNode:
		if len(n.Ident) == 2 && n.Ident[0] == "$" {
			return n.Ident[1]
		}
	}
	return ""
}

func walkCommands(node parse.Node, visit func(*parse.CommandNode) error) error {
	switch n := node.(type) {
	case *parse.ListNode:
		if n == nil {
			return nil
		}
		for _, child := range n.Nodes {
			if err := walkCommands(child, visit); err != nil {
				return err
			}
		}
	case *parse.ActionNode:
		return walkCommands(n.Pipe, visit)
	case *parse.IfNode:
		return walkBranch(&n.BranchNode, visit)
	case *parse.RangeNode:
		return walkBranch(&n.BranchNode, visit)
	case *parse.WithNode:
		return walkBranch(&n.BranchNode, visit)
	case *parse.TemplateNode:
		return walkCommands(n.Pipe, visit)
	case *parse.PipeNode:
		if n == nil {
			return nil
		}
		for _, cmd := range n.Cmds {
			if err := walkCommands(cmd, visit); err != nil {
				return err
			}
		}
	case *parse.CommandNode:
		if err := visit(n); err != nil {
			return err
		}
		for _, arg := range n.Args {
			if err := walkCommands(arg, visit); err != nil {
				return err
			}
		}
	}
	return nil
}

func walkBranch(n *parse.BranchNode, visit func(*parse.CommandNode) error) error {
	if err := walkCommands(n.Pipe, visit); err != nil {
		return err
	} else if err := walkCommands(n.List, visit); err != nil {
		return err
	} else {
		return walkCommands(n.ElseList, visit)
	}
}

func executeTemplate(tpl *template.Template, data any) ([]byte, error) {
	var buf bytes.Buffer
	if err := tpl.Execute(&buf, data); err != nil {
		return nil, err
	} else {
		return buf.Bytes(), nil
	}
}
