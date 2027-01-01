import {
  FALLBACK_RELATIONSHIP_TYPE_ID,
  type Id,
  type IsoDateTime,
  type Relationship,
  type RelationshipType,
} from '../entities';
import { createId, nowIso } from '../ids';
import { indexBy } from '../queries/indexes';
import type { Tx } from '../transaction';
import { lastPlace } from './ordering';

export interface RelationshipDraft {
  sourceId: Id;
  targetId: Id;
  typeId?: Id;
  directed?: boolean;
  label?: string;
  note?: string;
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

type FindDuplicate = (candidate: Connection, ignoredId?: Id) => Relationship | undefined;

const duplicateFinder =
  (tx: Tx): FindDuplicate =>
  (candidate, ignoredId) =>
    tx
      .list('relationships')
      .find((existing) => existing.id !== ignoredId && isSameConnection(existing, candidate));

const pairOf = ({ sourceId, targetId }: Connection): string =>
  [sourceId, targetId].toSorted().join(' ');

/**
 * For checking many connections, which would take seconds if each was compared with all others.
 * Knows the connections that exist now; their kinds may change and they may be deleted meanwhile.
 */
export function indexedDuplicateFinder(tx: Tx): FindDuplicate {
  const byPair = indexBy(tx.list('relationships'), (relationship) => [pairOf(relationship)]);
  return (candidate, ignoredId) =>
    byPair
      .get(pairOf(candidate))
      ?.map(({ id }) => tx.get('relationships', id))
      .find(
        (existing) =>
          existing && existing.id !== ignoredId && isSameConnection(existing, candidate),
      );
}

/**
 * Applies a change, or drops the connection when another one says the same afterwards. Returns the
 * id of the one that remains.
 */
function changeOrMerge(
  tx: Tx,
  id: Id,
  patch: Partial<Relationship>,
  findDuplicate = duplicateFinder(tx),
): Id {
  const relationship = tx.get('relationships', id);
  if (!relationship) return id;
  const duplicate = findDuplicate({ ...relationship, ...patch }, id);
  if (duplicate) {
    // What the user has noted stays visible, if the other one has nothing of its own.
    const { note } = relationship;
    if (note && !duplicate.note) tx.update('relationships', duplicate.id, { note });
    deleteRelationships(tx, [id]);
  } else tx.update('relationships', id, { ...patch, updatedAt: nowIso() });
  return duplicate?.id ?? id;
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
    note: draft.note ?? '',
    createdAt: now,
    updatedAt: now,
  };
  const duplicate = duplicateFinder(tx)(relationship);
  if (duplicate) return duplicate;
  tx.put('relationships', relationship);
  return relationship;
}

/**
 * Several changes at once have to be one patch: only their result tells whether another connection says the same.
 * Like every change of kind, ends or direction, this returns the id of the connection that remains.
 */
export function updateRelationship(
  tx: Tx,
  id: Id,
  patch: Partial<Omit<Relationship, 'id' | 'createdAt' | 'updatedAt'>>,
): Id {
  const isOnlyText = Object.keys(patch).every((field) => field === 'label' || field === 'note');
  if (!isOnlyText) return changeOrMerge(tx, id, patch);
  tx.update('relationships', id, { ...patch, updatedAt: nowIso() });
  return id;
}

/** Changing the type also adopts that type's default direction. */
export function changeRelationshipType(tx: Tx, id: Id, typeId: Id): Id {
  const type = resolveType(tx, typeId);
  return type ? changeOrMerge(tx, id, { typeId: type.id, directed: type.directed }) : id;
}

export function reverseRelationship(tx: Tx, id: Id): Id {
  const relationship = tx.get('relationships', id);
  if (!relationship) return id;
  const { sourceId, targetId } = relationship;
  return changeOrMerge(tx, id, { sourceId: targetId, targetId: sourceId });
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
export function ensureFallbackRelationshipType(tx: Tx, now: IsoDateTime = nowIso()): void {
  if (tx.get('relationshipTypes', FALLBACK_RELATIONSHIP_TYPE_ID)) return;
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
  const findDuplicate = indexedDuplicateFinder(tx);
  for (const relationship of tx.list('relationships')) {
    if (relationship.typeId === id) {
      const patch = { typeId: FALLBACK_RELATIONSHIP_TYPE_ID };
      changeOrMerge(tx, relationship.id, patch, findDuplicate);
    }
  }
  tx.remove('relationshipTypes', id);
}
