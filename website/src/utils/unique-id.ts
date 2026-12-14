let count = 0;

// Unique within a build and so within every page, unlike a counter in a component's frontmatter,
// which starts over on every render.
export const uniqueId = (prefix: string) => `${prefix}-${++count}`;
