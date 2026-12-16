import type {MarkdownHeading} from 'astro';

export interface TocItem {
  depth: number;
  slug: string;
  text: string;
  children: TocItem[];
}

// The id of the page title, which the first entry links to
export const PAGE_TITLE_ID = '_top';

function inject(items: TocItem[], item: TocItem) {
  const last = items.at(-1);
  if (!last || last.depth >= item.depth) items.push(item);
  else inject(last.children, item);
}

export function generateToc(
  headings: MarkdownHeading[],
  {
    minHeadingLevel,
    maxHeadingLevel,
  }: {minHeadingLevel: number; maxHeadingLevel: number},
): TocItem[] {
  const toc: TocItem[] = [
    {depth: 2, slug: PAGE_TITLE_ID, text: 'Overview', children: []},
  ];
  headings
    .filter(({depth}) => depth >= minHeadingLevel && depth <= maxHeadingLevel)
    .forEach(heading => inject(toc, {...heading, children: []}));
  return toc;
}
