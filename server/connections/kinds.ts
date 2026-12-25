import {
  createRelationshipType,
  deleteRelationshipType,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  updateRelationshipType,
  type Id,
} from '@/domain';
import { ApiError } from '../http/errors';
import { describeDeletion, type Deletion } from '../shared/deletion';
import { edit, editRecord, type Editor } from '../shared/edit';
import { listPage, type Page, type PageRequest } from '../shared/pages';
import { readRecord } from '../shared/read';
import { all, CURRENT_WORKSPACE, select } from '../shared/selection';
import { differing } from '../shared/working-copy';
import { toKind, type KindAnswer, type KindChange, type NewKind } from './schema';

export const listKinds = (db: D1Database, page: PageRequest): Promise<Page<KindAnswer>> =>
  listPage(db, {
    ...page,
    table: 'relationshipTypes',
    order: 't.sort_order, t.id',
    convert: toKind,
  });

export const getKind = async (db: D1Database, id: Id): Promise<KindAnswer> =>
  toKind(await readRecord(db, 'relationshipTypes', id));

export const addKind = (editor: Editor, draft: NewKind): Promise<KindAnswer> =>
  edit(editor, {
    load: [all('relationshipTypes')],
    change: (copy) =>
      toKind(copy.found('relationshipTypes', createRelationshipType(copy, draft).id)),
  });

export const changeKind = (editor: Editor, id: Id, change: KindChange): Promise<KindAnswer> =>
  editRecord(editor, {
    table: 'relationshipTypes',
    id,
    change: (copy, kind) => {
      const patch = differing(kind, change);
      if (patch) updateRelationshipType(copy, id, patch);
      return toKind(copy.found('relationshipTypes', id));
    },
  });

/** Its connections stay and become "related to", so everything between the same concepts is looked at. */
export async function removeKind(editor: Editor, id: Id): Promise<Deletion> {
  if (id === FALLBACK_RELATIONSHIP_TYPE_ID) {
    throw new ApiError(
      'bad_request',
      'This kind has to exist, because connections get it when theirs is deleted',
    );
  }
  const values = [id];
  const pairs = `FROM relationships r WHERE r.workspace_id = ${CURRENT_WORKSPACE} AND r.type_id = ?`;
  return editRecord(editor, {
    table: 'relationshipTypes',
    id,
    load: [
      select('relationships', {
        sql: `(t.source_id, t.target_id) IN (SELECT r.source_id, r.target_id ${pairs}
              UNION SELECT r.target_id, r.source_id ${pairs})`,
        values: [...values, ...values],
      }),
      select('boards', {
        sql: `t.id IN (SELECT h.board_id FROM board_hidden_relationships h
              WHERE h.workspace_id = t.workspace_id AND h.relationship_id IN (SELECT r.id ${pairs}))`,
        values,
      }),
    ],
    change: (copy) => {
      deleteRelationshipType(copy, id);
      return describeDeletion(copy);
    },
  });
}
