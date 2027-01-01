import type { RestoreResult, TrashEntry } from '@/data';
import { onOneLine, type CollectionName } from '@/domain';
import { capitalize, plural } from '@/shared/lib/format';

type Counts = Partial<Record<CollectionName, number>>;

/** Singular and plural, in the order in which they are named. */
export const NOUNS: Record<CollectionName, [string, string]> = {
  concepts: ['concept', 'concepts'],
  topics: ['topic', 'topics'],
  relationshipTypes: ['kind of line', 'kinds of line'],
  relationships: ['line', 'lines'],
  fields: ['field', 'fields'],
  choices: ['choice', 'choices'],
  folders: ['folder', 'folders'],
  tableViews: ['table view', 'table views'],
  practiceResults: ['result', 'results'],
};
const TABLES = Object.keys(NOUNS) as CollectionName[];
/** What belongs to something else. Most of it can also be deleted on its own. */
const BELONGINGS: readonly CollectionName[] = [
  'relationships',
  'choices',
  'tableViews',
  'practiceResults',
];

/** For example "a, b and c". */
export const sayAll = (parts: readonly string[]): string =>
  parts.length < 2 ? (parts[0] ?? '') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;

const partsOf = (counts: Counts, tables = TABLES): string[] =>
  tables.flatMap((table) => {
    const count = counts[table] ?? 0;
    return count > 0 ? [plural(count, ...NOUNS[table])] : [];
  });

/** For example “Kafka”, “Redis” and 3 more. */
export function entryTitle({ items, itemCount }: Pick<TrashEntry, 'items' | 'itemCount'>): string {
  const names = items.map(({ name }) => `“${onOneLine(name) || 'Untitled'}”`);
  const more = itemCount - items.length;
  return sayAll(more > 0 ? [...names, `${more.toLocaleString('en')} more`] : names);
}

/** What it was, and what belonged to it. */
export function describeEntry(entry: TrashEntry): string {
  const { items, itemCount, deleted, changed, texts } = entry;
  const kinds = new Set(items.map(({ table }) => table as CollectionName));
  const [kind] = kinds;
  const isOwn = (table: CollectionName) =>
    kind && BELONGINGS.includes(kind) ? table === kind : !BELONGINGS.includes(table);

  const own = partsOf(deleted, TABLES.filter(isOwn));
  const belongings = [
    ...(texts > 0 ? [texts === 1 ? 'its text' : plural(texts, 'text')] : []),
    ...partsOf(
      deleted,
      TABLES.filter((table) => !isOwn(table)),
    ),
  ];
  if (items.some(({ isBack }) => isBack)) {
    const what = itemCount === 1 ? 'Exists again' : 'Some of it exists again';
    return `${what}, still missing: ${sayAll([...own, ...belongings])}`;
  }

  const isLabel =
    kinds.has('topics') || kinds.has('relationshipTypes') || kinds.has('choices');
  const links = partsOf(
    changed,
    TABLES.filter(
      (table) => !(table === 'topics' && kinds.has('topics')),
    ),
  );
  // They have moved one step up when it was deleted.
  const below = kinds.has('topics') ? (changed.topics ?? 0) : 0;
  const verb = isLabel ? 'used by' : 'linked from';
  return capitalize(
    [
      itemCount === 1 && kind ? NOUNS[kind][0] : sayAll(own),
      ...(belongings.length > 0 ? [`with ${sayAll(belongings)}`] : []),
      ...(below > 0 ? [`with ${plural(below, 'topic')} below it, which stayed`] : []),
      ...(links.length > 0 ? [`${verb} ${sayAll(links)}`] : []),
    ].join(', '),
  );
}

/** What the user has to know after something was restored, or nothing when everything is as before. */
export function describeProblems({
  incomplete,
  replaced,
  lostLinks,
}: Pick<RestoreResult, 'incomplete' | 'replaced' | 'lostLinks'>): string | undefined {
  const sentences: string[] = [];
  if (partsOf(incomplete).length > 0) {
    const belongs = isOne(incomplete) ? 'it belongs' : 'they belong';
    sentences.push(
      `Still in the trash: ${sayAll(partsOf(incomplete))}, because ${belongs} to something that is still deleted. Restore that, and then this entry again.`,
    );
  }
  if (partsOf(replaced).length > 0) {
    sentences.push(
      `Still in the trash: ${sayAll(partsOf(replaced))}, because the same was created again since.`,
    );
  }
  if (lostLinks > 0) {
    const [is, them] = lostLinks === 1 ? ['is', 'it'] : ['are', 'them'];
    sentences.push(
      `${plural(lostLinks, 'link')} to something that is still deleted ${is} missing. To keep ${them}, undo this and first restore what was deleted later.`,
    );
  }
  return sentences.length > 0 ? sentences.join(' ') : undefined;
}

const isOne = (counts: Counts): boolean =>
  Object.values(counts).reduce((sum, count) => sum + count, 0) === 1;
