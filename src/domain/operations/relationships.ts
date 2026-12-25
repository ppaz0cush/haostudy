import {
  FALLBACK_RELATIONSHIP_TYPE_ID,
  type Id,
  type Relationship,
  type RelationshipType,
} from '../entities';
import { createId, nowIso } from '../ids';
import type { Tx } from '../transaction';
import { lastPlace } from './ordering';

export interface RelationshipDraft {
  sourceId: Id;
  targetId: Id;
  typeId?: Id;
  directed?: boolean;
  label?: string;
}

function resolveType(tx: Tx, typeId: Id | undefined): RelationshipType | undefined {
  return (
    (typeId ? tx.get('relationshipTypes', typeId) : undefined) ??
    tx.get('relationshipTypes', FALLBACK_RELATIONSHIP_TYPE_ID)
  );
}

type Connection = Pick<Relationship, 'sourceId' | 'targetId' | 'typeId' | 'directed'>;

/** Whether two connections say the same: same type and ends, in either order if undirected. */
export function isSameConnection(a: Connection, b: Connection): boolean {
  return (
    a.typeId === b.typeId &&
    ((a.sourceId === b.sourceId && a.targetId === b.targetId) ||
      ((!a.directed || !b.directed) && a.sourceId === b.targetId && a.targetId === b.sourceId))
  );
}

function findDuplicate(tx: Tx, candidate: Connection, ignoredId?: Id): Relationship | undefined {
  return tx
    .list('relationships')
    .find((existing) => existing.id !== ignoredId && isSameConnection(existing, candidate));
}

/** Applies a change, or drops the connection when the result already exists. */
function changeOrMerge(tx: Tx, id: Id, patch: Partial<Relationship>): void {
  const relationship = tx.get('relationships', id);
  if (!relationship) return;
  if (findDuplicate(tx, { ...relationship, ...patch }, id)) deleteRelationships(tx, [id]);
  else tx.update('relationships', id, { ...patch, updatedAt: nowIso() });
}

/** Creates a connection, or returns the existing one when it would be an exact duplicate. */
export function createRelationship(tx: Tx, draft: RelationshipDraft): Relationship | null {
  const { sourceId, targetId } = draft;
  if (sourceId === targetId || !tx.get('concepts', sourceId) || !tx.get('concepts', targetId)) {
    return null;
  }
  const type = resolveType(tx, draft.typeId);
  const now = nowIso();
  const relationship: Relationship = {
    id: createId('rel'),
    sourceId,
    targetId,
    typeId: type?.id ?? FALLBACK_RELATIONSHIP_TYPE_ID,
    directed: draft.directed ?? type?.directed ?? false,
    label: draft.label?.trim() ?? '',
    createdAt: now,
    updatedAt: now,
  };
  const duplicate = findDuplicate(tx, relationship);
  if (duplicate) return duplicate;
  tx.put('relationships', relationship);
  return relationship;
}

export function updateRelationship(
  tx: Tx,
  id: Id,
  patch: Partial<Pick<Relationship, 'label' | 'directed'>>,
): void {
  tx.update('relationships', id, { ...patch, updatedAt: nowIso() });
}

/** Changing the type also adopts that type's default direction. */
export function changeRelationshipType(tx: Tx, id: Id, typeId: Id): void {
  const type = resolveType(tx, typeId);
  if (type) changeOrMerge(tx, id, { typeId: type.id, directed: type.directed });
}

export function reverseRelationship(tx: Tx, id: Id): void {
  const relationship = tx.get('relationships', id);
  if (!relationship) return;
  changeOrMerge(tx, id, { sourceId: relationship.targetId, targetId: relationship.sourceId });
}

export function deleteRelationships(tx: Tx, ids: readonly Id[]): void {
  if (ids.length === 0) return;
  const doomed = new Set(ids);
  for (const { id, hiddenRelationshipIds } of tx.list('boards')) {
    if (hiddenRelationshipIds.some((hidden) => doomed.has(hidden))) {
      tx.update('boards', id, {
        hiddenRelationshipIds: hiddenRelationshipIds.filter((hidden) => !doomed.has(hidden)),
      });
    }
  }
  for (const id of doomed) tx.remove('relationships', id);
}

export type RelationshipTypePatch = Partial<
  Omit<RelationshipType, 'id' | 'createdAt' | 'updatedAt'>
>;

export function createRelationshipType(
  tx: Tx,
  draft: Pick<RelationshipType, 'name'> & RelationshipTypePatch,
): RelationshipType {
  const now = nowIso();
  const type: RelationshipType = {
    inverseName: draft.name,
    directed: true,
    color: 'gray',
    line: 'solid',
    order: lastPlace(tx.list('relationshipTypes')),
    ...draft,
    id: createId('rlt'),
    createdAt: now,
    updatedAt: now,
  };
  tx.put('relationshipTypes', type);
  return type;
}

export function updateRelationshipType(tx: Tx, id: Id, patch: RelationshipTypePatch): void {
  tx.update('relationshipTypes', id, { ...patch, updatedAt: nowIso() });
}

/** The generic type must always exist; called when a workspace is loaded or imported. */
export function ensureFallbackRelationshipType(tx: Tx): void {
  if (tx.get('relationshipTypes', FALLBACK_RELATIONSHIP_TYPE_ID)) return;
  const now = nowIso();
  tx.put('relationshipTypes', {
    id: FALLBACK_RELATIONSHIP_TYPE_ID,
    name: 'related to',
    inverseName: 'related to',
    directed: false,
    color: 'gray',
    line: 'dotted',
    order: 0,
    createdAt: now,
    updatedAt: now,
  });
}

/** Connections of a deleted type are kept and fall back to the generic type. */
export function deleteRelationshipType(tx: Tx, id: Id): void {
  if (id === FALLBACK_RELATIONSHIP_TYPE_ID) return;
  for (const relationship of tx.list('relationships')) {
    if (relationship.typeId === id) {
      changeOrMerge(tx, relationship.id, { typeId: FALLBACK_RELATIONSHIP_TYPE_ID });
    }
  }
  tx.remove('relationshipTypes', id);
}
