import type { Id } from '../entities';

/** What is known about something that a job has changed, before it is read. */
export interface NotedThing {
  /** The kind of record, or of content. */
  table: string;
  id: Id;
  isCreated: boolean;
  /** Something that was created can return as well, when somebody has worked on it before it was deleted. */
  isDeleted: boolean;
  /** Of practice: what was practiced, which is a question, or a concept in Tech. */
  questionId?: Id | null;
  /** Of a topic, all that it has had while the job was working. They need it, and it needs them. */
  fundamentalConceptIds?: readonly Id[];
  /** How much work it is to take it back. */
  cost: number;
}

const ORDER = [
  // What was deleted returns before what refers to it, so whatever is taken back finds everything that it needs.
  'documents',
  'drawings',
  'subpages',
  'folders',
  'fields',
  'choices',
  'relationshipTypes',
  'topics',
  'concepts',
  // They get their fundamental concepts back.
  'changed topics',
  // Nothing needs them, and they can be in the way of those that they have replaced.
  'new relationships',
  'new boardNodes',
  // One that returns may be the same as another one is now, but not as that was before.
  'changed relationships',
  'relationships',
  'boards',
  'boardFrames',
  'boardNodes',
  'questions',
  'others',
  // What was created goes after what needs it, because only then it is certain whether something still does.
  'new others',
  'new questions',
  'new boardFrames',
  'new boards',
  'new concepts',
  'new topics and concepts',
  'new topics',
  'new relationshipTypes',
  'new choices',
  'new fields',
  'new folders',
  'new subpages',
];

/** Subpages, folders and topics can be in each other, and a topic and its fundamental concepts need each other. */
const AT_ONCE = [
  'subpages',
  'new subpages',
  'folders',
  'new folders',
  'topics',
  'new topics',
  'new topics and concepts',
];

const isNew = ({ isCreated, isDeleted }: NotedThing) => isCreated && !isDeleted;

/**
 * The part of a job that is taken back next, when all of it would be too much at once, and what is `left` for later. Of
 * `things`, those that were changed last come first. Everything fits together after each part.
 */
export function nextPortion<T extends NotedThing>(
  things: readonly T[],
  limit: number,
): { portion: T[]; left: T[] } {
  const created = things.filter(isNew);
  const practiced = new Set(
    created.flatMap((it) => (it.table === 'questions' || it.table === 'concepts' ? it.id : [])),
  );
  const fundamentals = new Set(created.flatMap((it) => it.fundamentalConceptIds ?? []));
  const turnOf = (it: T): string => {
    if (it.questionId) {
      const owner = it.table === 'practiceResults' ? 'concepts' : 'questions';
      return practiced.has(it.questionId) ? `new ${owner}` : owner;
    }
    if (isNew(it)) {
      if (fundamentals.has(it.id) || it.fundamentalConceptIds?.length) {
        return 'new topics and concepts';
      }
      return ORDER.includes(`new ${it.table}`) ? `new ${it.table}` : 'new others';
    }
    if (!it.isDeleted && ORDER.includes(`changed ${it.table}`)) return `changed ${it.table}`;
    return ORDER.includes(it.table) ? it.table : 'others';
  };
  const turns = Map.groupBy(things, turnOf);
  // A subpage cannot return into another one as long as a new one is in it, but what is in it may have to.
  const [subpages = [], newSubpages] = [turns.get('subpages'), turns.get('new subpages')];
  if (newSubpages) {
    const changed = subpages.filter(({ isDeleted }) => !isDeleted);
    newSubpages.push(...changed);
    if (changed.length === subpages.length) turns.delete('subpages');
  }
  const groups = ORDER.flatMap((turn) => {
    const some = turns.get(turn) ?? [];
    if (AT_ONCE.includes(turn)) return [some];
    // A question and a concept have numbers about their practice.
    return [...Map.groupBy(some, (it) => it.questionId ?? it.id).values()];
  });

  const portion: T[] = [];
  const left: T[] = [];
  let cost = 0;
  for (const group of groups) {
    cost += group.reduce((sum, it) => sum + it.cost, 0);
    (portion.length === 0 || cost <= limit ? portion : left).push(...group);
  }
  return { portion: [...new Set(portion)], left };
}
