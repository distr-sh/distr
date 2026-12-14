export interface HeadEntry {
  tag: string;
  attrs?: Record<string, string | boolean | undefined>;
  content?: string;
}

export type HeadConfig = HeadEntry[];

// An entry a page passes replaces the default of the same identity, so a page can set its own
// og:image or robots meta without emitting the tag twice.
function identity({tag, attrs}: HeadEntry): string | undefined {
  switch (tag) {
    case 'title':
      return 'title';
    case 'meta': {
      const key = ['name', 'property', 'http-equiv'].find(k => attrs?.[k]);
      return key ? `meta:${key}=${attrs?.[key]}` : undefined;
    }
    case 'link':
      return attrs?.rel === 'canonical' || attrs?.rel === 'sitemap'
        ? `link:${attrs.rel}`
        : undefined;
    default:
      return undefined;
  }
}

// Browsers only honour charset and viewport near the top of the head.
function importance({tag, attrs}: HeadEntry): number {
  if (
    tag === 'meta' &&
    (attrs?.charset || attrs?.['http-equiv'] || attrs?.name === 'viewport')
  ) {
    return 100;
  }
  if (tag === 'title') return 90;
  if (tag === 'link' && attrs?.rel === 'shortcut icon') return 70;
  return tag === 'meta' ? 0 : 80;
}

export function mergeHead(defaults: HeadConfig, overrides: HeadConfig) {
  const overridden = new Set(overrides.map(identity).filter(Boolean));
  return [
    ...defaults.filter(entry => !overridden.has(identity(entry))),
    ...overrides,
  ].sort((a, b) => importance(b) - importance(a));
}
