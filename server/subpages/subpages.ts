import { createSubpage, deleteSubpage, moveSubpage, updateSubpage, type Id } from '@/domain';
import { ApiError } from '../http/errors';
import { describeDeletion, type Deletion } from '../shared/deletion';
import { edit, editRecord, type Editor } from '../shared/edit';
import { listPage, type Page, type PageRequest } from '../shared/pages';
import { readRecord } from '../shared/read';
import { requireRecord, requireReferences } from '../shared/references';
import { all, CURRENT_WORKSPACE, select } from '../shared/selection';
import { differing } from '../shared/working-copy';
import { toSubpage, type NewSubpage, type SubpageAnswer, type SubpageChange } from './schema';

export const listSubpages = (db: D1Database, page: PageRequest): Promise<Page<SubpageAnswer>> =>
  listPage(db, { ...page, table: 'subpages', order: 't.sort_order, t.id', convert: toSubpage });

export const getSubpage = async (db: D1Database, id: Id): Promise<SubpageAnswer> =>
  toSubpage(await readRecord(db, 'subpages', id));

const wrongPlace = () =>
  new ApiError(
    'inconsistent',
    'body.parentId: it cannot be in there. There are two levels: the parent has to be directly in the same main page, and what has others in it stays there as well',
  );

export const addSubpage = (
  editor: Editor,
  { name, of: scope, parentId = null, order }: NewSubpage,
): Promise<SubpageAnswer> =>
  edit(editor, {
    load: [all('subpages')],
    change: (copy) => {
      requireReferences(copy, 'subpages', 'body.parentId', parentId ? [parentId] : []);
      const subpage = createSubpage(copy, { name, scope, parentId });
      if (!subpage) throw wrongPlace();
      if (order !== undefined) updateSubpage(copy, subpage.id, { order });
      return toSubpage(copy.found('subpages', subpage.id));
    },
  });

export const changeSubpage = (
  editor: Editor,
  id: Id,
  { parentId, ...change }: SubpageChange,
): Promise<SubpageAnswer> =>
  editRecord(editor, {
    table: 'subpages',
    id,
    load: [all('subpages')],
    change: (copy) => {
      requireReferences(copy, 'subpages', 'body.parentId', parentId ? [parentId] : []);
      if (parentId !== undefined && !moveSubpage(copy, id, parentId)) throw wrongPlace();
      // Moving it has given it the last place there.
      const patch = differing(requireRecord(copy, 'subpages', id), change);
      if (patch) updateSubpage(copy, id, patch);
      return toSubpage(copy.found('subpages', id));
    },
  });

/** The rows of a list that name this subpage or one in it. */
const isOn = (table: string, owner: string, id: Id) => ({
  sql: `t.id IN (SELECT l.${owner} FROM ${table} l WHERE l.workspace_id = ${CURRENT_WORKSPACE} AND l.subpage_id IN
    (SELECT s.id FROM subpages s WHERE s.workspace_id = ${CURRENT_WORKSPACE} AND (s.id = ? OR s.parent_id = ?)))`,
  values: [id, id],
});

/** What is on it stays; the subpages in it and its views do not. */
export const removeSubpage = (editor: Editor, id: Id): Promise<Deletion> =>
  editRecord(editor, {
    table: 'subpages',
    id,
    load: [
      all('subpages'),
      select('concepts', isOn('concept_subpages', 'concept_id', id)),
      select('questions', isOn('question_subpages', 'question_id', id)),
      select('boards', isOn('board_subpages', 'board_id', id)),
      select('savedViews', isOn('saved_view_subpages', 'view_id', id)),
    ],
    change: (copy) => {
      deleteSubpage(copy, id);
      return describeDeletion(copy);
    },
  });
