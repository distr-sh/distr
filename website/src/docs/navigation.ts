import {getCollection, type CollectionEntry} from 'astro:content';
import {
  pagesWithoutTopic,
  topics,
  type SidebarItem,
  type Topic,
} from '~/docs/topics';

type DocsEntry = CollectionEntry<'docs'>;

export interface SidebarLink {
  type: 'link';
  label: string;
  href: string;
  attrs: Record<string, string>;
}

export interface SidebarGroup {
  type: 'group';
  label: string;
  entries: SidebarEntry[];
}

export type SidebarEntry = SidebarLink | SidebarGroup;

export interface ResolvedTopic extends Omit<Topic, 'items'> {
  sidebar: SidebarEntry[];
}

interface Directory {
  slug: string;
  children: Map<string, Directory | DocsEntry>;
}

const collectionRoot = 'src/content/docs/';
const collator = new Intl.Collator('en');

export const pathOf = (entry: DocsEntry) => `/${entry.id}/`;

export const isSamePath = (a: string, b: string) =>
  a.replace(/\/$/, '') === b.replace(/\/$/, '');

const relativePath = (entry: DocsEntry) =>
  entry.filePath!.slice(collectionRoot.length);

const stripExtension = (path: string) => path.replace(/\.mdx?$/, '');

const isDirectory = (node: Directory | DocsEntry): node is Directory =>
  'children' in node;

function treeify(entries: DocsEntry[], baseDir: string): Directory {
  const root: Directory = {slug: baseDir, children: new Map()};
  entries
    .filter(entry => !entry.data.sidebar.hidden)
    .map(entry => [stripExtension(relativePath(entry)), entry] as const)
    .sort(([a], [b]) => b.split('/').length - a.split('/').length)
    .forEach(([path, entry]) => {
      if (path === baseDir) return;
      const parts = path.slice(baseDir.length + 1).split('/');
      let node = root;
      parts.forEach((part, index) => {
        const isLeaf = index === parts.length - 1;
        const existing = node.children.get(part);
        if (isLeaf && existing && isDirectory(existing)) {
          existing.children.set('index', entry);
        } else if (isLeaf) {
          node.children.set(part, entry);
        } else if (existing && isDirectory(existing)) {
          node = existing;
        } else {
          const directory = {slug: `${node.slug}/${part}`, children: new Map()};
          node.children.set(part, directory);
          node = directory;
        }
      });
    });
  return root;
}

// A directory ranks like the lowest ordered page it contains
const orderOf = (node: Directory | DocsEntry): number =>
  isDirectory(node)
    ? Math.min(...[...node.children.values()].map(orderOf))
    : (node.data.sidebar.order ?? Number.MAX_VALUE);

const sortKeyOf = (node: Directory | DocsEntry) =>
  isDirectory(node) ? node.slug : node.id;

function sidebarFromDirectory(directory: Directory): SidebarEntry[] {
  return [...directory.children.entries()]
    .sort(
      ([, a], [, b]) =>
        orderOf(a) - orderOf(b) || collator.compare(sortKeyOf(a), sortKeyOf(b)),
    )
    .map(([name, node]) =>
      isDirectory(node)
        ? {type: 'group', label: name, entries: sidebarFromDirectory(node)}
        : {
            type: 'link',
            label: node.data.sidebar.label || node.data.title,
            href: pathOf(node),
            attrs: {},
          },
    );
}

function sidebarFromItem(
  item: SidebarItem,
  entries: DocsEntry[],
): SidebarEntry[] {
  if ('link' in item) {
    return [
      {
        type: 'link',
        label: item.label,
        href: item.link,
        attrs: item.attrs ?? {},
      },
    ];
  }
  if ('autogenerate' in item) {
    const {directory} = item.autogenerate;
    const pages = entries.filter(entry => {
      const path = relativePath(entry);
      return (
        stripExtension(path) === directory || path.startsWith(`${directory}/`)
      );
    });
    return sidebarFromDirectory(treeify(pages, directory));
  }
  return [
    {
      type: 'group',
      label: item.label,
      entries: item.items.flatMap(child => sidebarFromItem(child, entries)),
    },
  ];
}

export const flattenSidebar = (sidebar: SidebarEntry[]): SidebarLink[] =>
  sidebar.flatMap(entry =>
    entry.type === 'group' ? flattenSidebar(entry.entries) : [entry],
  );

export const groupHasPath = (group: SidebarGroup, path: string) =>
  flattenSidebar(group.entries).some(link => isSamePath(link.href, path));

let resolvedTopics: Promise<ResolvedTopic[]> | undefined;

export function getTopics() {
  resolvedTopics ??= getCollection('docs').then(entries =>
    topics.map(({items, ...topic}) => ({
      ...topic,
      sidebar: items.flatMap(item => sidebarFromItem(item, entries)),
    })),
  );
  return resolvedTopics;
}

type PaginationConfig = DocsEntry['data']['prev'];

function applyPaginationConfig(
  link: SidebarLink | undefined,
  config: PaginationConfig,
): SidebarLink | undefined {
  if (config === false) return undefined;
  if (config && link) {
    return {
      ...link,
      label: config.label ?? link.label,
      href: config.link ?? link.href,
      attrs: {},
    };
  }
  if (config?.label && config.link) {
    return {type: 'link', label: config.label, href: config.link, attrs: {}};
  }
  return link;
}

export async function getDocsNavigation(entry: DocsEntry) {
  const allTopics = await getTopics();
  const path = pathOf(entry);
  const containsPage = (topic: ResolvedTopic) =>
    flattenSidebar(topic.sidebar).some(link => isSamePath(link.href, path));

  // The first topic listing the page decides its neighbours, even when the page is the link of
  // another topic
  const listingTopic = allTopics.find(containsPage);
  const topic =
    allTopics.find(({link}) => isSamePath(link, path)) ?? listingTopic;
  if (!topic && !pagesWithoutTopic.includes(entry.id)) {
    throw new Error(
      `The docs page ${entry.id} belongs to no topic. List it in the items of a topic in src/docs/topics.ts or add it to pagesWithoutTopic.`,
    );
  }

  const links = listingTopic ? flattenSidebar(listingTopic.sidebar) : [];
  const index = links.findIndex(link => isSamePath(link.href, path));
  const isListed = index > -1;
  return {
    topics: allTopics,
    topic,
    prev: applyPaginationConfig(
      isListed ? links[index - 1] : undefined,
      entry.data.prev,
    ),
    next: applyPaginationConfig(
      isListed ? links[index + 1] : undefined,
      entry.data.next,
    ),
  };
}
