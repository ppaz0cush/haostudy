import type { Id } from '../entities';
import { afterDeletion, linksOf } from '../operations/restoring';
import type { CollectionName, Collections, EntityChange, Tx } from '../transaction';
import type { RecordRef } from './created';
import { missingOwnersOf } from '../operations/owners';
import { takeBackStep } from './step';

/** What was deleted together, or changed because of that. `value` is how it was before. */
export type TrashedEntity = {
  [K in CollectionName]: {
    collection: K;
    id: Id;
    kind: 'delete' | 'update';
    value: Collections[K];
  };
}[CollectionName];

export interface RestoredEntry {
  /** What exists again. */
  restored: RecordRef[];
  /** What stays in the trash, because something that it belongs to does not exist. */
  incomplete: (RecordRef & { needs: RecordRef[] })[];
  /** What stays in the trash, because the same has been created again since. */
  replaced: RecordRef[];
  /** Records without some of their links, because what these lead to does not exist, or the record itself. */
  unlinked: (RecordRef & { missing: Id[]; original: Collections[CollectionName] })[];
}

/**
 * Brings back everything that is still deleted of an entry of the trash, in the same way as undo does. `now` is how
 * everything is before that.
 */
export function restoreEntry(
  tx: Tx,
  now: Pick<Tx, 'get'>,
  records: readonly TrashedEntity[],
): RestoredEntry {
  const changes = toChanges(records, (topicId) => tx.parentOfDeleted?.(topicId));
  takeBackStep(tx, now, { changes });
  const entry: RestoredEntry = { restored: [], incomplete: [], replaced: [], unlinked: [] };
  for (const { collection, id, before, after } of changes) {
    const current = tx.get(collection, id);
    if (!after) {
      const needs = missingOwnersOf(tx, collection, before!);
      if (current) entry.restored.push({ collection, id });
      else if (needs.length > 0) entry.incomplete.push({ collection, id, needs });
      else entry.replaced.push({ collection, id });
      if (!current) continue;
    } else if (current) continue;
    const present = new Set(linksOf(collection, current ?? after!));
    const missing = linksOf(collection, before!).filter((link) => !present.has(link));
    if (missing.length > 0) entry.unlinked.push({ collection, id, missing, original: before! });
  }
  return entry;
}

function toChanges(
  records: readonly TrashedEntity[],
  parentElsewhere: NonNullable<Tx['parentOfDeleted']>,
): EntityChange[] {
  const nameOf = (collection: CollectionName, id: Id) => `${collection} ${id}`;
  const deleted = new Set(
    records
      .filter(({ kind }) => kind === 'delete')
      .map(({ collection, id }) => nameOf(collection, id)),
  );
  const isDeleted = (collection: CollectionName, id: Id) => deleted.has(nameOf(collection, id));
  // What was changed and deleted before it was saved is here twice. The deletion knows how it was at last.
  const latest = records.filter(
    ({ kind, collection, id }) => kind === 'delete' || !isDeleted(collection, id),
  );
  const parents = new Map(
    latest.flatMap((it) => (it.collection === 'topics' ? [[it.id, it.value.parentId]] : [])),
  );
  const parentOf = (id: Id) => (parents.has(id) ? parents.get(id) : parentElsewhere(id));
  return latest.map(
    ({ kind, collection, id, value: before }) =>
      ({
        collection,
        id,
        before,
        after:
          kind === 'delete' ? undefined : afterDeletion(collection, before, isDeleted, parentOf),
      }) as EntityChange,
  );
}
