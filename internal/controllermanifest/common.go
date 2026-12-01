package controllermanifest

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"io"
	"net/url"
	"path"
	"strings"
	"text/template"

	"github.com/distr-sh/distr/internal/customdomains"
	"github.com/distr-sh/distr/internal/env"
	"github.com/distr-sh/distr/internal/resources"
	"github.com/distr-sh/distr/internal/types"
	"github.com/google/uuid"
)

func Get(
	ctx context.Context,
	deploymentTarget types.DeploymentTargetFull,
	org types.OrganizationWithBranding,
	secret *string,
) (io.Reader, error) {
	if tmpl, err := getTemplate(deploymentTarget); err != nil {
		return nil, err
	} else if data, err := getTemplateData(ctx, deploymentTarget, org, secret); err != nil {
		return nil, err
	} else {
		var buf bytes.Buffer
		return &buf, tmpl.Execute(&buf, data)
	}
}

func getTemplateData(
	ctx context.Context,
	deploymentTarget types.DeploymentTargetFull,
	org types.OrganizationWithBranding,
	secret *string,
) (map[string]any, error) {
	var (
		loginEndpoint                string
		manifestEndpoint             string
		resourcesEndpoint            string
		statusEndpoint               string
		metricsEndpoint              string
		deploymentMetricsEndpoint    string
		logsEndpoint                 string
		deploymentTargetLogsEndpoint string
	)

	if u, err := url.Parse(customdomains.ControllerDomainOrDefault(ctx, org.ID, org.Branding)); err != nil {
		return nil, err
	} else {
		u = u.JoinPath("api/v1/controller")
		loginEndpoint = u.JoinPath("login").String()
		manifestEndpoint = u.JoinPath("manifest").String()
		resourcesEndpoint = u.JoinPath("resources").String()
		statusEndpoint = u.JoinPath("status").String()
		metricsEndpoint = u.JoinPath("metrics").String()
		deploymentMetricsEndpoint = u.JoinPath("deployments").String()
		logsEndpoint = u.JoinPath("logs").String()
		deploymentTargetLogsEndpoint = u.JoinPath("deployment-target-logs").String()
	}

	result := map[string]any{
		"controllerName":               controllerName(deploymentTarget),
		"controllerDockerConfig":       base64.StdEncoding.EncodeToString(env.ControllerDockerConfig()),
		"controllerImageRepository":    imageRepository(ctx, deploymentTarget, org),
		"controllerInterval":           env.ControllerInterval(),
		"controllerVersion":            deploymentTarget.ControllerVersion.Name,
		"controllerVersionId":          deploymentTarget.ControllerVersion.ID,
		"autohealAll":                  deploymentTarget.AutohealEnabled,
		"loginEndpoint":                loginEndpoint,
		"manifestEndpoint":             manifestEndpoint,
		"metricsEndpoint":              metricsEndpoint,
		"deploymentMetricsEndpoint":    deploymentMetricsEndpoint,
		"registryEnabled":              env.RegistryEnabled(),
		"registryHost":                 customdomains.RegistryDomainOrDefault(ctx, org.ID, org.Branding),
		"registryPlainHttp":            registryPlainHTTP(env.Host()),
		"resourcesEndpoint":            resourcesEndpoint,
		"statusEndpoint":               statusEndpoint,
		"targetId":                     deploymentTarget.ID,
		"targetSecret":                 secret,
		"logsEndpoint":                 logsEndpoint,
		"deploymentTargetLogsEndpoint": deploymentTargetLogsEndpoint,
		"metricsEnabled":               deploymentTarget.MetricsEnabled,
		"dockerSocketPath":             deploymentTarget.DockerSocketPath(),
	}
	if deploymentTarget.Namespace != nil {
		result["targetNamespace"] = *deploymentTarget.Namespace
	}
	if deploymentTarget.Scope != nil {
		result["targetScope"] = *deploymentTarget.Scope
	}
	if deploymentTarget.Resources != nil {
		result["targetResources"] = deploymentTarget.Resources
	}
	if len(deploymentTarget.PodAnnotations) > 0 {
		if err := setJSON(result, "podAnnotations", deploymentTarget.PodAnnotations); err != nil {
			return nil, err
		}
	}
	if len(deploymentTarget.NodeSelector) > 0 {
		if err := setJSON(result, "nodeSelector", deploymentTarget.NodeSelector); err != nil {
			return nil, err
		}
	}
	if len(deploymentTarget.Tolerations) > 0 {
		if err := setJSON(result, "tolerations", deploymentTarget.Tolerations); err != nil {
			return nil, err
		}
	}
	return result, nil
}

// registryPlainHTTP reports whether controllers have to reach the registry without TLS. REGISTRY_HOST and the
// registry custom domains carry no scheme and are served behind the same TLS termination as DISTR_HOST, so the
// registry is reached with the scheme of DISTR_HOST.
func registryPlainHTTP(distrHost string) bool {
	return env.SchemeOf(distrHost) == env.SchemeHTTP
}

// setJSON passes value to the template as JSON, which is valid YAML and quotes every key and value safely.
func setJSON(result map[string]any, key string, value any) error {
	if data, err := json.Marshal(value); err != nil {
		return fmt.Errorf("failed to marshal %v: %w", key, err)
	} else {
		result[key] = string(data)
		return nil
	}
}

func imageRepository(
	ctx context.Context,
	deploymentTarget types.DeploymentTargetFull,
	org types.OrganizationWithBranding,
) string {
	if co := deploymentTarget.CustomerOrganization; co != nil && co.ControllerImageRepository != nil {
		return *co.ControllerImageRepository
	}
	return OrganizationImageRepository(ctx, org)
}

// OrganizationImageRepository is the repository controllers of org pull from unless their customer
// organization overrides it.
func OrganizationImageRepository(ctx context.Context, org types.OrganizationWithBranding) string {
	if org.ControllerImageRepository != nil {
		return *org.ControllerImageRepository
	}
	return DefaultImageRepository(ctx, org.ID, org.Branding)
}

func DefaultImageRepository(
	ctx context.Context,
	orgID uuid.UUID,
	branding *types.OrganizationBranding,
) string {
	repository := env.ControllerImageRepository()
	if host, _, _ := strings.Cut(repository, "/"); env.RegistryEnabled() && host == env.RegistryHost() {
		if domain := customdomains.RegistryDomain(ctx, orgID, branding); domain != nil {
			return imageRepositoryOnDomain(repository, *domain)
		}
	}
	return repository
}

func imageRepositoryOnDomain(repository, domain string) string {
	if _, repositoryPath, ok := strings.Cut(repository, "/"); ok {
		return domain + "/" + repositoryPath
	}
	return domain
}

// controllerName is the name the controller's own resources and compose service are derived from. A controller
// applies its manifest by name without pruning, so a target set up as an agent must keep its names or end up
// running two controllers.
func controllerName(deploymentTarget types.DeploymentTargetFull) string {
	if deploymentTarget.LegacyControllerName {
		return "agent"
	}
	return "controller"
}

func getTemplate(deploymentTarget types.DeploymentTargetFull) (*template.Template, error) {
	if deploymentTarget.Type == types.DeploymentTypeDocker {
		return resources.GetTemplate(path.Join(
			"controller/docker", deploymentTarget.ControllerVersion.ComposeFileRevision, "docker-compose.yaml.tmpl",
		))
	} else {
		return resources.GetTemplate(path.Join(
			"controller/kubernetes", deploymentTarget.ControllerVersion.ManifestFileRevision, "manifest.yaml.tmpl",
		))
	}
}
