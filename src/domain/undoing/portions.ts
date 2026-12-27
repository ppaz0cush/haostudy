import type { Id } from '../entities';

/** What is known about something that a job has changed, before it is read. */
export interface NotedThing {
  /** The kind of record, or of content. */
  table: string;
  id: Id;
  isCreated: boolean;
  /** Something that was created can return as well, when somebody has worked on it before it was deleted. */
  isDeleted: boolean;
  /** Of practice: what was practiced. */
  questionId?: Id | null;
  /** How much work it is to take it back. */
  cost: number;
}

/** What was deleted returns before what refers to it, so whatever is taken back finds everything that it needs. */
const ORDER = [
  'documents',
  'drawings',
  'subpages',
  'relationshipTypes',
  'topics',
  'concepts',
  'relationships',
  'boards',
  'boardNodes',
  'questions',
];
/** Nothing needs them, and they can be in the way of those that they have replaced. So they go before anything returns. */
const REPLACEABLE = ['relationships', 'boardNodes'];

const isNew = ({ isCreated, isDeleted }: NotedThing) => isCreated && !isDeleted;

const placeOf = (it: NotedThing): number => {
  if (isNew(it) && REPLACEABLE.includes(it.table)) return -1;
  // A topic returns before the concepts that belong to it, and one that is there gets its fundamental concepts back.
  if (it.table === 'topics' && !it.isDeleted) return ORDER.indexOf('concepts') + 0.5;
  const place = ORDER.indexOf(it.table);
  return place < 0 ? ORDER.length : place;
};

/**
 * The part of a job that is taken back next, when all of it would be too much at once, and what is `left` for later. Of
 * `things`, those that were changed last come first. Everything fits together after each part. What the job has created
 * goes at the end and at once, because only then it is certain what still needs it.
 */
export function nextPortion<T extends NotedThing>(
  things: readonly T[],
  limit: number,
): { portion: T[]; left: T[] } {
  const created = new Set(things.flatMap((it) => (isNew(it) ? it.id : [])));
  const goesLast = (it: T) =>
    it.questionId ? created.has(it.questionId) : isNew(it) && !REPLACEABLE.includes(it.table);
  const groups = Map.groupBy(
    things.toSorted((a, b) => placeOf(a) - placeOf(b)),
    (it) => {
      if (goesLast(it)) return 'last';
      // Subpages can be in each other, and a question has numbers about its practice.
      return it.table === 'subpages' ? it.table : (it.questionId ?? it.id);
    },
  );
  const last = groups.get('last') ?? [];
  groups.delete('last');
  // A subpage cannot return into another one as long as a new one is in it, but what is in it may have to.
  const subpages = groups.get('subpages') ?? [];
  const changed = subpages.filter((it) => !it.isDeleted);
  if (last.length > 0) last.push(...changed);
  if (last.length > 0 && changed.length === subpages.length) groups.delete('subpages');

  const portion: T[] = [];
  const left: T[] = [];
  let cost = 0;
  for (const group of [...groups.values(), last]) {
    cost += group.reduce((sum, it) => sum + it.cost, 0);
    (portion.length === 0 || cost <= limit ? portion : left).push(...group);
  }
  return { portion: [...new Set(portion)], left };
}
