import type { RestoreResult, TrashEntry } from '@/data';
import { onOneLine, type CollectionName } from '@/domain';
import { IS_NEW } from '@/shared/config/space';
import { capitalize, plural } from '@/shared/lib/format';

type Counts = Partial<Record<CollectionName, number>>;

/** Singular and plural, in the order in which they are named. */
export const NOUNS: Record<CollectionName, [string, string]> = {
  concepts: ['concept', 'concepts'],
  questions: ['question', 'questions'],
  boards: ['board', 'boards'],
  topics: ['topic', 'topics'],
  subpages: ['page', 'pages'],
  relationshipTypes: IS_NEW
    ? ['kind of line', 'kinds of line']
    : ['kind of connection', 'kinds of connection'],
  savedViews: ['view', 'views'],
  templates: ['template', 'templates'],
  relationships: IS_NEW ? ['line', 'lines'] : ['connection', 'connections'],
  boardFrames: ['frame', 'frames'],
  boardNodes: ['place on a board', 'places on boards'],
  questionReviews: ['review', 'reviews'],
  attempts: ['attempt', 'attempts'],
  fields: ['field', 'fields'],
  choices: ['choice', 'choices'],
  folders: ['folder', 'folders'],
  tableViews: ['table view', 'table views'],
  practiceResults: ['result', 'results'],
};
const TABLES = Object.keys(NOUNS) as CollectionName[];
/** What belongs to something else. Connections, attempts, frames and views can also be deleted on their own. */
const BELONGINGS: readonly CollectionName[] = [
  'relationships',
  'boardFrames',
  'boardNodes',
  'questionReviews',
  'attempts',
  'savedViews',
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
  const places = deleted.boardNodes ?? 0;
  const isBoard = kinds.has('boards') && places > 0;
  const belongings = [
    ...(texts > 0 ? [texts === 1 ? 'its text' : plural(texts, 'text')] : []),
    ...(isBoard ? [`the places of ${plural(places, 'concept')}`] : []),
    ...partsOf(
      deleted,
      TABLES.filter((table) => !isOwn(table) && !(isBoard && table === 'boardNodes')),
    ),
  ];
  if (items.some(({ isBack }) => isBack)) {
    const what = itemCount === 1 ? 'Exists again' : 'Some of it exists again';
    return `${what}, still missing: ${sayAll([...own, ...belongings])}`;
  }

  const isPage = kinds.has('subpages');
  const isLabel =
    kinds.has('topics') || kinds.has('relationshipTypes') || kinds.has('choices');
  // That a connection was hidden on a board is not worth mentioning, unlike the topic or the page of a board.
  const links = partsOf(
    changed,
    TABLES.filter(
      (table) =>
        (table !== 'boards' || isLabel || isPage) &&
        !(table === 'topics' && kinds.has('topics')),
    ),
  );
  // They have moved one step up when it was deleted.
  const below = kinds.has('topics') ? (changed.topics ?? 0) : 0;
  const verb = isLabel ? 'used by' : isPage ? 'for' : 'linked from';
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
