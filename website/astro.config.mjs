// @ts-check
import {rehypeHeadingIds, unified} from '@astrojs/markdown-remark';
import mdx from '@astrojs/mdx';
import preact from '@astrojs/preact';
import sitemap from '@astrojs/sitemap';
import tailwindcss from '@tailwindcss/vite';
import expressiveCode from 'astro-expressive-code';
import icon from 'astro-icon';
import {defineConfig, fontProviders} from 'astro/config';
import rehypeExternalLinks from 'rehype-external-links';
import remarkDirective from 'remark-directive';
import {docsLinksValidator} from './src/integrations/links-validator';
import {pagefindIndex} from './src/integrations/pagefind';
import {llmsTxtComparePages} from './src/llms-txt/compare-pages';
import {rehypeHeadingLinks} from './src/markdown/rehype-heading-links';
import {
  remarkAsides,
  remarkDirectivesRestoration,
} from './src/markdown/remark-asides';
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
        // Launch Week stays out until it is announced, see isAnnounced in src/utils/launch-week.ts
        const excludedPrefixes = ['/launch-week/'];
        const url = new URL(page);
        const pathname = url.pathname;

        return (
          !excludedSlugs.some(slug => slug === pathname) &&
          !excludedPrefixes.some(prefix => pathname.startsWith(prefix))
        );
      },
    }),
    // Has to run before mdx() to render the code blocks in MDX
    expressiveCode(),
    mdx(),
    llmsTxtComparePages(),
    pagefindIndex(),
    docsLinksValidator(),
  ],
  markdown: {
    processor: unified({
      remarkPlugins: [
        remarkDirective,
        remarkAsides,
        remarkDirectivesRestoration,
      ],
      rehypePlugins: [
        [
          rehypeExternalLinks,
          {target: '_blank', rel: ['noopener', 'noreferrer']},
        ],
        // The heading links need the ids, which Astro would only add after these plugins
        rehypeHeadingIds,
        rehypeHeadingLinks,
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
