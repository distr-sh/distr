import mdxServer from '@astrojs/mdx/server.js';
import type {APIContext} from 'astro';
import {experimental_AstroContainer} from 'astro/container';
import {getCollection, render, type CollectionEntry} from 'astro:content';
import type {Element, Root, RootContent} from 'hast';
import {matches, select, selectAll} from 'hast-util-select';
import rehypeParse from 'rehype-parse';
import rehypeRemark from 'rehype-remark';
import remarkGfm from 'remark-gfm';
import remarkStringify from 'remark-stringify';
import {unified} from 'unified';
import {remove} from 'unist-util-remove';
import {customSelectors, demote, exclude, promote} from '~/llms-txt/options';

export const siteTitle = 'Distr';

// Removed from llms-small.txt along with the custom selectors
const minifySelectors = [
  'details',
  'aside.callout[data-type="note"]',
  'aside.callout[data-type="tip"]',
];

const container = await experimental_AstroContainer.create({
  renderers: [{name: 'astro:jsx', ssr: mdxServer}],
});

const removeSelectors = (selectors: string[]) => (tree: Root) => {
  remove(tree, node =>
    selectors.some(selector => matches(selector, node as RootContent)),
  );
};

// Expressive Code keeps the language in data-language, where hast-util-to-mdast does not look
function improveCodeBlocks(tree: Root) {
  for (const block of selectAll('.expressive-code', tree)) {
    const figcaption = select('figcaption', block);
    if (figcaption) {
      // The "Terminal Window" label of terminal frames
      const label = figcaption.children.findIndex(child =>
        matches('span.sr-only', child as Element),
      );
      if (label > -1) figcaption.children.splice(label, 1);
    }
    const pre = select('pre', block);
    const code = select('code', block);
    const language = pre?.properties.dataLanguage;
    if (!language || !code) continue;
    if (!Array.isArray(code.properties.className)) {
      code.properties.className = [];
    }
    const diffLines =
      language === 'diff'
        ? []
        : code.children.filter((child): child is Element =>
            matches('div.ec-line.ins, div.ec-line.del', child as Element),
          );
    if (diffLines.length === 0) {
      code.properties.className.push(`language-${language}`);
      continue;
    }
    code.properties.className.push('language-diff');
    for (const line of diffLines) {
      const classes = line.properties.className;
      if (!Array.isArray(classes)) continue;
      const marker = classes.includes('ins') ? '+' : '-';
      const first = select('span:not(.indent)', line)?.children[0];
      if (first?.type === 'text') first.value = `${marker}${first.value}`;
    }
  }
}

// A list with an item per tab, its label first, since only the first panel would read naturally
function improveTabs(tree: Root) {
  for (const tabs of selectAll('distr-tabs', tree)) {
    const labels = selectAll('[role="tab"]', tabs);
    const panels = selectAll('[role="tabpanel"]', tabs);
    tabs.tagName = 'ul';
    tabs.properties = {};
    tabs.children = panels.slice(0, labels.length).map((panel, index) => ({
      type: 'element',
      tagName: 'li',
      properties: {},
      children: [
        {
          type: 'element',
          tagName: 'p',
          properties: {},
          children: [
            {
              type: 'text',
              value: labels[index]!.children.flatMap(child =>
                child.type === 'text' && child.value.trim()
                  ? [child.value.trim()]
                  : [],
              ).join(''),
            },
          ],
        },
        panel,
      ],
    }));
  }
}

const toMarkdown = (minify: boolean) =>
  unified()
    .use(rehypeParse, {fragment: true})
    .use(() =>
      removeSelectors(
        minify ? [...minifySelectors, ...customSelectors] : customSelectors,
      ),
    )
    .use(() => improveCodeBlocks)
    .use(() => improveTabs)
    .use(() => (tree: Root) => remove(tree, 'comment'))
    .use(rehypeRemark)
    .use(remarkGfm)
    .use(remarkStringify);

const pipelines = {full: toMarkdown(false), small: toMarkdown(true)};

// Collapses whitespace outside fenced code blocks, so multi-line code stays readable
function collapseWhitespace(markdown: string) {
  const fence =
    /(?<=^|\n)([ \t]*)(`{3,}|~{3,})[^\n]*\n(?:[\s\S]*?\n)?\1\2[ \t]*(?=\n|$)/g;
  const parts: string[] = [];
  let lastIndex = 0;
  for (const match of markdown.matchAll(fence)) {
    parts.push(markdown.slice(lastIndex, match.index).replace(/\s+/g, ' '));
    parts.push('\n', match[0], '\n');
    lastIndex = match.index + match[0].length;
  }
  parts.push(markdown.slice(lastIndex).replace(/\s+/g, ' '));
  return parts.join('').trim();
}

async function entryToMarkdown(
  entry: CollectionEntry<'docs'>,
  context: APIContext,
  minify: boolean,
) {
  const {Content} = await render(entry);
  const html = await container.renderToString(Content, context);
  const file = await pipelines[minify ? 'small' : 'full'].process(html);
  const markdown = String(file).trim();
  return minify ? collapseWhitespace(markdown) : markdown;
}

/**
 * Sorts entry ids by prefixing underscores: a promoted id gets more the earlier it is listed, a
 * demoted one fewer the earlier it is listed.
 */
function sortKey(id: string) {
  const demoted = demote.indexOf(id);
  const promoted = demoted > -1 ? -1 : promote.indexOf(id);
  const prefixLength =
    (promoted > -1 ? promote.length - promoted : 0) +
    demote.length -
    demoted -
    1;
  return '_'.repeat(prefixLength) + id;
}

const collator = new Intl.Collator('en');

export async function generateDocs(
  context: APIContext,
  {minify, description}: {minify: boolean; description: string},
) {
  const entries = (await getCollection('docs'))
    .filter(entry => !minify || !exclude.includes(entry.id))
    .sort((a, b) => collator.compare(sortKey(a.id), sortKey(b.id)));
  const segments = [`<SYSTEM>${description}</SYSTEM>`];
  for (const entry of entries) {
    segments.push(
      [
        `# ${entry.data.title}`,
        `> ${entry.data.description}`,
        await entryToMarkdown(entry, context, minify),
      ].join('\n\n'),
    );
  }
  return segments.join('\n\n');
}
