import type {Element, Root} from 'hast';
import {toString} from 'hast-util-to-string';
import {SKIP, visit} from 'unist-util-visit';
// astro.config.mjs loads these files before the ~ alias exists
import {lucideSvg} from './lucide';
import {isDocsFile, type MarkdownFile} from './remark-asides';

const headingTags = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']);

/**
 * Adds a link to its own anchor next to every heading in the docs. The link sits beside the heading
 * rather than inside it, so it stays out of the heading's accessible name.
 */
export function rehypeHeadingLinks() {
  return (tree: Root, file: MarkdownFile) => {
    if (!isDocsFile(file)) return;
    visit(tree, 'element', (node, index, parent) => {
      const id = node.properties.id;
      if (
        !headingTags.has(node.tagName) ||
        !id ||
        index === undefined ||
        !parent
      ) {
        return;
      }
      const anchor: Element = {
        type: 'element',
        tagName: 'a',
        properties: {className: ['heading-anchor'], href: `#${id}`},
        children: [
          lucideSvg('link'),
          {
            type: 'element',
            tagName: 'span',
            properties: {className: ['sr-only'], dataPagefindIgnore: true},
            children: [
              {type: 'text', value: `Section titled “${toString(node)}”`},
            ],
          },
        ],
      };
      parent.children[index] = {
        type: 'element',
        tagName: 'div',
        properties: {className: ['heading-wrapper']},
        children: [node, anchor],
      };
      return SKIP;
    });
  };
}
