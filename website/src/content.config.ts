import {docsLoader} from '@astrojs/starlight/loaders';
import {docsSchema} from '@astrojs/starlight/schema';
import {glob} from 'astro/loaders';
import {z} from 'astro/zod';
import {defineCollection, reference, type SchemaContext} from 'astro:content';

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

export const CompareConfigSchema = ({image}: SchemaContext) =>
  z.object({
    title: z.string(),
    description: z.string(),
    slug: z.string(),
    competitor: z.string(),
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
  // The products take theirs from src/data/products.ts.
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
    command: z.string(),
  }),
]);

export const collections = {
  docs: defineCollection({
    loader: docsLoader(),
    schema: docsSchema({
      extend: z.object({
        hideSidebar: z.boolean().default(false),
        lastUpdatedAtTop: z.boolean().default(false),
      }),
    }),
  }),
  blog: defineCollection({
    loader: glob({pattern: '**/*.{md,mdx}', base: 'src/content/blog'}),
    schema: BlogPostConfigSchema,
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
};

export type BlogPostConfig = z.output<ReturnType<typeof BlogPostConfigSchema>>;
export type CraGuideConfig = z.output<typeof CraGuideConfigSchema>;
export type GlossaryEntryConfig = z.output<typeof GlossaryEntryConfigSchema>;
export type CustomerConfig = z.output<ReturnType<typeof CustomerConfigSchema>>;
