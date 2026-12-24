import type { Id } from '../entities';
import type { Tx } from '../transaction';

/** Gives records the order in which their ids are listed. */
export function reorder(
  tx: Tx,
  collection: 'topics' | 'relationshipTypes',
  ids: readonly Id[],
): void {
  ids.forEach((id, order) => {
    if (tx.get(collection, id)?.order !== order) tx.update(collection, id, { order });
  });
}
