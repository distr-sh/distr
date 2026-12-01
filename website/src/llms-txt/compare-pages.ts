import type {AstroIntegration} from 'astro';
import {appendFileSync} from 'node:fs';
import {comparePages} from './options';

// The compare pages are Markdown apart from their imports and call-to-action components, which carry no content.
// A component block has to start at the beginning of a line and end its paragraph to be dropped.
const toMarkdown = (mdx: string) =>
  mdx
    .replace(/^import .*\n/gm, '')
    .replace(/^<([A-Z]\w*)[\s\S]*?(?:\/>|<\/\1>)\n/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/**
 * Appends the compare pages to the llms-full.txt that starlight-llms-txt generates. The plugin only reads the
 * Starlight docs collection, so it lists these pages in llms.txt but cannot render them.
 */
export function llmsTxtComparePages(): AstroIntegration {
  return {
    name: 'llms-txt-compare-pages',
    hooks: {
      'astro:build:done': ({dir, logger}) => {
        const segments = comparePages().map(({id, data, content}) => {
          const markdown = toMarkdown(content);
          if (/<[A-Z]/.test(markdown)) {
            throw new Error(
              `compare/${id} contains a component that llms-full.txt cannot render`,
            );
          }
          const faqs = (data.faqs ?? []).map(
            ({question, answer}) => `### ${question}\n\n${answer.trim()}`,
          );
          return [
            `# ${data.title}`,
            ...(data.description ? [`> ${data.description}`] : []),
            markdown,
            ...(faqs.length > 0
              ? ['## Frequently Asked Questions', ...faqs]
              : []),
          ].join('\n\n');
        });
        appendFileSync(
          new URL('llms-full.txt', dir),
          segments.map(segment => `\n\n${segment}`).join(''),
        );
        logger.info(
          `Appended ${segments.length} compare pages to llms-full.txt`,
        );
      },
    },
  };
}
