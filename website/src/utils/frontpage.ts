import {
  getCollection,
  getEntry,
  type CollectionEntry,
  type CollectionKey,
  type ReferenceDataEntry,
} from 'astro:content';

export type Section = CollectionEntry<'frontpage'>;
export type Kind = Section['data']['kind'];
export type SectionOf<K extends Kind> = Omit<Section, 'data'> & {
  data: Extract<Section['data'], {kind: K}>;
};
type StepData = Extract<Section['data'], {kind: 'step'}>;
export type QuoteData = NonNullable<StepData['quote']>;
export type ImpactData = NonNullable<StepData['impact']>;
export type CodeData = NonNullable<StepData['code']>;

export const isKind = <K extends Kind>(
  s: Section,
  kind: K,
): s is Section & SectionOf<K> => s.data.kind === kind;

export const titleId = (s: Pick<Section, 'id'>) => `${s.id}-title`;

// An unknown reference fails the build
export async function entry<C extends CollectionKey>(
  ref: ReferenceDataEntry<C>,
) {
  const e = await getEntry(ref);
  if (!e) throw new Error(`unknown ${ref.collection} entry ${ref.id}`);
  return e;
}

export async function story() {
  const sections = (await getCollection('frontpage')).sort((a, b) =>
    a.data.number.localeCompare(b.data.number),
  );
  const one = <K extends Kind>(kind: K) => {
    const s = sections.find(s => isKind(s, kind));
    if (!s) throw new Error(`no ${kind} section`);
    return s;
  };
  return {
    sections,
    hero: one('hero'),
    chapters: sections.filter(s => isKind(s, 'step') || isKind(s, 'products')),
    finale: one('finale'),
  };
}
