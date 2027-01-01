import type { Id } from '../entities';
import { takeBackResult } from '../operations/practice-results';
import { removeReview } from '../operations/questions';
import { deleteRelationships } from '../operations/relationships';
import { spreadValues } from '../field-values';
import { afterDeletion, type ParentOf } from '../operations/restoring';
import { indexBy } from '../queries/indexes';
import { idsNeededBy } from '../references';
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
  parentOf: ParentOf = () => null,
): string[] | null {
  const { collection, id } = history[0]!;
  const fields = new Set<string>();
  let found = now.get(collection, id);
  for (const { before, after } of history) {
    if (found && !after) return [...fields]; // It was deleted, and somebody has restored it.
    if (found && after) {
      const boardId = 'boardId' in after ? after.boardId : id;
      const worked = workedOnFields(after, found, newBoards.has(boardId));
      if (worked.length > 0) {
        // That something else was deleted has changed it as well, which nobody has done here. What the job has deleted was
        // there in between, and may be back already.
        const isGone = (target: CollectionName, other: Id) => !now.get(target, other);
        const rests: Field[] = [
          isGone,
          (target: CollectionName, other: Id) => deleted.has(other) || isGone(target, other),
          (target: CollectionName, other: Id) => !deleted.has(other) && isGone(target, other),
        ].flatMap((isMissing) => [
          spreadValues(afterDeletion(collection, after, isMissing)),
          // Or the topic above has taken the place of one that was deleted.
          spreadValues(afterDeletion(collection, after, isMissing, parentOf)),
        ]);
        const current = spreadValues(found);
        for (const field of worked) {
          if (!rests.some((rest) => isSame(current[field], rest[field]))) fields.add(field);
        }
      }
    }
    found = before;
  }
  return fields.size > 0 ? [...fields] : null;
}

/** What the records in `tx` refer to, as far as it was created. */
function usesIn(tx: Tx, created: ReadonlySet<Id>): Use[] {
  return COLLECTION_NAMES.flatMap((collection) =>
    tx.list(collection).flatMap((record) =>
      idsNeededBy(collection, record)
        .filter((id) => created.has(id))
        .map((of) => ({ of, by: { collection, id: record.id } })),
    ),
  );
}

/**
 * Of what was `created`, everything that is needed by something that stays, and what needs it. `kept` stays anyway. What
 * was not created stays, too. As long as nobody knows whether `undecided` things stay, what they need is `unclear`.
 */
export function neededOf(
  tx: Tx,
  created: ReadonlySet<Id>,
  kept: Iterable<Id>,
  uses: readonly Use[],
  undecided: ReadonlySet<Id>,
): { needed: ReadonlyMap<Id, RecordRef>; unclear: ReadonlyMap<Id, RecordRef> } {
  const byUser = indexBy([...uses, ...usesIn(tx, created)], ({ by }) => [by.id]);
  const others = [...byUser.keys()].filter((id) => !created.has(id));
  const staying = new Set(kept);
  const findNeeded = (users: Id[]): ReadonlyMap<Id, RecordRef> => {
    const needed = new Map<Id, RecordRef>();
    // Goes on with what is added meanwhile.
    for (const user of users) {
      for (const { of, by } of byUser.get(user) ?? []) {
        if (staying.has(of)) continue;
        staying.add(of);
        needed.set(of, by);
        users.push(of);
      }
    }
    return needed;
  };
  return {
    needed: findNeeded([...kept, ...others.filter((id) => !undecided.has(id))]),
    unclear: findNeeded(others.filter((id) => undecided.has(id))),
  };
}

/** Deletes what was created. A review leaves its question as if it had never been made, and a result its concept. */
export function removeCreated(tx: Tx, created: readonly RecordRef[]): void {
  const ids = new Set(created.map(({ id }) => id));
  deleteRelationships(
    tx,
    created.flatMap(({ collection, id }) => (collection === 'relationships' ? id : [])),
  );
  for (const { collection, id } of created) {
    const review = collection === 'questionReviews' ? tx.get(collection, id) : undefined;
    const result = collection === 'practiceResults' ? tx.get(collection, id) : undefined;
    if (review && !ids.has(review.questionId)) removeReview(tx, id);
    else if (result && !ids.has(result.conceptId)) takeBackResult(tx, id);
    else tx.remove(collection, id);
  }
}
