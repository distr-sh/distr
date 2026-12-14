import icons from '@iconify-json/lucide/icons.json' with {type: 'json'};
import type {Element, ElementContent} from 'hast';
import rehypeParse from 'rehype-parse';
import {unified} from 'unified';

interface IconSet {
  icons: Record<string, {body: string}>;
  aliases: Record<string, {parent: string}>;
}

const svgParser = unified().use(rehypeParse, {fragment: true, space: 'svg'});

function bodyOf(name: string): string {
  const {icons: bodies, aliases} = icons as IconSet;
  const body = bodies[name]?.body;
  if (body) return body;
  const alias = aliases[name];
  if (!alias) throw new Error(`The lucide icon ${name} does not exist`);
  return bodyOf(alias.parent);
}

// The same SVG astro-icon renders for a lucide icon, for Markdown plugins that cannot use its
// component
export function lucideSvg(
  name: string,
  properties: Element['properties'] = {},
): Element {
  return {
    type: 'element',
    tagName: 'svg',
    properties: {
      width: '1em',
      height: '1em',
      viewBox: '0 0 24 24',
      ariaHidden: 'true',
      ...properties,
    },
    children: svgParser.parse(bodyOf(name)).children as ElementContent[],
  };
}
