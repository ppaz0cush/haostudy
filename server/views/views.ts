import {
  createSavedView,
  deleteSavedView,
  ensureFirstView,
  plainView,
  rulesIn,
  updateSavedView,
  viewsOf,
  type Id,
  type SavedView,
} from '@/domain';
import { ApiError } from '../http/errors';
import { removeRecord, type Deletion, type Removal } from '../shared/deletion';
import { edit, editRecord, type Editor } from '../shared/edit';
import { listPage, type Page, type PageRequest } from '../shared/pages';
import { readRecord } from '../shared/read';
import { requireRecord, requireReferences, requireSubpages } from '../shared/references';
import { all, withIds, type Selection } from '../shared/selection';
import type { RecordStep, Step } from '../shared/steps';
import { differing, type WorkingCopy } from '../shared/working-copy';
import { toView, type NewView, type ViewAnswer, type ViewChange } from './schema';
import { changeTable } from './tables';

export const listViews = (db: D1Database, page: PageRequest): Promise<Page<ViewAnswer>> =>
  listPage(db, {
    ...page,
    table: 'savedViews',
    order: 't.scope, t.sort_order, t.id',
    convert: toView,
  });

export const getView = async (db: D1Database, id: Id): Promise<ViewAnswer> =>
  toView(await readRecord(db, 'savedViews', id));

/** The topics and concepts that a filter asks for, also those in its conditions. */
function linksIn(filter: ViewChange['filter']) {
  const asked = (field: string) =>
    rulesIn(filter?.advanced).flatMap((rule) =>
      rule.field === field ? rule.value.map(String) : [],
    );
  return {
    topics: [...(filter?.topicIds ?? []), ...asked('topics')],
    concepts: [...(filter?.conceptIds ?? []), ...asked('concepts')],
  };
}

const linked = (filter: ViewChange['filter']): Selection[] => {
  const { topics, concepts } = linksIn(filter);
  return [withIds('topics', topics), withIds('concepts', concepts)];
};

function requireLinks(copy: WorkingCopy, filter: ViewChange['filter']): void {
  const { topics, concepts } = linksIn(filter);
  requireReferences(copy, 'topics', 'body.filter', topics);
  requireReferences(copy, 'concepts', 'body.filter', concepts);
}

function change(copy: WorkingCopy, view: SavedView, wanted: ViewChange): ViewAnswer {
  const { name, order, ...table } = wanted;
  requireLinks(copy, table.filter);
  const patch = differing<object, object>(view, { name, order, ...changeTable(view, table) });
  if (patch) updateSavedView(copy, view.id, patch);
  return toView(copy.found('savedViews', view.id));
}

export const newView = ({ name, of, subpageId, ...wanted }: NewView): Step<ViewAnswer> => ({
  load: [
    all('savedViews'),
    withIds('subpages', subpageId ? [subpageId] : []),
    ...linked(wanted.filter),
  ],
  change: (copy) => {
    requireSubpages(copy, of, subpageId ? [subpageId] : [], 'body.subpageId');
    const first = ensureFirstView(copy, of, subpageId ?? null);
    // The user sees the first one already, so whoever saves one with its name means that one.
    const view =
      first?.name === name ? first : createSavedView(copy, plainView(of, subpageId ?? null, name));
    return change(copy, view, wanted);
  },
});

export const addView = (editor: Editor, draft: NewView): Promise<ViewAnswer> =>
  edit(editor, newView(draft));

export const viewChange = (id: Id, wanted: ViewChange): RecordStep<'savedViews', ViewAnswer> => ({
  table: 'savedViews',
  id,
  load: linked(wanted.filter),
  change: (copy, view) => change(copy, view, wanted),
});

export const changeView = (editor: Editor, id: Id, wanted: ViewChange): Promise<ViewAnswer> =>
  editRecord(editor, viewChange(id, wanted));

/** A page always keeps a view, because the app has to show something there. */
export const removalOfViews = (ids: readonly Id[]): Removal => ({
  load: [all('savedViews')],
  change: (copy) => {
    const gone = ids.map((id) => requireRecord(copy, 'savedViews', id));
    gone.forEach(({ id }) => deleteSavedView(copy, id));
    for (const { scope, subpageIds, name } of gone) {
      const pages = subpageIds.length > 0 ? subpageIds : [null];
      if (pages.every((page) => viewsOf(copy.list('savedViews'), scope, page).length > 0)) continue;
      throw new ApiError(
        'inconsistent',
        `"${name}" is the last view of its page, and each page keeps one. Change it instead, or create another one before`,
      );
    }
  },
});

export const removeView = (editor: Editor, id: Id): Promise<Deletion> =>
  removeRecord(editor, 'savedViews', id, removalOfViews([id]));
