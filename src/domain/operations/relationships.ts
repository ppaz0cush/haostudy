import {
  FALLBACK_RELATIONSHIP_TYPE_ID,
  type Id,
  type Relationship,
  type RelationshipType,
} from '../entities';
import { createId, nowIso } from '../ids';
import type { Tx } from '../transaction';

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

/** Creates a connection, or returns the existing one when it would be an exact duplicate. */
export function createRelationship(tx: Tx, draft: RelationshipDraft): Relationship | null {
  const { sourceId, targetId } = draft;
  if (sourceId === targetId || !tx.get('concepts', sourceId) || !tx.get('concepts', targetId)) {
    return null;
  }
  const type = resolveType(tx, draft.typeId);
  const typeId = type?.id ?? FALLBACK_RELATIONSHIP_TYPE_ID;
  const duplicate = tx
    .list('relationships')
    .find(
      (existing) =>
        existing.typeId === typeId &&
        ((existing.sourceId === sourceId && existing.targetId === targetId) ||
          (!existing.directed && existing.sourceId === targetId && existing.targetId === sourceId)),
    );
  if (duplicate) return duplicate;

  const now = nowIso();
  const relationship: Relationship = {
    id: createId('rel'),
    sourceId,
    targetId,
    typeId,
    directed: draft.directed ?? type?.directed ?? false,
    label: draft.label?.trim() ?? '',
    createdAt: now,
    updatedAt: now,
  };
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
  if (!type) return;
  tx.update('relationships', id, {
    typeId: type.id,
    directed: type.directed,
    updatedAt: nowIso(),
  });
}

export function reverseRelationship(tx: Tx, id: Id): void {
  const relationship = tx.get('relationships', id);
  if (!relationship) return;
  tx.update('relationships', id, {
    sourceId: relationship.targetId,
    targetId: relationship.sourceId,
    updatedAt: nowIso(),
  });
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
    order: tx.list('relationshipTypes').length,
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

/** Connections of a deleted type are kept and fall back to the generic type. */
export function deleteRelationshipType(tx: Tx, id: Id): void {
  if (id === FALLBACK_RELATIONSHIP_TYPE_ID) return;
  for (const relationship of tx.list('relationships')) {
    if (relationship.typeId === id) {
      tx.update('relationships', relationship.id, { typeId: FALLBACK_RELATIONSHIP_TYPE_ID });
    }
  }
  tx.remove('relationshipTypes', id);
}
