package deploymentvalues

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
	"text/template"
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
		return "{{ index .LicenseKeys `" + name + "` }}"
	} else {
		return "{{ index .LicenseKeys " + strconv.Quote(name) + " }}"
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
	tpl, err := template.New(name).
		Option("missingkey=error").
		Funcs(template.FuncMap{"quote": strconv.Quote}).
		Parse(string(templateData))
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
	if err := checkIndexedReferences(tpl, data.Secrets, data.LicenseKeys); err != nil {
		return nil, fmt.Errorf("%w: %w", ErrInvalidTemplate, err)
	}
	result, err := executeTemplate(tpl, data)
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrInvalidTemplate, err)
	}
	return result, nil
}

// ValidateFormTemplate checks that the template of a version with a form spec parses as the form
// render parses it.
func ValidateFormTemplate(templateData []byte) error {
	_, err := template.New("template").
		Funcs(template.FuncMap{"quote": strconv.Quote}).
		Parse(string(templateData))
	return err
}
