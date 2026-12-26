import type { Direction, Id } from '@/domain';

const at = (blockId: Id | undefined) => (blockId ? `#${encodeURIComponent(blockId)}` : '');

/** Every internal URL is built here. Paths are stable: they contain ids, never titles. */
export const routes = {
  knowledge: '/knowledge',
  /** With a block, the address of a passage in the text. */
  concept: (id: Id, blockId?: Id) => `/concepts/${id}${at(blockId)}`,
  questions: '/questions',
  question: (id: Id, blockId?: Id) => `/questions/${id}${at(blockId)}`,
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
  settings: (section: SettingsSection = 'appearance') => `/settings/${section}`,
  template: (id: Id) => `/settings/templates/${id}`,
} as const;

const FIRST_PARTS = new Set(
  Object.values(routes).map(
    (route) =>
      (typeof route === 'string'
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
