import type { Id } from '../entities';
import type { Tx } from '../transaction';

/** The place behind all others. Their number would not do: it repeats once some were deleted. */
export const lastPlace = (records: readonly { order: number }[]): number =>
  Math.max(-1, ...records.map(({ order }) => order)) + 1;

/** Gives records the order in which their ids are listed. */
export function reorder(
  tx: Tx,
  collection: 'topics' | 'relationshipTypes' | 'savedViews' | 'templates',
  ids: readonly Id[],
): void {
  ids.forEach((id, order) => {
    if (tx.get(collection, id)?.order !== order) tx.update(collection, id, { order });
  });
}
