import {
  createRelationshipType,
  deleteRelationshipType,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  updateRelationshipType,
  type Id,
  type Space,
} from '@/domain';
import { ApiError } from '../http/errors';
import { removeRecord, type Deletion, type Removal } from '../shared/deletion';
import { edit, editRecord, type Editor } from '../shared/edit';
import { listPage, type Page, type PageRequest } from '../shared/pages';
import { readRecord } from '../shared/read';
import { all } from '../shared/selection';
import type { RecordStep, Step } from '../shared/steps';
import { differing, type WorkingCopy } from '../shared/working-copy';
import { spaceOf, type WorkspaceRow } from '../workspaces/workspaces';
import { linesBeside } from './beside';
import { isCalled } from './names';
import {
  toLineKind,
  type LineKindAnswer,
  type LineKindChange,
  type LineKindDetail,
  type NewLineKind,
} from './schema';

/* Tech and Life have the same kinds. `saveChanges` takes every change to the other one, so nobody has to think of it here (docs/decisions/0026-shared-kinds.md). */

export const listLineKinds = (db: D1Database, page: PageRequest): Promise<Page<LineKindAnswer>> =>
  listPage(db, {
    ...page,
    table: 'relationshipTypes',
    order: 't.sort_order, t.id',
    convert: toLineKind,
  });

export async function getLineKind(db: D1Database, id: Id): Promise<LineKindDetail> {
  const [kind, lineCounts] = await Promise.all([
    readRecord(db, 'relationshipTypes', id),
    countLines(db, id),
  ]);
  return { ...toLineKind(kind), lineCounts };
}

const LINES_IN_EACH = `
  SELECT w.status, (SELECT count(*) FROM relationships r WHERE r.workspace_id = w.id AND r.type_id = ?1) AS number
  FROM workspaces w WHERE w.status LIKE '%current%'`;

/** In both workspaces, because both have the same kinds. */
async function countLines(db: D1Database, kindId: Id): Promise<Record<Space, number>> {
  const { results } = await db
    .prepare(LINES_IN_EACH)
    .bind(kindId)
    .all<Pick<WorkspaceRow, 'status'> & { number: number }>();
  const counts = { tech: 0, life: 0 };
  for (const row of results) counts[spaceOf(row)] = row.number;
  return counts;
}

/** Whoever chooses one by its name has to get the right one. */
function requireNewName(copy: WorkingCopy, name: string, own?: Id): void {
  const same = copy
    .list('relationshipTypes')
    .find((kind) => kind.id !== own && isCalled(kind, name));
  if (!same) return;
  throw new ApiError(
    'inconsistent',
    `body.name: there is a kind of line "${same.name}" already (${same.id}). Use that one`,
  );
}

export const newLineKind = (draft: NewLineKind): Step<LineKindAnswer> => ({
  load: [all('relationshipTypes')],
  change: (copy) => {
    requireNewName(copy, draft.name);
    return toLineKind(copy.found('relationshipTypes', createRelationshipType(copy, draft).id));
  },
});

export const addLineKind = (editor: Editor, draft: NewLineKind): Promise<LineKindAnswer> =>
  edit(editor, newLineKind(draft));

export const lineKindChange = (
  id: Id,
  change: LineKindChange,
): RecordStep<'relationshipTypes', LineKindAnswer> => ({
  table: 'relationshipTypes',
  id,
  load: [all('relationshipTypes')],
  change: (copy, kind) => {
    if (change.name !== undefined) requireNewName(copy, change.name, id);
    const patch = differing(kind, change);
    if (patch) updateRelationshipType(copy, id, patch);
    return toLineKind(copy.found('relationshipTypes', id));
  },
});

export const changeLineKind = (
  editor: Editor,
  id: Id,
  change: LineKindChange,
): Promise<LineKindAnswer> => editRecord(editor, lineKindChange(id, change));

/** Their lines stay and become "related to", in both workspaces. */
export const removalOfLineKinds = (ids: readonly Id[]): Removal => ({
  load: [linesBeside(ids)],
  change: (copy) => {
    if (ids.includes(FALLBACK_RELATIONSHIP_TYPE_ID)) {
      throw new ApiError(
        'bad_request',
        `The kind "${FALLBACK_RELATIONSHIP_TYPE_ID}" has to exist, because lines get it when theirs is deleted`,
      );
    }
    for (const id of ids) deleteRelationshipType(copy, id);
  },
});

export const removeLineKind = (editor: Editor, id: Id): Promise<Deletion> =>
  removeRecord(editor, 'relationshipTypes', id, removalOfLineKinds([id]));
