import { NO_ARTICLE_FILTER, type ArticleFilter, type DateFilter, type Id } from '@/domain';
import { createOwnTableViewStore, storeForEach } from '@/features/table-views';
import { z } from '@/shared/lib/persisted-store';

/** The kind that pages and views of the Wiki have in the trial. It has no concepts, so nothing else uses it there. */
export const SCOPE = 'concepts';

const date: z.ZodType<DateFilter> = z.union([
  z.object({ type: z.literal('any') }),
  z.object({ type: z.literal('last'), days: z.number() }),
  z.object({ type: z.literal('between'), from: z.string().nullable(), to: z.string().nullable() }),
]);

const createStore = (subpageId?: Id) =>
  createOwnTableViewStore<ArticleFilter>(SCOPE, {
    name: 'wikis',
    ...(subpageId && { subpageId }),
    filter: NO_ARTICLE_FILTER,
    checks: { text: z.string(), topicIds: z.array(z.string()), created: date, modified: date },
    layout: {
      display: 'table',
      sorting: [{ id: 'modified', desc: true }],
      hiddenColumns: subpageId ? ['subpages'] : [],
      columnOrder: [],
      columnWidths: {},
      groupBy: null,
    },
  });

export const articleTableView = createStore();
/** What is on a page in the Wiki. */
export const subpageArticleTableView = storeForEach(createStore);
