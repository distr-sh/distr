export type SidebarItem =
  | {label: string; link: string; attrs?: Record<string, string>}
  // Lists every page below a directory of src/content/docs, ordered by sidebar.order and then by
  // slug, with each subdirectory as a group of its own
  | {autogenerate: {directory: string}}
  | {label: string; items: SidebarItem[]};

export interface Topic {
  label: string;
  link: string;
  icon: string;
  items: SidebarItem[];
}

// Pages that belong to no topic and show no sidebar. Every other page has to be the link of a topic
// or appear in its items, or the build fails.
export const pagesWithoutTopic = [
  'privacy-policy',
  'terms-of-service',
  'data-processing-agreement',
  'changelog',
];

export const topics: Topic[] = [
  {
    label: 'Getting Started',
    link: '/docs/',
    icon: 'lucide:book-open',
    items: [
      {
        label: 'Introduction',
        items: [
          {label: 'What is Distr?', link: '/docs/'},
          {label: 'Core Concepts', link: '/docs/core-concepts/'},
          {label: 'Vendor Portal', link: '/docs/vendor-portal/'},
          {label: 'Quickstart', link: '/docs/quickstart/'},
          {label: 'FAQs', link: '/docs/faqs/'},
        ],
      },
      {
        label: 'Distribution Scenarios',
        items: [
          {
            autogenerate: {
              directory: 'docs/getting-started/distribution-scenarios',
            },
          },
        ],
      },
      {
        label: 'Account',
        items: [{autogenerate: {directory: 'docs/getting-started/account'}}],
      },
    ],
  },
  {
    label: 'Deployment Controllers',
    link: '/docs/controllers/',
    icon: 'lucide:shuffle',
    items: [
      {
        label: 'Overview & Setup',
        items: [{autogenerate: {directory: 'docs/controllers/overview'}}],
      },
      {
        label: 'Configuration',
        items: [{autogenerate: {directory: 'docs/controllers/configuration'}}],
      },
      {
        label: 'Notifications',
        items: [{autogenerate: {directory: 'docs/controllers/notifications'}}],
      },
      {
        label: 'Security',
        items: [{autogenerate: {directory: 'docs/controllers/security'}}],
      },
    ],
  },
  {
    label: 'Artifact Registry',
    link: '/docs/registry/',
    icon: 'lucide:download',
    items: [
      {
        label: 'Overview',
        items: [{autogenerate: {directory: 'docs/registry/overview'}}],
      },
    ],
  },
  {
    label: 'Distribution Platform',
    link: '/docs/platform/',
    icon: 'lucide:list',
    items: [
      {
        label: 'License Management',
        items: [{autogenerate: {directory: 'docs/platform/licenses'}}],
      },
      {
        label: 'Support',
        items: [{autogenerate: {directory: 'docs/platform/support'}}],
      },
      {
        label: 'Customer Portal',
        items: [{autogenerate: {directory: 'docs/platform/customer-portal'}}],
      },
      {
        label: 'Customer Management',
        items: [{autogenerate: {directory: 'docs/platform/customers'}}],
      },
      {
        label: 'Settings',
        items: [{autogenerate: {directory: 'docs/platform/settings'}}],
      },
    ],
  },
  {
    label: 'Integrations & API',
    link: '/docs/integrations/',
    icon: 'lucide:rocket',
    items: [
      {
        label: 'GitHub Actions',
        items: [
          {
            label: 'Automatic Deployments from GitHub',
            link: '/docs/integrations/github-actions/',
          },
          {
            label: 'GitHub Action Reference',
            link: '/docs/integrations/gh-action/',
          },
        ],
      },
      {
        label: 'Air-Gapped Packaging',
        items: [
          {
            label: 'Air-Gapped Deployments with Zarf',
            link: '/docs/integrations/zarf/',
          },
        ],
      },
      {
        label: 'Kubernetes Cluster Setup',
        items: [
          {label: 'Cluster Setup with k3s', link: '/docs/integrations/k3s/'},
        ],
      },
      {
        label: 'Amazon Elastic Container Service (ECS)',
        items: [
          {
            label: 'Deploying to Amazon ECS',
            link: '/docs/integrations/aws-ecs/',
          },
        ],
      },
      {
        label: 'Remote Access',
        items: [
          {
            label: 'Remote Access Overview',
            link: '/docs/integrations/remote-access/',
          },
          {
            label: 'Docker Compose with Tailscale',
            link: '/docs/integrations/remote-access/tailscale/',
          },
          {
            label: 'Kubernetes with Cloudflare Tunnel',
            link: '/docs/integrations/remote-access/cloudflare-tunnel/',
          },
        ],
      },
      {
        label: 'API, Skills & SDK',
        items: [
          {label: 'Distr API', link: '/docs/integrations/api/'},
          {label: 'Distr Skill', link: '/docs/integrations/skills/'},
          {label: 'Distr SDK', link: '/docs/integrations/sdk/'},
          {
            label: 'Personal Access Tokens',
            link: '/docs/integrations/personal-access-token/',
          },
          {
            label: 'Service Accounts',
            link: '/docs/integrations/service-accounts/',
          },
          {
            label: 'API Reference',
            link: 'https://app.distr.sh/docs',
            attrs: {target: '_blank'},
          },
        ],
      },
    ],
  },
  {
    label: 'Self-Hosting',
    link: '/docs/self-hosting/',
    icon: 'lucide:laptop',
    items: [
      {
        label: 'Overview',
        items: [{autogenerate: {directory: 'docs/self-hosting'}}],
      },
    ],
  },
];
