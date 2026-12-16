import {getCollection} from 'astro:content';
import description from '~/llms-txt/description.md?raw';
import details from '~/llms-txt/details.md?raw';

export interface LlmsTxtLink {
  label: string;
  url: string;
  description?: string;
}

// llms.txt prefixes the description with "> " once, so it has to stay on a single line.
export const llmsTxtDescription = description.trim();
export const llmsTxtDetails = details.trim();

// Removed from the rendered pages before they become Markdown
export const customSelectors = ['.heading-anchor'];

// Docs entry ids listed first, in this order
export const promote = [
  'docs',
  'docs/core-concepts',
  'docs/quickstart',
  'docs/integrations/skills',
];

// Docs entry ids listed last
export const demote = [
  'changelog',
  'privacy-policy',
  'terms-of-service',
  'data-processing-agreement',
];

// Docs entry ids left out of llms-small.txt
export const exclude = [
  'changelog',
  'privacy-policy',
  'terms-of-service',
  'data-processing-agreement',
];

const collator = new Intl.Collator('en');
const byId = (a: {id: string}, b: {id: string}) => collator.compare(a.id, b.id);

const rank = (id: string) =>
  promote.includes(id) ? promote.indexOf(id) : Infinity;

export async function optionalLinks(site: string): Promise<LlmsTxtLink[]> {
  const docsPageLinks = (
    await getCollection('docs', ({filePath}) =>
      filePath!.startsWith('src/content/docs/docs/'),
    )
  )
    .sort((a, b) => rank(a.id) - rank(b.id) || byId(a, b))
    .map(({id, data}) => ({
      label: data.title,
      url: `${site}/${id}/`,
      description: data.description,
    }));

  const comparePageLinks = (await getCollection('compare'))
    .sort(byId)
    .map(({id, data}) => ({
      label: data.title,
      url: `${site}/compare/${id}/`,
      description: data.description,
    }));

  const caseStudyLinks = (await getCollection('customers'))
    .sort(byId)
    .flatMap(({id, data}) =>
      data.caseStudy
        ? [
            {
              label: data.caseStudy.pageTitle,
              url: `${site}/case-studies/${id}/`,
              description: data.caseStudy.pageDescription,
            },
          ]
        : [],
    );

  return [
    {
      label: 'API reference',
      url: 'https://app.distr.sh/docs',
      description:
        'the interactive reference of the Distr REST API on Distr Cloud',
    },
    {
      label: 'OpenAPI specification',
      url: 'https://app.distr.sh/docs/openapi.json',
      description:
        'the machine-readable specification of the Distr REST API on Distr Cloud',
    },
    ...comparePageLinks,
    ...caseStudyLinks,
    ...docsPageLinks,
  ];
}
