import {file, glob} from 'astro/loaders';
import {z} from 'astro/zod';
import {defineCollection, reference, type SchemaContext} from 'astro:content';
import {readFileSync, readdirSync} from 'node:fs';
import {join} from 'node:path';
import {parse} from 'yaml';
import {isPublished} from '~/utils/launch-week';

// getCollection() returns the entries of a file sorted by id, so each one keeps its position in
// the file as `order`. Read these collections with getOrderedCollection().
const orderedFile = (path: string) =>
  file(path, {
    parser: text =>
      parse(text).map((entry: Record<string, unknown>, order: number) => ({
        ...entry,
        order,
      })),
  });
const order = z.number();

export const BlogPostConfigSchema = ({image}: SchemaContext) =>
  z.object({
    title: z.string(),
    description: z.string(),
    publishDate: z.coerce.date(),
    lastUpdated: z.coerce.date(),
    slug: z.string(),
    authors: z.array(
      z.object({
        name: z.string(),
        role: z.string(),
        image: image(),
        linkedIn: z.string(),
        gitHub: z.string(),
      }),
    ),
    image: image(),
    tags: z.array(z.string()),
  });

export const GlossaryEntryConfigSchema = z.object({
  title: z.string(),
  description: z.string(),
  slug: z.string(),
  // Optional structured-data fields. When present, the glossary page emits
  // JSON-LD (WebPage + DefinedTerm, and FAQPage) so AI Overviews and search
  // engines can cite the entry as a canonical definition.
  term: z.string().optional(),
  alternateNames: z.array(z.string()).optional(),
  shortDefinition: z.string().optional(),
  lastUpdated: z.coerce.date().optional(),
  faq: z
    .array(
      z.object({
        question: z.string(),
        answer: z.string(),
      }),
    )
    .optional(),
});

export const CraGuideConfigSchema = z.object({
  title: z.string(),
  description: z.string(),
  slug: z.string(),
  publishDate: z.coerce.date(),
  lastUpdated: z.coerce.date(),
  // Order on the /cyber-resilience-act hub page
  order: z.number(),
  // Short teaser for the hub card
  teaser: z.string(),
  faq: z
    .array(
      z.object({
        question: z.string(),
        answer: z.string(),
      }),
    )
    .optional(),
});

// Overrides the link to a neighbouring page in the footer, or removes it with false
const DocsPaginationLinkSchema = z
  .union([
    z.literal(false),
    // A link to another page needs its label, since the neighbour's would name the wrong page
    z.object({label: z.string(), link: z.string()}),
    z.object({label: z.string()}),
  ])
  .optional();

export const DocsEntryConfigSchema = z.object({
  title: z.string(),
  description: z.string(),
  slug: z.string().optional(),
  head: z
    .array(
      z.object({
        tag: z.string(),
        attrs: z
          .record(z.string(), z.union([z.string(), z.boolean()]))
          .optional(),
        content: z.string().optional(),
      }),
    )
    .default([]),
  tableOfContents: z
    .union([
      z.literal(false),
      z.object({
        minHeadingLevel: z.number().int().min(1).max(6).default(2),
        maxHeadingLevel: z.number().int().min(1).max(6).default(6),
      }),
    ])
    .default({minHeadingLevel: 2, maxHeadingLevel: 6}),
  // HTML shown in an alert above the page title
  banner: z.object({content: z.string()}).optional(),
  prev: DocsPaginationLinkSchema,
  next: DocsPaginationLinkSchema,
  sidebar: z
    .object({
      label: z.string().optional(),
      order: z.number().optional(),
      hidden: z.boolean().default(false),
    })
    .default({hidden: false}),
  hideSidebar: z.boolean().default(false),
  lastUpdatedAtTop: z.boolean().default(false),
});

export const CompareConfigSchema = ({image}: SchemaContext) =>
  z.object({
    title: z.string(),
    description: z.string(),
    slug: z.string(),
    competitor: z.string(),
    // Position in the footer's compare links
    order,
    teaser: z.string(),
    heroImage: image(),
    // `title` and `description` are the SEO title and meta description. Set these
    // when the visible headline has to read differently from them.
    heading: z.string().optional(),
    subheading: z.string().optional(),
    faqs: z
      .array(z.object({question: z.string(), answer: z.string()}))
      .default([]),
  });

