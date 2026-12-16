// @ts-check
import {unified} from '@astrojs/markdown-remark';
import mdx from '@astrojs/mdx';
import preact from '@astrojs/preact';
import sitemap from '@astrojs/sitemap';
import starlight from '@astrojs/starlight';
import tailwindcss from '@tailwindcss/vite';
import icon from 'astro-icon';
import {defineConfig, fontProviders} from 'astro/config';
import rehypeExternalLinks from 'rehype-external-links';
import starlightLinksValidator from 'starlight-links-validator';
import starlightLlmsTxt from 'starlight-llms-txt';
import starlightSidebarTopics from 'starlight-sidebar-topics';
import {llmsTxtComparePages} from './src/llms-txt/compare-pages';
import {llmsTxtOptions} from './src/llms-txt/options';
import redirects from './src/redirects.json' with {type: 'json'};

const site = 'https://distr.sh';

// https://astro.build/config
export default defineConfig({
  site,
  prefetch: {
    prefetchAll: true,
  },
  fonts: [
    {
      name: 'Inter',
      cssVariable: '--font-inter',
      provider: fontProviders.npm(),
      weights: [300, 400, 600, 700],
      subsets: ['latin'],
    },
    {
      name: 'Poppins',
      cssVariable: '--font-poppins',
      provider: fontProviders.npm(),
      weights: [600],
      subsets: ['latin'],
    },
  ],

  integrations: [
    icon({
      include: {
        lucide: ['*'],
        'simple-icons': [
          'openai',
          'claude',
          'perplexity',
          'x',
          'googlegemini',
          'github',
          'linkedin',
        ],
      },
    }),
    preact(),
    sitemap({
      filter: page => {
        // Exclude specific pages by slug
        const excludedSlugs = [
          '/onboarding/',
          '/get-started/',
          '/docs/',
          '/demo/success/',
          '/terms-of-service/',
          '/data-processing-agreement/',
        ];
        const url = new URL(page);
        const pathname = url.pathname;

        return !excludedSlugs.some(slug => slug === pathname);
      },
    }),
    starlight({
      title: 'Distr',
      customCss: ['./src/styles/global.css'],
      editLink: {
        baseUrl: 'https://github.com/distr-sh/distr/tree/main/website',
      },
      lastUpdated: true,
      description: 'Open Source Software Distribution Platform',
      logo: {
        src: './src/assets/distr.svg',
      },
      social: [
        {
          icon: 'github',
          label: 'GitHub',
          href: 'https://github.com/distr-sh/distr',
        },
        {
          icon: 'comment-alt',
          label: 'GitHub Discussions',
          href: 'https://github.com/distr-sh/distr/discussions',
        },
      ],
      components: {
        // Components can be overwritten here
        Head: './src/components/overwrites/Head.astro',
        Header: './src/components/overwrites/Header.astro',
        PageTitle: './src/components/overwrites/PageTitle.astro',
        MarkdownContent: './src/components/overwrites/MarkdownContent.astro',
        ContentPanel: './src/components/overwrites/ContentPanel.astro',
        Footer: './src/components/overwrites/Footer.astro',
        Sidebar: './src/components/overwrites/Sidebar.astro',
        SocialIcons: './src/components/overwrites/SocialIcons.astro',
        ThemeProvider: './src/components/site/ThemeScript.astro',
        ThemeSelect: './src/components/site/ThemeToggle.astro',
      },
      disable404Route: true,
      tableOfContents: {
        minHeadingLevel: 2,
        maxHeadingLevel: 6,
      },
      prerender: true,
      plugins: [
        starlightSidebarTopics(
          [
            {
              label: 'Getting Started',
              link: '/docs/',
              icon: 'open-book',
              items: [
                {
                  label: 'Introduction',
                  items: [
                    {label: 'What is Distr?', link: '/docs/'},
                    {label: 'Core Concepts', link: '/docs/core-concepts/'},
                    {
                      label: 'Vendor Portal',
                      link: '/docs/vendor-portal/',
                    },
                    {label: 'Quickstart', link: '/docs/quickstart/'},
                    {label: 'FAQs', link: '/docs/faqs/'},
                  ],
                },
                {
                  label: 'Distribution Scenarios',
                  items: [
                    {
                      autogenerate: {
                        directory:
                          'docs/getting-started/distribution-scenarios',
                      },
                    },
                  ],
                },
                {
                  label: 'Account',
                  items: [
                    {autogenerate: {directory: 'docs/getting-started/account'}},
                  ],
                },
              ],
            },
            {
              label: 'Deployment Controllers',
              link: '/docs/controllers/',
              icon: 'random',
              items: [
                {
                  label: 'Overview & Setup',
                  items: [
                    {autogenerate: {directory: 'docs/controllers/overview'}},
                  ],
                },
                {
                  label: 'Configuration',
                  items: [
                    {
                      autogenerate: {
                        directory: 'docs/controllers/configuration',
                      },
                    },
                  ],
                },
                {
                  label: 'Notifications',
                  items: [
                    {
                      autogenerate: {
                        directory: 'docs/controllers/notifications',
                      },
                    },
                  ],
                },
                {
                  label: 'Security',
                  items: [
                    {autogenerate: {directory: 'docs/controllers/security'}},
                  ],
                },
              ],
            },
            {
              label: 'Artifact Registry',
              link: '/docs/registry/',
              icon: 'download',
              items: [
                {
                  label: 'Overview',
                  items: [
                    {autogenerate: {directory: 'docs/registry/overview'}},
                  ],
                },
              ],
            },
            {
              label: 'Distribution Platform',
              link: '/docs/platform/',
              icon: 'list-format',
              items: [
                {
                  label: 'License Management',
                  items: [
                    {autogenerate: {directory: 'docs/platform/licenses'}},
                  ],
                },
                {
                  label: 'Support',
                  items: [{autogenerate: {directory: 'docs/platform/support'}}],
                },
                {
                  label: 'Customer Portal',
                  items: [
                    {
                      autogenerate: {
                        directory: 'docs/platform/customer-portal',
                      },
                    },
                  ],
                },
                {
                  label: 'Customer Management',
                  items: [
                    {autogenerate: {directory: 'docs/platform/customers'}},
                  ],
                },
                {
                  label: 'Settings',
                  items: [
                    {autogenerate: {directory: 'docs/platform/settings'}},
                  ],
                },
              ],
            },
            {
              label: 'Integrations & API',
              link: '/docs/integrations/',
              icon: 'rocket',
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
                    {
                      label: 'Cluster Setup with k3s',
                      link: '/docs/integrations/k3s/',
                    },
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
                    {
                      label: 'Distr Skill',
                      link: '/docs/integrations/skills/',
                    },
                    {label: 'Distr SDK', link: '/docs/integrations/sdk/'},
                    {
                      label: 'Personal Access Tokens',
                      link: '/docs/integrations/personal-access-token/',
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
              icon: 'laptop',
              items: [
                {
                  label: 'Overview',
                  items: [{autogenerate: {directory: 'docs/self-hosting'}}],
                },
              ],
            },
          ],
          {
            exclude: [
              '**/privacy-policy',
              '**/terms-of-service',
              '**/data-processing-agreement',
              '**/404',
              '**/changelog',
            ],
          },
        ),
        starlightLinksValidator({
          exclude: [
            '/',
            '/compare/**',
            '/case-studies{,/**}',
            '/contact/',
            '/pricing/',
            '/blog/**',
            '/glossary/**',
            '/cyber-resilience-act{,/**}',
            '/get-started/',
            '/onboarding/',
            'mailto:**',
            // The validator treats a localhost URL as a link into this site.
            'http://localhost:**',
          ],
        }),
        starlightLlmsTxt(llmsTxtOptions(site)),
      ],
    }),
    mdx(),
    llmsTxtComparePages(),
  ],
  markdown: {
    processor: unified({
      rehypePlugins: [
        [
          rehypeExternalLinks,
          {target: '_blank', rel: ['noopener', 'noreferrer']},
        ],
      ],
    }),
  },
  vite: {
    plugins: [tailwindcss()],
    // The frontpage's render worker is an ES module (new Worker(url, {type: 'module'}))
    worker: {format: 'es'},
  },
  redirects,
});
