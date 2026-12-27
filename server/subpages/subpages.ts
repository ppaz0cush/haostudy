import { createSubpage, deleteSubpage, moveSubpage, updateSubpage, type Id } from '@/domain';
import { ApiError } from '../http/errors';
import { removeRecord, type Deletion, type Removal } from '../shared/deletion';
import { edit, editRecord, type Editor } from '../shared/edit';
import { listPage, type Page, type PageRequest } from '../shared/pages';
import { readRecord } from '../shared/read';
import { requireRecord, requireReferences } from '../shared/references';
import { all, CURRENT_WORKSPACE, isOneOf, select, type Condition } from '../shared/selection';
import type { RecordStep, Step } from '../shared/steps';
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

export const newSubpage = ({
  name,
  of: scope,
  parentId = null,
  order,
}: NewSubpage): Step<SubpageAnswer> => ({
  load: [all('subpages')],
  change: (copy) => {
    requireReferences(copy, 'subpages', 'body.parentId', parentId ? [parentId] : []);
    const subpage = createSubpage(copy, { name, scope, parentId });
    if (!subpage) throw wrongPlace();
    if (order !== undefined) updateSubpage(copy, subpage.id, { order });
    return toSubpage(copy.found('subpages', subpage.id));
  },
});

export const addSubpage = (editor: Editor, draft: NewSubpage): Promise<SubpageAnswer> =>
  edit(editor, newSubpage(draft));

export const subpageChange = (
  id: Id,
  { parentId, ...change }: SubpageChange,
): RecordStep<'subpages', SubpageAnswer> => ({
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

export const changeSubpage = (
  editor: Editor,
  id: Id,
  change: SubpageChange,
): Promise<SubpageAnswer> => editRecord(editor, subpageChange(id, change));

/** The rows of a list that name one of these subpages, or one in them. */
const isOn = (table: string, owner: string, ids: readonly Id[]): Condition => {
  const [self, parent] = [isOneOf('s.id', ids), isOneOf('s.parent_id', ids)];
  return {
    sql: `t.id IN (SELECT l.${owner} FROM ${table} l WHERE l.workspace_id = ${CURRENT_WORKSPACE} AND l.subpage_id IN
      (SELECT s.id FROM subpages s WHERE s.workspace_id = ${CURRENT_WORKSPACE} AND (${self.sql} OR ${parent.sql})))`,
    values: [...self.values, ...parent.values],
  };
};

/** What is on them stays; the subpages in them and their views do not. */
export const removalOfSubpages = (ids: readonly Id[]): Removal => ({
  load: [
    all('subpages'),
    select('concepts', isOn('concept_subpages', 'concept_id', ids)),
    select('questions', isOn('question_subpages', 'question_id', ids)),
    select('boards', isOn('board_subpages', 'board_id', ids)),
    select('savedViews', isOn('saved_view_subpages', 'view_id', ids)),
  ],
  change: (copy) => ids.forEach((id) => deleteSubpage(copy, id)),
});

export const removeSubpage = (editor: Editor, id: Id): Promise<Deletion> =>
  removeRecord(editor, 'subpages', id, removalOfSubpages([id]));