export const CustomerConfigSchema = ({image}: SchemaContext) =>
  z.object({
    company: z.string(),
    person: z.object({
      name: z.string(),
      role: z.string(),
      image: image(),
    }),
    quote: z.string(),
    industry: z.string(),
    useCase: z.string(),
    // Homepage testimonial control
    featured: z.boolean().default(false),
    outcome: z.string().optional(), // short testimonial headline
    // Present => rendered at /case-studies/<slug>
    caseStudy: z
      .object({
        logo: image(),
        logoLight: image().optional(),
        logoDark: image().optional(),
        pageTitle: z.string(),
        pageDescription: z.string(),
      })
      .optional(),
  });

const frontpageKeyframe = z.string().regex(/^[a-z0-9-]+$/);
const frontpageQuote = z.object({
  customer: reference('customers'),
  text: z.string(),
});
const frontpageCommon = {
  number: z.string().regex(/^\d\d$/),
  // Short name, in the rail and the section's eyebrow
  label: z.string(),
  title: z.string(),
  // The stage's keyframes while the section is read, see buildKeyframes() in src/frontpage-flow/engine/storyboard.js.
  // The products take theirs from the products collection.
  keyframes: z.array(frontpageKeyframe).default([]),
};
// What the stage shows while the section is read, for screen readers
const frontpageAlt = z.string();

// One section of the frontpage story each, in the order of their number
export const FrontpageSectionSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('hero'),
    ...frontpageCommon,
    seo: z.object({title: z.string(), description: z.string()}),
    eyebrow: z.string(),
    portal: z.object({alt: z.string()}),
    bridge: z.string(),
  }),
  z.object({
    kind: z.literal('step'),
    ...frontpageCommon,
    alt: frontpageAlt,
    code: z
      .object({
        kind: z.enum(['command', 'prompt', 'log']),
        lines: z.array(z.string()).min(1),
      })
      .optional(),
    beats: z.array(z.string()).min(1),
    quote: frontpageQuote.optional(),
    impact: z
      .object({
        customer: reference('customers'),
        figure: z.string(),
        text: z.string(),
      })
      .optional(),
  }),
  z.object({
    kind: z.literal('products'),
    ...frontpageCommon,
    alt: frontpageAlt,
  }),
  z.object({
    kind: z.literal('finale'),
    ...frontpageCommon,
    checklist: z.array(
      z.object({section: reference('frontpage'), text: z.string()}),
    ),
    quote: frontpageQuote.optional(),
  }),
]);

// The frontpage stage shows a product as the keyframe product-<id>, see buildKeyframes() in
// src/frontpage-flow/engine/storyboard.js
export const ProductSchema = z.object({
  title: z.string(),
  isNew: z.boolean().default(false),
  // The lowest plan that includes the product, as granted by types.ProFeatures and types.BusinessFeatures
  plan: z.enum(['pro', 'business']).optional(),
  // A Lucide icon name without the lucide: prefix
  icon: z.string(),
  href: z.string(),
  // One line, under the product on the frontpage stage and in the mega menu
  caption: z.string(),
  order,
});

export const MetricSchema = z.object({
  value: z.string(),
  label: z.string(),
  icon: z.string(),
  order,
});

export const PricingFaqSchema = z.object({
  question: z.string(),
  // HTML
  answer: z.string(),
  order,
});

const navigationMenuItem = z.object({
  title: z.string(),
  description: z.string(),
  icon: z.string(),
  href: z.string(),
});

export const NavigationLinkSchema = z.object({
  title: z.string(),
  href: z.string(),
  megaMenu: z
    .object({
      columns: z.union([z.literal(2), z.literal(3)]),
      // `products` lists the products collection
      items: z.union([z.literal('products'), z.array(navigationMenuItem)]),
    })
    .optional(),
  order,
});

export const FooterGroupSchema = z.object({
  title: z.string(),
  // Groups with the same column stack in it
  column: z.number().int().min(1),
  // `compare` lists the compare collection
  links: z.union([
    z.literal('compare'),
    z.array(
      z.object({
        title: z.string(),
        href: z.string(),
        external: z.boolean().default(false),
      }),
    ),
  ]),
  order,
});

export const SocialSchema = z.object({
  title: z.string(),
  href: z.string(),
  icon: z.enum([
    'simple-icons:x',
    'simple-icons:github',
    'simple-icons:linkedin',
  ]),
  order,
});

