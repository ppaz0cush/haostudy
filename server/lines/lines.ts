import { createRelationship, deleteRelationships, updateRelationship, type Id } from '@/domain';
import { ApiError } from '../http/errors';
import { removeRecord, type Deletion, type Removal } from '../shared/deletion';
import { edit, editRecord, type Editor } from '../shared/edit';
import { hasOneOf } from '../shared/fields';
import { listPage, type Page } from '../shared/pages';
import { read } from '../shared/read';
import { notFound, requireReferences } from '../shared/references';
import {
  all,
  allOf,
  belongsTo,
  CURRENT_WORKSPACE,
  type Condition,
  isOneOf,
  select,
  type Selection,
  type Subquery,
  withIds,
} from '../shared/selection';
import type { RecordStep, Step } from '../shared/steps';
import { differing, type WorkingCopy } from '../shared/working-copy';
import { findKind } from './names';
import {
  ENDS,
  toLine,
  type LineAnswer,
  type LineChange,
  type LineFilter,
  type NewLine,
} from './schema';

/** Lines that begin or end at one of these concepts. */
export const touches = (conceptIds: readonly Id[]): Condition =>
  belongsTo(conceptIds, 'relationships_by_source', 'relationships_by_target');

/** Lines that begin and end at one of these concepts. */
export const isBetween = (conceptIds: readonly Id[] | Subquery): Condition =>
  allOf([belongsTo(conceptIds, 'relationships_by_source'), isOneOf('t.target_id', conceptIds)]);

export async function listLines(
  db: D1Database,
  { conceptIds, kindIds, ...page }: LineFilter,
): Promise<Page<LineAnswer>> {
  const { kinds } = await read(db, { kinds: all('relationshipTypes') });
  const known = kinds.map(({ value }) => value);
  return listPage(db, {
    ...page,
    table: 'relationships',
    conditions: [...(conceptIds ? [touches(conceptIds)] : []), ...hasOneOf('t.type_id', kindIds)],
    order: 't.created_at DESC, t.id',
    also: ENDS,
    convert: (found) => toLine(found, known),
  });
}

export async function getLine(db: D1Database, id: Id): Promise<LineAnswer> {
  const { found, kinds } = await read(db, {
    found: { ...withIds('relationships', [id]), also: ENDS },
    kinds: all('relationshipTypes'),
  });
  if (!found[0]) throw notFound('relationships', id);
  return toLine(
    found[0],
    kinds.map(({ value }) => value),
  );
}

function answerFrom(copy: WorkingCopy, id: Id): LineAnswer {
  const found = copy.found('relationships', id);
  const titleOf = (conceptId: Id) => copy.get('concepts', conceptId)?.title ?? '';
  const also = { source: titleOf(found.value.sourceId), target: titleOf(found.value.targetId) };
  return toLine({ ...found, also }, copy.list('relationshipTypes'));
}

/** Everything that `newLine` looks at, for any number of lines between these concepts. */
export const loadToConnect = (conceptIds: readonly Id[]): Selection[] => [
  withIds('concepts', conceptIds),
  all('relationshipTypes'),
  select('relationships', isBetween(conceptIds)),
];

/**
 * When there is a line already that says the same, that is the answer. It gets the words and the note if it has none, as in the app, and what stands there is never replaced.
 */
export const newLine = ({
  sourceId,
  targetId,
  kindId,
  directed,
  label = '',
  note = '',
}: NewLine): Step<LineAnswer> => ({
  load: loadToConnect([sourceId, targetId]),
  change: (copy) => {
    if (sourceId === targetId) {
      throw new ApiError('bad_request', 'body.targetId: a concept has no line to itself');
    }
    requireReferences(copy, 'concepts', 'body.sourceId', [sourceId]);
    requireReferences(copy, 'concepts', 'body.targetId', [targetId]);
    const line = createRelationship(copy, {
      sourceId,
      targetId,
      label,
      note,
      ...(kindId !== undefined && { typeId: findKind(copy, kindId, 'body.kindId').id }),
      ...(directed !== undefined && { directed }),
    });
    if (!line) throw new Error('Both concepts exist, so there has to be a line');
    const missing = differing(line, { label: line.label || label, note: line.note || note });
    if (missing) updateRelationship(copy, line.id, missing);
    return answerFrom(copy, line.id);
  },
});

export const addLine = (editor: Editor, draft: NewLine): Promise<LineAnswer> =>
  edit(editor, newLine(draft));

const endsOf = (id: Id): Subquery => {
  const line = `FROM relationships r WHERE r.workspace_id = ${CURRENT_WORKSPACE} AND r.id = ?`;
  return {
    select: `SELECT r.source_id ${line} UNION SELECT r.target_id ${line}`,
    values: [id, id],
  };
};

/** When another line says the same afterwards, the two become one, and that is the answer. */
export const lineChange = (
  id: Id,
  { kindId, directed, label, note, reverse }: LineChange,
): RecordStep<'relationships', LineAnswer> => ({
  table: 'relationships',
  id,
  load: [
    select('relationships', isBetween(endsOf(id))),
    all('relationshipTypes'),
    select('concepts', isOneOf('t.id', endsOf(id))),
  ],
  change: (copy, line) => {
    const kind = kindId === undefined ? undefined : findKind(copy, kindId, 'body.kindId');
    const isOtherKind = kind !== undefined && kind.id !== line.typeId;
    const patch = differing(line, {
      label,
      note,
      typeId: kind?.id,
      // As in the app, another kind brings its direction along.
      directed: directed ?? (isOtherKind ? kind.directed : undefined),
      ...(reverse && { sourceId: line.targetId, targetId: line.sourceId }),
    });
    return answerFrom(copy, patch ? updateRelationship(copy, id, patch) : id);
  },
});

export const changeLine = (editor: Editor, id: Id, change: LineChange): Promise<LineAnswer> =>
  editRecord(editor, lineChange(id, change));

export const removalOfLines = (ids: readonly Id[]): Removal => ({
  load: [],
  change: (copy) => deleteRelationships(copy, ids),
});

export const removeLine = (editor: Editor, id: Id): Promise<Deletion> =>
  removeRecord(editor, 'relationships', id, removalOfLines([id]));
