import { listPage, type Page, type PageRequest } from '../shared/pages';
import { toView, type ViewAnswer } from './schema';

export const listViews = (db: D1Database, page: PageRequest): Promise<Page<ViewAnswer>> =>
  listPage(db, {
    ...page,
    table: 'savedViews',
    order: 't.scope, t.sort_order, t.id',
    convert: toView,
  });
