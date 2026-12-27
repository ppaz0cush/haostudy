import {
  createRelationship,
  deleteRelationships,
  FALLBACK_RELATIONSHIP_TYPE_ID,
  updateRelationship,
  type Id,
} from '@/domain';
import { ApiError } from '../http/errors';
import { removeRecord, type Deletion, type Removal } from '../shared/deletion';
import { edit, editRecord, type Editor } from '../shared/edit';
import { hasOneOf } from '../shared/fields';
import { listPage, type Page, type PageRequest } from '../shared/pages';
import { read } from '../shared/read';
import { notFound, requireReferences } from '../shared/references';
import {
  all,
  allOf,
  belongsTo,
  type Condition,
  CURRENT_WORKSPACE,
  isOneOf,
  refersTo,
  select,
  type Selection,
  type Subquery,
  withIds,
} from '../shared/selection';
import type { RecordStep, Step } from '../shared/steps';
import { differing, type WorkingCopy } from '../shared/working-copy';
import {
  ENDS,
  toConnection,
  type ConnectionAnswer,
  type ConnectionChange,
  type NewConnection,
} from './schema';

/** Connections that begin or end at one of these concepts. */
export const touches = (conceptIds: readonly Id[]): Condition =>
  belongsTo(conceptIds, 'relationships_by_source', 'relationships_by_target');

/** Connections that begin and end at one of these concepts. */
export const isBetween = (conceptIds: readonly Id[] | Subquery): Condition =>
  allOf([belongsTo(conceptIds, 'relationships_by_source'), isOneOf('t.target_id', conceptIds)]);

interface ConnectionFilter extends PageRequest {
  conceptIds?: Id[] | undefined;
  kindIds?: Id[] | undefined;
}

export async function listConnections(
  db: D1Database,
  { conceptIds, kindIds, ...page }: ConnectionFilter,
): Promise<Page<ConnectionAnswer>> {
  const { kinds } = await read(db, { kinds: all('relationshipTypes') });
  const known = kinds.map(({ value }) => value);
  return listPage(db, {
    ...page,
    table: 'relationships',
    conditions: [...(conceptIds ? [touches(conceptIds)] : []), ...hasOneOf('t.type_id', kindIds)],
    order: 't.created_at DESC, t.id',
    also: ENDS,
    convert: (found) => toConnection(found, known),
  });
}

export async function getConnection(db: D1Database, id: Id): Promise<ConnectionAnswer> {
  const { found, kinds } = await read(db, {
    found: { ...withIds('relationships', [id]), also: ENDS },
    kinds: all('relationshipTypes'),
  });
  if (!found[0]) throw notFound('relationships', id);
  return toConnection(
    found[0],
    kinds.map(({ value }) => value),
  );
}

const answerWith = (copy: WorkingCopy, id: Id): ConnectionAnswer => {
  const found = copy.found('relationships', id);
  const { sourceId, targetId } = found.value;
  const also = {
    source: JSON.stringify(copy.get('concepts', sourceId)),
    target: JSON.stringify(copy.get('concepts', targetId)),
  };
  return toConnection({ ...found, also }, copy.list('relationshipTypes'));
};

/** Everything that `connect` looks at, for any number of connections between these concepts. */
export const loadToConnect = (
  conceptIds: readonly Id[],
  kindIds: readonly (Id | undefined)[],
): Selection[] => [
  withIds('concepts', conceptIds),
  withIds('relationshipTypes', [
    ...kindIds.filter((id) => id !== undefined),
    FALLBACK_RELATIONSHIP_TYPE_ID,
  ]),
  select('relationships', isBetween(conceptIds)),
];

/** Returns the id of the one that exists already when it would say the same. */
export function connect(copy: WorkingCopy, { kindId, ...draft }: NewConnection): Id {
  const { sourceId, targetId } = draft;
  if (sourceId === targetId) {
    throw new ApiError('bad_request', 'body.targetId: a concept cannot be connected with itself');
  }
  requireReferences(copy, 'concepts', 'body.sourceId', [sourceId]);
  requireReferences(copy, 'concepts', 'body.targetId', [targetId]);
  requireReferences(copy, 'relationshipTypes', 'body.kindId', kindId ? [kindId] : []);
  const connection = createRelationship(copy, { ...draft, ...(kindId && { typeId: kindId }) });
  if (!connection) throw new Error('Both concepts exist, so there has to be a connection');
  return connection.id;
}

export const newConnection = (draft: NewConnection): Step<ConnectionAnswer> => ({
  load: loadToConnect([draft.sourceId, draft.targetId], [draft.kindId]),
  change: (copy) => answerWith(copy, connect(copy, draft)),
});

export const addConnection = (editor: Editor, draft: NewConnection): Promise<ConnectionAnswer> =>
  edit(editor, newConnection(draft));

const endsOf = (id: Id): Subquery => {
  const connection = `FROM relationships r WHERE r.workspace_id = ${CURRENT_WORKSPACE} AND r.id = ?`;
  return {
    select: `SELECT r.source_id ${connection} UNION SELECT r.target_id ${connection}`,
    values: [id, id],
  };
};

/** The other connections between the same two concepts, because a change can make two of them equal. */
const ofSamePair = (id: Id): Selection[] => [
  select('relationships', isBetween(endsOf(id))),
  select('boards', refersTo('boards', 'hiddenRelationshipIds', [id])),
];

/** When another connection says the same afterwards, the two become one, and that is the answer. */
export const connectionChange = (
  id: Id,
  { kindId, directed, label, reverse }: ConnectionChange,
): RecordStep<'relationships', ConnectionAnswer> => ({
  table: 'relationships',
  id,
  load: [
    ...ofSamePair(id),
    all('relationshipTypes'),
    select('concepts', isOneOf('t.id', endsOf(id))),
  ],
  change: (copy, connection) => {
    requireReferences(copy, 'relationshipTypes', 'body.kindId', kindId ? [kindId] : []);
    const { sourceId, targetId, typeId } = connection;
    const newKind = kindId && kindId !== typeId ? copy.get('relationshipTypes', kindId) : undefined;
    const patch = differing(connection, {
      label,
      typeId: kindId,
      directed: directed ?? newKind?.directed,
      ...(reverse && { sourceId: targetId, targetId: sourceId }),
    });
    return answerWith(copy, patch ? updateRelationship(copy, id, patch) : id);
  },
});

export const changeConnection = (
  editor: Editor,
  id: Id,
  change: ConnectionChange,
): Promise<ConnectionAnswer> => editRecord(editor, connectionChange(id, change));

export const removalOfConnections = (ids: readonly Id[]): Removal => ({
  load: [select('boards', refersTo('boards', 'hiddenRelationshipIds', ids))],
  change: (copy) => deleteRelationships(copy, ids),
});

export const removeConnection = (editor: Editor, id: Id): Promise<Deletion> =>
  removeRecord(editor, 'relationships', id, removalOfConnections([id]));
