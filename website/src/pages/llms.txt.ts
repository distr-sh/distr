import type {APIRoute} from 'astro';
import {siteTitle} from '~/llms-txt/generate';
import {
  llmsTxtDescription,
  llmsTxtDetails,
  optionalLinks,
} from '~/llms-txt/options';

export const GET: APIRoute = async ({site}) => {
  const links = await optionalLinks(import.meta.env.SITE);
  const segments = [
    `# ${siteTitle}`,
    `> ${llmsTxtDescription}`,
    llmsTxtDetails,
    '## Documentation Sets',
    [
      `- [Abridged documentation](${new URL('/llms-small.txt', site)}): a compact version of the documentation for ${siteTitle}, with non-essential content removed`,
      `- [Complete documentation](${new URL('/llms-full.txt', site)}): the full documentation for ${siteTitle}`,
    ].join('\n'),
    '## Notes',
    [
      '- The complete documentation includes all content from the official documentation',
      '- The content is automatically generated from the same source as the official documentation',
    ].join('\n'),
    '## Optional',
    links
      .map(
        ({label, url, description}) =>
          `- [${label}](${url})${description ? `: ${description}` : ''}`,
      )
      .join('\n'),
  ];
  return new Response(segments.join('\n\n') + '\n');
};
