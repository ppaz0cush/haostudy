import { NO_ARTICLE_FILTER, type ArticleFilter, type DateFilter, type Id } from '@/domain';
import type { DrawingPosition } from '@/features/drawings';
import { createPersistedStore, inParts, z } from '@/shared/lib/persisted-store';

/** The articles whose parts are shown in the sidebar. */
export const useTree = createPersistedStore<{ expanded: readonly Id[] }>('article-tree', {
  expanded: z.array(z.string()).catch([]),
});

export const setExpanded = (id: Id, isExpanded: boolean): void =>
  useTree.setState(({ expanded }) => ({
    expanded: isExpanded ? [...new Set([...expanded, id])] : expanded.filter((one) => one !== id),
  }));

/** In percent of the page. */
export const DIVIDER = { min: 20, max: 56, initial: 33 };

/** In pixels. */
export const NOTE_WIDTH = { min: 280, max: 720, defaultWidth: 400 };

export const useReader = createPersistedStore<{
  left: 'outline' | 'notes';
  divider: number;
  noteWidth: number;
  foldedSections: readonly Id[];
  /** In every article: only the headings and the chosen section, nothing around them. */
  onlySection: boolean;
  /** In every article, for texts, headings and diagrams together. */
  isEditing: boolean;
}>('article-reader', {
  left: z.enum(['outline', 'notes']).catch('outline'),
  divider: z.number().min(DIVIDER.min).max(DIVIDER.max).catch(DIVIDER.initial),
  noteWidth: z.number().min(NOTE_WIDTH.min).max(NOTE_WIDTH.max).catch(NOTE_WIDTH.defaultWidth),
  foldedSections: z.array(z.string()).catch([]),
  onlySection: z.boolean().catch(false),
  isEditing: z.boolean().catch(false),
});

export const toggleOnlySection = (): void =>
  useReader.setState(({ onlySection }) => ({ onlySection: !onlySection }));

export const setEditing = (isEditing: boolean): void => useReader.setState({ isEditing });

export const useIsEditing = (): boolean => useReader((state) => state.isEditing);

/** Each layer resumes at the position and zoom it was left at. */
export const useLayerViews = createPersistedStore<{ byLayer: Record<Id, DrawingPosition> }>(
  'layer-views',
  {
    byLayer: z
      .record(z.string(), z.object({ x: z.number(), y: z.number(), zoom: z.number() }))
      .catch({}),
  },
  { syncTabs: true },
);

const date: z.ZodType<DateFilter> = z.union([
  z.object({ type: z.literal('any') }),
  z.object({ type: z.literal('last'), days: z.number() }),
  z.object({
    type: z.literal('between'),
    from: z.string().nullable(),
    to: z.string().nullable(),
  }),
]);

export interface ArticleLayout {
  sorting: readonly { id: string; desc: boolean }[];
  hiddenColumns: readonly string[];
  columnOrder: readonly string[];
  columnWidths: Readonly<Record<string, number>>;
  groupBy: string | null;
}

export const useArticleList = createPersistedStore<{
  filter: ArticleFilter;
  layout: ArticleLayout;
}>('article-list', {
  filter: inParts<ArticleFilter>(
    { text: z.string(), topicIds: z.array(z.string()), created: date, modified: date },
    NO_ARTICLE_FILTER,
  ),
  layout: inParts<ArticleLayout>(
    {
      sorting: z.array(z.object({ id: z.string(), desc: z.boolean() })),
      hiddenColumns: z.array(z.string()),
      columnOrder: z.array(z.string()),
      columnWidths: z.record(z.string(), z.number()),
      groupBy: z.string().nullable(),
    },
    {
      sorting: [{ id: 'modified', desc: true }],
      hiddenColumns: [],
      columnOrder: [],
      columnWidths: {},
      groupBy: null,
    },
  ),
});

export const setArticleFilter = (patch: Partial<ArticleFilter>): void =>
  useArticleList.setState(({ filter }) => ({ filter: { ...filter, ...patch } }));
