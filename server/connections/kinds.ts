import {
  createRelationshipType,
  deleteRelationshipType,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  updateRelationshipType,
  type Id,
} from '@/domain';
import { ApiError } from '../http/errors';
import { removeRecord, type Deletion, type Removal } from '../shared/deletion';
import { edit, editRecord, type Editor } from '../shared/edit';
import { listPage, type Page, type PageRequest } from '../shared/pages';
import { readRecord } from '../shared/read';
import { all, CURRENT_WORKSPACE, isOneOf, select } from '../shared/selection';
import type { RecordStep, Step } from '../shared/steps';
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

export const newKind = (draft: NewKind): Step<KindAnswer> => ({
  load: [all('relationshipTypes')],
  change: (copy) => toKind(copy.found('relationshipTypes', createRelationshipType(copy, draft).id)),
});

export const addKind = (editor: Editor, draft: NewKind): Promise<KindAnswer> =>
  edit(editor, newKind(draft));

export const kindChange = (
  id: Id,
  change: KindChange,
): RecordStep<'relationshipTypes', KindAnswer> => ({
  table: 'relationshipTypes',
  id,
  change: (copy, kind) => {
    const patch = differing(kind, change);
    if (patch) updateRelationshipType(copy, id, patch);
    return toKind(copy.found('relationshipTypes', id));
  },
});

export const changeKind = (editor: Editor, id: Id, change: KindChange): Promise<KindAnswer> =>
  editRecord(editor, kindChange(id, change));

/** Their connections stay and become "related to", so everything between the same concepts is looked at. */
export const removalOfKinds = (ids: readonly Id[]): Removal => {
  const isOfKind = isOneOf('r.type_id', ids);
  const pairs = `FROM relationships r WHERE r.workspace_id = ${CURRENT_WORKSPACE} AND ${isOfKind.sql}`;
  return {
    load: [
      select('relationships', {
        sql: `(t.source_id, t.target_id) IN (SELECT r.source_id, r.target_id ${pairs}
              UNION SELECT r.target_id, r.source_id ${pairs})`,
        values: [...isOfKind.values, ...isOfKind.values],
      }),
      select('boards', {
        sql: `t.id IN (SELECT h.board_id FROM board_hidden_relationships h
              WHERE h.workspace_id = t.workspace_id AND h.relationship_id IN (SELECT r.id ${pairs}))`,
        values: isOfKind.values,
      }),
    ],
    change: (copy) => {
      if (ids.includes(FALLBACK_RELATIONSHIP_TYPE_ID)) {
        throw new ApiError(
          'bad_request',
          `The kind "${FALLBACK_RELATIONSHIP_TYPE_ID}" has to exist, because connections get it when theirs is deleted`,
        );
      }
      ids.forEach((id) => deleteRelationshipType(copy, id));
    },
  };
};

export const removeKind = (editor: Editor, id: Id): Promise<Deletion> =>
  removeRecord(editor, 'relationshipTypes', id, removalOfKinds([id]));
