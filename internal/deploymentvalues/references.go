package deploymentvalues

import (
	"regexp"
	"strconv"
	"strings"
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
