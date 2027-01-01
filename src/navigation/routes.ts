import type { Direction, Id } from '@/domain';

/** What is shown together with a passage of a page. */
export interface PassageView {
  /** One of its drawings, on the full screen. */
  drawingId?: Id | undefined;
}

/** A passage on a page. */
function at(blockId?: Id, { drawingId }: PassageView = {}): string {
  const query = new URLSearchParams();
  if (drawingId) query.set('drawing', drawingId);
  return `${query.size > 0 ? `?${query}` : ''}${blockId ? `#${encodeURIComponent(blockId)}` : ''}`;
}

/** Every internal URL is built here. Paths are stable: they contain ids, never titles. */
export const routes = {
  /** The folder that was open last. */
  start: '/',
  /** With a table view, the folder opens with that one. */
  folder: (id: Id, viewId?: Id) =>
    `/folders/${id}${viewId ? `?${new URLSearchParams({ view: viewId })}` : ''}`,
  /** In Tech: what is being practiced. */
  practice: '/practice',
  /** With a block, the address of a passage on its page. */
  concept: (id: Id, blockId?: Id, view?: PassageView) => `/concepts/${id}${at(blockId, view)}`,
  /** From a concept. */
  explore: (centerId: Id, options: ExploreOptions = {}) => {
    const query = new URLSearchParams();
    if (options.depth) query.set('depth', String(options.depth));
    if (options.direction && options.direction !== 'any') query.set('direction', options.direction);
    if (options.typeIds?.length) query.set('types', options.typeIds.join('.'));
    for (const label of options.labels ?? []) query.append('label', label);
    return `/explore/${centerId}${query.size > 0 ? `?${query}` : ''}`;
  },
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
} as const;

const FIRST_PARTS = new Set(
  Object.entries(routes).flatMap(([name, route]) =>
    // An address without a page is none.
    name === 'start'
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
}

export type SettingsSection =
  | 'how-it-works'
  | 'appearance'
  | 'topics'
  | 'fields'
  | 'relationships'
  | 'data'
  | 'ai'
  | 'account'
  | 'shortcuts';
