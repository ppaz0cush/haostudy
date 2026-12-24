import type { Direction, Id } from '@/domain';

/** Every internal URL is built here. Paths are stable: they contain ids, never titles. */
export const routes = {
  knowledge: '/knowledge',
  concept: (id: Id) => `/concepts/${id}`,
  questions: '/questions',
  question: (id: Id) => `/questions/${id}`,
  boards: '/boards',
  board: (id: Id, focusConceptId?: Id) =>
    `/boards/${id}${focusConceptId ? `?focus=${focusConceptId}` : ''}`,
  explore: (conceptId: Id, options: ExploreOptions = {}) => {
    const query = new URLSearchParams();
    if (options.depth) query.set('depth', String(options.depth));
    if (options.direction && options.direction !== 'any') query.set('direction', options.direction);
    if (options.typeIds?.length) query.set('types', options.typeIds.join('.'));
    if (options.fromBoardId) query.set('from', options.fromBoardId);
    return `/explore/${conceptId}${query.size > 0 ? `?${query}` : ''}`;
  },
  topic: (id: Id, tab: TopicTab = 'fundamentals') => `/topics/${id}/${tab}`,
  revision: '/revision',
  practice: '/revision/practice',
  settings: (section: SettingsSection = 'appearance') => `/settings/${section}`,
} as const;

export interface ExploreOptions {
  depth?: number;
  direction?: Direction;
  /** Follow only these kinds of connection. */
  typeIds?: readonly Id[];
  /** The board to offer as the way back. */
  fromBoardId?: Id;
}

export const TOPIC_TABS = ['fundamentals', 'graph', 'questions', 'concepts'] as const;
export type TopicTab = (typeof TOPIC_TABS)[number];

export const SETTINGS_SECTIONS = [
  'appearance',
  'topics',
  'relationships',
  'data',
  'shortcuts',
  'developer',
] as const;
export type SettingsSection = (typeof SETTINGS_SECTIONS)[number];
