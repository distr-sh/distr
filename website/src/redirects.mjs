// @ts-check

/** @type {Record<string, string>} */
export const redirects = {
  // Legacy deep-link redirects
  '/docs/getting-started/': '/docs/',
  '/docs/getting-started/about/': '/docs/',
  '/docs/getting-started/what-is-distr/': '/docs/',
  '/docs/getting-started/how-it-works/': '/docs/core-concepts/',
  '/docs/getting-started/core-concepts/': '/docs/core-concepts/',
  '/docs/getting-started/quickstart/': '/docs/quickstart/',
  '/docs/getting-started/deployment-methods/':
    '/docs/subscription/#distr-cloud-or-self-hosted',
  '/docs/privacy-policy/': '/privacy-policy/',

  // product/ redirects
  '/docs/product/vendor-portal/': '/docs/vendor-portal/',
  '/docs/product/agents/': '/docs/controllers/',
  '/docs/product/alerts/': '/docs/controllers/alerts/',
  '/docs/product/registry/': '/docs/registry/',
  '/docs/product/support-bundles/': '/docs/platform/support-bundles/',
  '/docs/product/customer-portal/': '/docs/platform/customer-portal/',
  '/docs/product/branding/': '/docs/platform/branding/',
  '/docs/product/rbac/': '/docs/platform/rbac/',
  '/docs/product/license-management/': '/docs/platform/license-management/',
  '/docs/product/subscription-management/': '/docs/subscription-management/',
  '/docs/product/distr-hub/': '/docs/vendor-portal/',
  '/docs/product/faqs/': '/docs/faqs/',

  // use-cases
  '/docs/use-cases/self-managed/': '/docs/use-cases/fully-self-managed/',
  '/docs/use-cases/byoc/': '/docs/use-cases/byoc-bring-your-own-cloud/',
  '/docs/use-cases/air-gapped/': '/docs/use-cases/air-gapped-deployments/',

  // guides/ redirects (slugs that existed on main)
  '/docs/guides/': '/docs/quickstart/',
  '/docs/guides/secrets/': '/docs/controllers/secrets/',
  '/docs/guides/application-links/': '/docs/controllers/application-links/',
  '/docs/guides/preflight-checks/': '/docs/controllers/preflight-checks/',
  '/docs/guides/application-entitlements/':
    '/docs/platform/application-entitlements/',
  '/docs/guides/artifact-entitlements/':
    '/docs/platform/artifact-entitlements/',
  '/docs/guides/license-keys/': '/docs/platform/license-keys/',
  '/docs/guides/vulnerability-scanning/':
    '/docs/platform/vulnerability-scanning/',
  '/docs/guides/container-registry/': '/docs/registry/configuration/',
  '/docs/guides/docker-secrets/': '/docs/controllers/docker-compose-secrets/',
  '/docs/guides/container-registry-for-end-customers/':
    '/docs/platform/customer-portal/registry/',
  '/docs/guides/license-mgmt/': '/docs/platform/license-management/',
  '/docs/guides/application-licenses/':
    '/docs/platform/application-entitlements/',
  '/docs/guides/artifact-licenses/': '/docs/platform/artifact-entitlements/',
  '/docs/guides/onboarding-a-new-customer/':
    '/docs/platform/customer-management/',
  '/docs/guides/onboarding-a-docker-app/': '/docs/controllers/application/',
  '/docs/guides/onboarding-a-helm-app/': '/docs/controllers/application/',
  '/docs/guides/distr-on-macos/': '/docs/controllers/distr-on-macos/',

  // agents/ was renamed to controllers/
  '/docs/agents/': '/docs/controllers/',
  '/docs/agents/application/': '/docs/controllers/application/',
  '/docs/agents/deployment/': '/docs/controllers/deployment/',
  '/docs/agents/docker-agent/': '/docs/controllers/docker-controller/',
  '/docs/agents/kubernetes-agent/': '/docs/controllers/kubernetes-controller/',
  '/docs/agents/distr-on-macos/': '/docs/controllers/distr-on-macos/',
  '/docs/agents/distr-on-windows-wsl/':
    '/docs/controllers/distr-on-windows-wsl/',
  '/docs/agents/application-links/': '/docs/controllers/application-links/',
  '/docs/agents/docker-compose-secrets/':
    '/docs/controllers/docker-compose-secrets/',
  '/docs/agents/docker-env/': '/docs/controllers/docker-env/',
  '/docs/agents/helm-registry-auth/': '/docs/controllers/helm-registry-auth/',
  '/docs/agents/preflight-checks/': '/docs/controllers/preflight-checks/',
  '/docs/agents/secrets/': '/docs/controllers/secrets/',
  '/docs/agents/alerts/': '/docs/controllers/alerts/',
  '/docs/agents/logs-and-metrics/': '/docs/controllers/logs-and-metrics/',
  '/docs/agents/update-notifications/':
    '/docs/controllers/update-notifications/',

  // Controller security redirects
  '/docs/controllers/security/hardening/':
    '/docs/controllers/security/configuration/',

  // Integration redirects
  '/docs/integrations/mcp/': '/docs/integrations/',

  // Self-hosting redirects
  '/docs/self-hosting/getting-started/': '/docs/self-hosting/',
  '/docs/self-hosting/oidc/':
    '/docs/self-hosting/configuration/#oidc-authentication',

  // Legacy blog redirects (content superseded by /compare/ pages)
  '/blog/distr-vs-replicated/': '/compare/replicated/',

  // CRA hub: early slug renamed guide → introduction
  '/cyber-resilience-act/guide/': '/cyber-resilience-act/introduction/',

  // Renamed / superseded blog posts
  '/blog/self-managed-vs-cloud-vs-byoc/': '/blog/self-hosted-spectrum/',
  '/blog/self-hosted-vs-saas-vs-byoc/': '/blog/self-hosted-spectrum/',
  '/blog/protect-source-code-docker-container/':
    '/blog/secure-source-code-docker-container/',

  // Glossary redirects
  '/glossary/self-managed-software/': '/glossary/self-hosted-software/',

  // Case study redirects
  '/case-studies/sophris/': '/case-studies/candor/',

  // Legal page short links
  '/tos/': '/terms-of-service/',
  '/dpa/': '/data-processing-agreement/',
  '/pp/': '/privacy-policy/',
};
