import {getCollection, type CollectionEntry} from 'astro:content';

type OrderedCollection =
  'products' | 'metrics' | 'pricingFaq' | 'navigation' | 'footer' | 'socials';

// The entries of a YAML collection in the order of its file
export async function getOrderedCollection<C extends OrderedCollection>(
  collection: C,
): Promise<CollectionEntry<C>[]> {
  const entries: CollectionEntry<C>[] = await getCollection(collection);
  return entries.sort((a, b) => a.data.order - b.data.order);
}
