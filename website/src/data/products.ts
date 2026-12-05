export type Plan = 'pro' | 'business';

export type Product = {
  title: string;
  description: string;
  isNew?: boolean;
  // The lowest plan that includes the product, as granted by types.ProFeatures and types.BusinessFeatures
  plan?: Plan;
  value: string;
  href: string;
  // One line, under the product on the frontpage stage
  caption: string;
  // The frontpage stage picture, see buildKeyframes() in src/frontpage-flow/engine/storyboard.js
  keyframe: string;
};

export const products: Product[] = [
  {
    title: 'Deployment Controllers',
    description:
      'Standardize your Docker or Helm deployments embedded with controllers in Kubernetes, Docker Compose, VM or Bare Metal environments',
    value: 'rocket',
    href: '/docs/controllers/',
    caption: 'Docker and Helm deployments on VMs or Kubernetes.',
    keyframe: 'product-controllers',
  },
  {
    title: 'Automatic Updates',
    description:
      'Keep deployments on the latest eligible version of their application without manual updates',
    plan: 'business',
    value: 'refresh-cw',
    href: '/docs/controllers/deployment/#automatic-updates',
    caption: 'Deployments stay on the latest eligible version.',
    keyframe: 'product-updates',
  },
  {
    title: 'Customer Portal',
    description:
      'Where customers can download Artifacts and manage their Applications',
    value: 'circle-user',
    href: '/docs/platform/customer-portal/',
    caption: 'Where customers download artifacts and manage applications.',
    keyframe: 'product-portal',
  },
  {
    title: 'Artifact Registry',
    description:
      'Distribute Docker Images, Helm Charts, or every OCI compatible artifact like large LLM Models with our high performance OCI registry',
    value: 'package',
    href: '/docs/registry/',
    caption: 'OCI registry for images, charts and LLM models.',
    keyframe: 'product-registry',
  },
  {
    title: 'License Management',
    description:
      'Time based access control and entitlements for Applications and Artifacts - managed in a central place',
    plan: 'pro',
    value: 'key',
    href: '/docs/platform/license-management/',
    caption: 'Time-based entitlements for applications and artifacts.',
    keyframe: 'product-licenses',
  },
  {
    title: 'Alerts',
    description:
      'Receive notification in realtime when deployments report an error or go stale',
    plan: 'pro',
    value: 'bell',
    href: '/docs/controllers/alerts/',
    caption: 'Know when a deployment errors or goes stale.',
    keyframe: 'product-alerts',
  },
  {
    title: 'Update Notifications',
    description:
      'Email selected users when a new version of an application or an artifact is available',
    plan: 'pro',
    value: 'megaphone',
    href: '/docs/controllers/update-notifications/',
    caption: 'Emails selected users about new versions.',
    keyframe: 'product-notifications',
  },
  {
    title: 'Logs and Metrics',
    description:
      'Collect Logs and Metrics in realtime and directly download them as bundle for better Customer support',
    value: 'chart-line',
    href: '/docs/controllers/logs-and-metrics/',
    caption: 'Live logs and metrics, downloadable as a bundle.',
    keyframe: 'product-logs',
  },
  {
    title: 'Remote Access',
    description:
      'Debug customer installations through a Tailscale or Cloudflare tunnel that the customer approves and can revoke',
    isNew: true,
    value: 'square-terminal',
    href: '/docs/integrations/remote-access/',
    caption: 'Debug through a tunnel the customer approves.',
    keyframe: 'product-remote',
  },
  {
    title: 'Compatibility Matrix',
    description:
      'Automatically test if your application is compatible across a matrix of deployment environments',
    value: 'check-circle',
    href: '/docs/platform/kubernetes-compatibility-matrix/',
    caption: 'Test your app across a matrix of environments.',
    keyframe: 'product-matrix',
  },
  {
    title: 'Pre-flight Checks',
    description:
      'Determine if needed resources are available or execute custom pre and post installation scripts',
    value: 'clipboard-check',
    href: '/docs/controllers/preflight-checks/',
    caption: 'Check resources, run pre and post install scripts.',
    keyframe: 'product-preflight',
  },
  {
    title: 'Vulnerability Scanning',
    description:
      'Scan source dependencies and container images for known vulnerabilities and share reports with customers',
    plan: 'business',
    value: 'shield-check',
    href: '/docs/platform/vulnerability-scanning/',
    caption: 'Scan dependencies and images, share reports with customers.',
    keyframe: 'product-scanning',
  },
  {
    title: 'Secrets',
    description:
      'Securely store and reference sensitive configuration values in deployments using centralized secret management',
    value: 'lock',
    href: '/docs/controllers/secrets/',
    caption: 'Store sensitive values once, reference them in deployments.',
    keyframe: 'product-secrets',
  },
  {
    title: 'BYOC & Terraform',
    description:
      'Provision customer cloud infrastructure from your OpenTofu or Terraform configuration with our infrastructure controllers',
    isNew: true,
    value: 'workflow',
    href: '/docs/use-cases/byoc-bring-your-own-cloud/',
    caption:
      'Provision customer cloud infrastructure from OpenTofu or Terraform.',
    keyframe: 'product-byoc',
  },
  {
    title: 'Air-gapped',
    description:
      'Distribute your application with air-gapped bundles into the most isolated environments',
    value: 'server-off',
    href: '/docs/integrations/zarf/',
    caption: 'Ship air-gapped bundles into isolated environments.',
    keyframe: 'product-airgap',
  },
];
