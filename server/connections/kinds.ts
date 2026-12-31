import { createRelationshipType, updateRelationshipType, type Id } from '@/domain';
import { removeRecord, type Deletion } from '../shared/deletion';
import { edit, editRecord, type Editor } from '../shared/edit';
import { listPage, type Page, type PageRequest } from '../shared/pages';
import { readRecord } from '../shared/read';
import { all } from '../shared/selection';
import type { RecordStep, Step } from '../shared/steps';
import { differing } from '../shared/working-copy';
import { removalOfKinds } from './removal';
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

export const removeKind = (editor: Editor, id: Id): Promise<Deletion> =>
  removeRecord(editor, 'relationshipTypes', id, removalOfKinds([id]));
