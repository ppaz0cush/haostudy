import type { Id } from '../entities';
import { removeReview } from '../operations/questions';
import { deleteRelationships } from '../operations/relationships';
import { afterDeletion } from '../operations/restoring';
import { indexBy } from '../queries/indexes';
import { idsIn, needingFieldsOf } from '../references';
import { isSame } from '../same';
import { COLLECTION_NAMES, type CollectionName, type EntityChange, type Tx } from '../transaction';
import { workedOnFields } from './record';

export interface RecordRef {
  collection: CollectionName;
  id: Id;
}

/** Something that was created, and what needs it. */
export interface Use {
  of: Id;
  by: RecordRef;
}

type Field = Record<string, unknown>;

/**
 * The fields in which somebody else has worked on what was created: since then, or between two of its notes (the latest
 * first). Null when nobody has. Moving things around on a new board is part of having the board, and is no work of its own.
 */
export function workedOnSince(
  now: Pick<Tx, 'get'>,
  history: readonly EntityChange[],
  newBoards: ReadonlySet<Id>,
  deleted: ReadonlySet<Id>,
): string[] | null {
  const { collection, id } = history[0]!;
  const fields = new Set<string>();
  let found = now.get(collection, id);
  for (const { before, after } of history) {
    if (found && !after) return [...fields]; // It was deleted, and somebody has restored it.
    if (found && after) {
      const boardId = 'boardId' in after ? after.boardId : id;
      // That something else was deleted has changed it as well, which nobody has done here. This may be back already.
      const isGone = (target: CollectionName, other: Id) => !now.get(target, other);
      const rests: Field[] = [
        { ...afterDeletion(collection, after, isGone) },
        { ...afterDeletion(collection, after, (...it) => deleted.has(it[1]) || isGone(...it)) },
      ];
      const current: Field = { ...found };
      for (const field of workedOnFields(after, found, newBoards.has(boardId))) {
        if (!rests.some((rest) => isSame(current[field], rest[field]))) fields.add(field);
      }
    }
    found = before;
  }
  return fields.size > 0 ? [...fields] : null;
}

/** What the records in `tx` refer to, as far as it was created. */
function usesIn(tx: Tx, created: ReadonlySet<Id>): Use[] {
  return COLLECTION_NAMES.flatMap((collection) => {
    const fields = needingFieldsOf(collection);
    return tx.list(collection).flatMap((record) =>
      fields
        .flatMap(([field]) => idsIn(record, field))
        .filter((id) => created.has(id))
        .map((of) => ({ of, by: { collection, id: record.id } })),
    );
  });
}

/**
 * Of what was `created`, everything that is needed by something that stays, and what needs it. `kept` stays anyway. What
 * was not created stays, too.
 */
export function neededOf(
  tx: Tx,
  created: ReadonlySet<Id>,
  kept: Iterable<Id>,
  uses: readonly Use[],
): ReadonlyMap<Id, RecordRef> {
  const byUser = indexBy([...uses, ...usesIn(tx, created)], ({ by }) => [by.id]);
  const needed = new Map<Id, RecordRef>();
  const staying = new Set([...kept, ...[...byUser.keys()].filter((id) => !created.has(id))]);
  // Goes on with what is added meanwhile.
  for (const user of staying) {
    for (const { of, by } of byUser.get(user) ?? []) {
      if (staying.has(of)) continue;
      staying.add(of);
      needed.set(of, by);
    }
  }
  return needed;
}

/** Deletes what was created. A review leaves its question as if it had never been made. */
export function removeCreated(tx: Tx, created: readonly RecordRef[]): void {
  const ids = new Set(created.map(({ id }) => id));
  deleteRelationships(
    tx,
    created.flatMap(({ collection, id }) => (collection === 'relationships' ? id : [])),
  );
  for (const { collection, id } of created) {
    const review = collection === 'questionReviews' ? tx.get(collection, id) : undefined;
    if (review && !ids.has(review.questionId)) removeReview(tx, id);
    else tx.remove(collection, id);
  }
}
