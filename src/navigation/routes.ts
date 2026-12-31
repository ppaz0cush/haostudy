import type { Direction, Id, Subpage } from '@/domain';
import { IS_WIKI } from '@/shared/config/space';

const at = (blockId: Id | undefined) => (blockId ? `#${encodeURIComponent(blockId)}` : '');

/** Which page has these records. In the trial of the Wiki, its pages have the kind of those in Knowledge. */
const MAIN = {
  concepts: IS_WIKI ? '/articles' : '/knowledge',
  questions: '/questions',
  boards: '/boards',
} as const;

/** Every internal URL is built here. Paths are stable: they contain ids, never titles. */
export const routes = {
  knowledge: '/knowledge',
  /** A page that the user has put into Knowledge, Questions or Boards. */
  subpage: ({ scope, id }: Pick<Subpage, 'scope' | 'id'>) => `${MAIN[scope]}/pages/${id}`,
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
  /** All articles of the Wiki. */
  articles: '/articles',
  article: (id: Id, { blockId, diagramId, layerId, boxId, noteId }: ArticlePlace = {}) => {
    const query = new URLSearchParams();
    if (diagramId) query.set('diagram', diagramId);
    if (layerId) query.set('layer', layerId);
    if (boxId) query.set('box', boxId);
    if (noteId) query.set('note', noteId);
    return `/articles/${id}${query.size > 0 ? `?${query}` : ''}${at(blockId)}`;
  },
  /** What a box of a diagram is about. It opens in its article, wherever the box is. */
  note: (id: Id) => `/notes/${id}`,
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
  template: (id: Id) => `/settings/templates/${id}`,
} as const;

const IN_WIKI: readonly string[] = ['articles', 'article', 'note'];
const FIRST_PARTS = new Set(
  Object.entries(routes).flatMap(([name, route]) =>
    // Its pages are below the main ones.
    name === 'subpage' || (!IS_WIKI && IN_WIKI.includes(name))
      ? []
      : (typeof route === 'string'
          ? route
          : (route as (id: SettingsSection) => string)('appearance')
        ).split('/')[1],
  ),
);

/** Whether an address that somebody else has written, such as an AI assistant, belongs to a page of the app. */
export const isPage = (path: string): boolean => FIRST_PARTS.has(path.split('/')[1]);

/** What of an article is shown. */
export interface ArticlePlace {
  blockId?: Id | undefined;
  diagramId?: Id | undefined;
  layerId?: Id | undefined;
  /** An element of the drawing, which is shown in the middle. */
  boxId?: string | undefined;
  noteId?: Id | undefined;
}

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
