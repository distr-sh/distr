import {parseFrontmatter} from '@astrojs/markdown-remark';
import type {AstroIntegration} from 'astro';
import {appendFileSync, globSync, readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

interface CompareFrontmatter {
  slug?: string;
  draft?: boolean;
  title: string;
  description?: string;
  faqs?: {question: string; answer: string}[];
}

const collator = new Intl.Collator('en');

// An integration cannot query content collections, so this reads the frontmatter itself and derives the entry
// ID the way Astro's glob loader does: the slug, else the path without extension and /index.
function comparePages() {
  const dir = new URL('../content/compare/', import.meta.url);
  return globSync('*.{md,mdx}', {cwd: fileURLToPath(dir)})
    .map(file => {
      const {frontmatter, content} = parseFrontmatter(
        readFileSync(new URL(file, dir), 'utf8'),
      );
      const data = frontmatter as CompareFrontmatter;
      const id =
        data.slug ?? file.replace(/\.mdx?$/, '').replace(/\/index$/, '');
      return {id, data, content};
    })
    .filter(page => !page.data.draft)
    .sort((a, b) => collator.compare(a.id, b.id));
}

// The compare pages are Markdown apart from their imports and call-to-action components, which carry no content.
// A component block has to start at the beginning of a line and end its paragraph to be dropped.
const toMarkdown = (mdx: string) =>
  mdx
    .replace(/^import .*\n/gm, '')
    .replace(/^<([A-Z]\w*)[\s\S]*?(?:\/>|<\/\1>)\n/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

/**
 * Appends the compare pages to the llms-full.txt that src/pages/llms-full.txt.ts generates. That route only renders
 * the docs collection, so llms.txt lists these pages but llms-full.txt would miss them.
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
