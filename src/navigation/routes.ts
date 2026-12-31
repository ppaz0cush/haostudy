import type { Direction, Id, Subpage } from '@/domain';

/** A passage in a text, and a box in the layer of a diagram that it names. */
const at = (blockId?: Id, boxId?: string) =>
  `${boxId ? `?box=${encodeURIComponent(boxId)}` : ''}${blockId ? `#${encodeURIComponent(blockId)}` : ''}`;

/** Which page has these records. */
const MAIN = {
  concepts: '/knowledge',
  questions: '/questions',
  boards: '/boards',
} as const;

/** Every internal URL is built here. Paths are stable: they contain ids, never titles. */
export const routes = {
  knowledge: '/knowledge',
  /** A page that the user has put into Knowledge, Questions or Boards. */
  subpage: ({ scope, id }: Pick<Subpage, 'scope' | 'id'>) => `${MAIN[scope]}/pages/${id}`,
  /** With a block, the address of a passage in the text. */
  concept: (id: Id, blockId?: Id, boxId?: string) => `/concepts/${id}${at(blockId, boxId)}`,
  questions: '/questions',
  question: (id: Id, blockId?: Id, boxId?: string) => `/questions/${id}${at(blockId, boxId)}`,
  attempt: (questionId: Id, id: Id) => `/questions/${questionId}/attempts/${id}`,
  boards: '/boards',
  board: (id: Id, focusConceptId?: Id) =>
    `/boards/${id}${focusConceptId ? `?focus=${focusConceptId}` : ''}`,
  /** From a concept or a question. */
  explore: (centerId: Id, options: ExploreOptions = {}) => {
    const query = new URLSearchParams();
    if (options.depth) query.set('depth', String(options.depth));
    if (options.direction && options.direction !== 'any') query.set('direction', options.direction);
    if (options.typeIds?.length) query.set('types', options.typeIds.join('.'));
    for (const label of options.labels ?? []) query.append('label', label);
    if (options.fromBoardId) query.set('from', options.fromBoardId);
    return `/explore/${centerId}${query.size > 0 ? `?${query}` : ''}`;
  },
  topic: (id: Id, tab: TopicTab = 'fundamentals') => `/topics/${id}/${tab}`,
  revision: '/revision',
  practice: '/revision/practice',
  trash: '/trash',
  /** What AIs have done: all of it, or what this one has done, or what has changed this. */
  aiActivity: ({ actor, record }: { actor?: string; record?: Id } = {}) => {
    const query = new URLSearchParams();
    if (actor) query.set('actor', actor);
    if (record) query.set('record', record);
    return `/ai-activity${query.size > 0 ? `?${query}` : ''}`;
  },
  aiJob: (id: Id) => `/ai-activity/${id}`,
  settings: (section: SettingsSection = 'appearance') => `/settings/${section}`,
  template: (id: Id, blockId?: Id, boxId?: string) => `/templates/${id}${at(blockId, boxId)}`,
} as const;

const FIRST_PARTS = new Set(
  Object.entries(routes).flatMap(([name, route]) =>
    // Its pages are below the main ones.
    name === 'subpage'
      ? []
      : (typeof route === 'string'
          ? route
          : (route as (id: SettingsSection) => string)('appearance')
        ).split('/')[1],
  ),
);

/** Whether an address that somebody else has written, such as an AI assistant, belongs to a page of the app. */
export const isPage = (path: string): boolean => FIRST_PARTS.has(path.split('/')[1]);

export interface ExploreOptions {
  depth?: number;
  direction?: Direction;
  /** Follow only these kinds of connection. */
  typeIds?: readonly Id[];
  /** And those with these labels, which the user has written himself. */
  labels?: readonly string[];
  /** The board to offer as the way back. */
  fromBoardId?: Id;
}

export const TOPIC_TABS = ['fundamentals', 'graph', 'questions', 'concepts'] as const;
export type TopicTab = (typeof TOPIC_TABS)[number];

export type SettingsSection =
  | 'appearance'
  | 'topics'
  | 'templates'
  | 'relationships'
  | 'data'
  | 'updates'
  | 'account'
  | 'ai'
  | 'shortcuts'
  | 'developer';