export const LaunchWeekPostConfigSchema = (context: SchemaContext) =>
  BlogPostConfigSchema(context).pick({
    title: true,
    description: true,
    publishDate: true,
    lastUpdated: true,
    authors: true,
    image: true,
  });

export const LaunchWeekHighlightConfigSchema = z.object({
  publishDate: z.coerce.date(),
});

// The content layer compiles every entry it loads and emits the images the entry imports, whether
// a page renders it or not. An entry before its publish date must therefore not be loaded at all.
const launchWeekBase = 'src/content/launch-week';
const publishedLaunchWeekEntries = readdirSync(launchWeekBase, {
  recursive: true,
  encoding: 'utf8',
}).filter(path => {
  if (!path.endsWith('.mdx')) return false;
  const publishDate = readFileSync(join(launchWeekBase, path), 'utf8').match(
    /^publishDate: (\S+)$/m,
  )?.[1];
  return publishDate !== undefined && isPublished(new Date(publishDate));
});
const launchWeekLoader = (entry: RegExp) =>
  glob({
    pattern: publishedLaunchWeekEntries.filter(path => entry.test(path)),
    base: launchWeekBase,
  });

export const collections = {
  docs: defineCollection({
    // Files starting with _ are partials, like the changelog header
    loader: glob({pattern: '**/[^_]*.{md,mdx}', base: 'src/content/docs'}),
    schema: DocsEntryConfigSchema,
  }),
  blog: defineCollection({
    loader: glob({pattern: '**/*.{md,mdx}', base: 'src/content/blog'}),
    schema: BlogPostConfigSchema,
  }),
  launchWeek: defineCollection({
    loader: launchWeekLoader(/^\d+\/day-\d\.mdx$/),
    schema: LaunchWeekPostConfigSchema,
  }),
  launchWeekHighlights: defineCollection({
    loader: launchWeekLoader(/^\d+\/highlights\/day-\d\.mdx$/),
    schema: LaunchWeekHighlightConfigSchema,
  }),
  glossary: defineCollection({
    loader: glob({pattern: '**/*.{md,mdx}', base: 'src/content/glossary'}),
    schema: GlossaryEntryConfigSchema,
  }),
  customers: defineCollection({
    loader: glob({pattern: '**/*.{md,mdx}', base: 'src/content/customers'}),
    schema: CustomerConfigSchema,
  }),
  cra: defineCollection({
    loader: glob({pattern: '**/*.{md,mdx}', base: 'src/content/cra'}),
    schema: CraGuideConfigSchema,
  }),
  compare: defineCollection({
    loader: glob({pattern: '**/*.{md,mdx}', base: 'src/content/compare'}),
    schema: CompareConfigSchema,
  }),
  frontpage: defineCollection({
    loader: glob({
      pattern: '*.md',
      base: 'src/content/frontpage',
      generateId: ({entry}) => entry.replace(/^\d+-/, '').replace(/\.md$/, ''),
    }),
    schema: FrontpageSectionSchema,
  }),
  products: defineCollection({
    loader: orderedFile('src/content/products.yaml'),
    schema: ProductSchema,
  }),
  metrics: defineCollection({
    loader: orderedFile('src/content/metrics.yaml'),
    schema: MetricSchema,
  }),
  pricingFaq: defineCollection({
    loader: orderedFile('src/content/pricing-faq.yaml'),
    schema: PricingFaqSchema,
  }),
  navigation: defineCollection({
    loader: orderedFile('src/content/navigation.yaml'),
    schema: NavigationLinkSchema,
  }),
  footer: defineCollection({
    loader: orderedFile('src/content/footer.yaml'),
    schema: FooterGroupSchema,
  }),
  socials: defineCollection({
    loader: orderedFile('src/content/socials.yaml'),
    schema: SocialSchema,
  }),
};

export type BlogPostConfig = z.output<ReturnType<typeof BlogPostConfigSchema>>;
export type CraGuideConfig = z.output<typeof CraGuideConfigSchema>;
export type LaunchWeekPostConfig = z.output<
  ReturnType<typeof LaunchWeekPostConfigSchema>
>;
export type GlossaryEntryConfig = z.output<typeof GlossaryEntryConfigSchema>;
export type CustomerConfig = z.output<ReturnType<typeof CustomerConfigSchema>>;
