import type {ElementContent, Properties} from 'hast';
import type {Paragraph, PhrasingContent, Root, RootContent} from 'mdast';
import {directiveToMarkdown} from 'mdast-util-directive';
import {toMarkdown} from 'mdast-util-to-markdown';
import {toString} from 'mdast-util-to-string';
import {fileURLToPath} from 'node:url';
import {visit} from 'unist-util-visit';
// astro.config.mjs loads this file before the ~ alias exists
import {lucideSvg} from './lucide';

const docsPath = fileURLToPath(new URL('../content/docs/', import.meta.url));

export type MarkdownFile = {path?: string};

export const isDocsFile = (file: MarkdownFile) =>
  file.path?.startsWith(docsPath) ?? false;

const variants = {
  note: {heading: 'Note', alert: 'distr-alert-info', icon: 'info'},
  tip: {heading: 'Tip', alert: 'distr-alert-success', icon: 'lightbulb'},
  caution: {
    heading: 'Caution',
    alert: 'distr-alert-warning',
    icon: 'triangle-alert',
  },
  danger: {heading: 'Danger', alert: 'distr-alert-error', icon: 'circle-alert'},
};

const isVariant = (name: string): name is keyof typeof variants =>
  Object.hasOwn(variants, name);

// mdast has no generic element, so each element of the aside is a paragraph that mdast-util-to-hast
// renders as the element named in its data
const element = (
  hName: string,
  hProperties: Properties,
  children: RootContent[],
  hChildren?: ElementContent[],
) =>
  ({
    type: 'paragraph',
    data: {hName, hProperties, hChildren},
    children,
  }) as unknown as Paragraph;

/**
 * Turns `:::note`, `:::tip`, `:::caution` and `:::danger` blocks in the docs into the markup of the
 * Aside component, with an optional title in brackets: `:::tip[Did you know?]`.
 */
export function remarkAsides() {
  return (tree: Root, file: MarkdownFile) => {
    if (!isDocsFile(file)) return;
    visit(tree, 'containerDirective', (node, index, parent) => {
      if (!parent || index === undefined || !isVariant(node.name)) return;
      const variant = variants[node.name];
      let title = variant.heading;
      let titleNodes: PhrasingContent[] = [{type: 'text', value: title}];
      const [first] = node.children;
      if (
        first?.type === 'paragraph' &&
        first.data &&
        'directiveLabel' in first.data &&
        first.children.length > 0
      ) {
        titleNodes = first.children;
        title = toString(first.children);
        node.children.splice(0, 1);
      }
      const icon = lucideSvg(variant.icon, {className: ['callout-icon']});
      parent.children[index] = element(
        'aside',
        {
          ariaLabel: title,
          className: ['callout', 'not-content', variant.alert],
          dataType: node.name,
        },
        [
          element('svg', icon.properties, [], icon.children),
          element('div', {className: ['callout-body']}, [
            element('div', {className: ['font-semibold']}, titleNodes),
            ...node.children,
          ]),
        ],
      );
    });
  };
}

/**
 * Writes text and leaf directives back as the text they were parsed from, since remark-directive
 * also reads a word after a colon in running text, like `image:tag`, as a directive.
 */
export function remarkDirectivesRestoration() {
  return (tree: Root) => {
    visit(tree, (node, index, parent) => {
      if (
        index === undefined ||
        !parent ||
        (node.type !== 'textDirective' && node.type !== 'leafDirective') ||
        node.data !== undefined
      ) {
        return;
      }
      // mdast-util-to-markdown ends a document with a newline
      const value = toMarkdown(node, {
        extensions: [directiveToMarkdown()],
      }).replace(/\n$/, '');
      const text = {type: 'text', value} as const;
      parent.children[index] =
        node.type === 'textDirective'
          ? text
          : {type: 'paragraph', children: [text]};
    });
  };
}
