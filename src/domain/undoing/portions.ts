import type { Id } from '../entities';

/** What is known about something that a job has changed, before it is read. */
export interface NotedThing {
  /** The kind of record, or of content. */
  table: string;
  id: Id;
  isCreated: boolean;
  /** Something that was created can return as well, when somebody has worked on it before it was deleted. */
  isDeleted: boolean;
  /** Of a result of practice: the concept that was practiced. */
  conceptId?: Id | null;
  /** How much work it is to take it back. */
  cost: number;
}

const ORDER = [
  // What was deleted returns before what refers to it, so whatever is taken back finds everything that it needs.
  'documents',
  'drawings',
  'folders',
  'fields',
  'choices',
  'relationshipTypes',
  'topics',
  'concepts',
  // Nothing needs them, and they can be in the way of those that they have replaced.
  'new relationships',
  // One that returns may be the same as another one is now, but not as that was before.
  'changed relationships',
  'relationships',
  'others',
  // What was created goes after what needs it, because only then it is certain whether something still does.
  'new others',
  'new concepts',
  'new topics',
  'new relationshipTypes',
  'new choices',
  'new fields',
  'new folders',
];

/** Folders and topics can be in each other. */
const AT_ONCE = ['folders', 'new folders', 'topics', 'new topics'];

const isNew = ({ isCreated, isDeleted }: NotedThing) => isCreated && !isDeleted;

/**
 * The part of a job that is taken back next, when all of it would be too much at once, and what is `left` for later. Of
 * `things`, those that were changed last come first. Everything fits together after each part.
 */
export function nextPortion<T extends NotedThing>(
  things: readonly T[],
  limit: number,
): { portion: T[]; left: T[] } {
  const newConcepts = new Set(
    things.flatMap((it) => (it.table === 'concepts' && isNew(it) ? it.id : [])),
  );
  const turnOf = (it: T): string => {
    // A concept has a summary of its results.
    if (it.conceptId) return newConcepts.has(it.conceptId) ? 'new concepts' : 'concepts';
    if (isNew(it)) return ORDER.includes(`new ${it.table}`) ? `new ${it.table}` : 'new others';
    if (!it.isDeleted && ORDER.includes(`changed ${it.table}`)) return `changed ${it.table}`;
    return ORDER.includes(it.table) ? it.table : 'others';
  };
  const turns = Map.groupBy(things, turnOf);
  const groups = ORDER.flatMap((turn) => {
    const some = turns.get(turn) ?? [];
    if (AT_ONCE.includes(turn)) return [some];
    return [...Map.groupBy(some, (it) => it.conceptId ?? it.id).values()];
  });

  const portion: T[] = [];
  const left: T[] = [];
  let cost = 0;
  for (const group of groups) {
    cost += group.reduce((sum, it) => sum + it.cost, 0);
    (portion.length === 0 || cost <= limit ? portion : left).push(...group);
  }
  return { portion, left };
}
