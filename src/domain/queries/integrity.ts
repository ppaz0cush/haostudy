import type { Id } from '../entities';
import { idsNeededBy, linksOfRecord } from '../references';
import { COLLECTION_NAMES, type Tx } from '../transaction';

/**
 * The ids of everything that is in use, by any record except the ignored ones. Undo asks for them so
 * that taking back a creation never destroys what has been built on it since. `withValues` also counts the fields and choices in the values of concepts.
 */
export function idsInUse(tx: Tx, ignored: ReadonlySet<Id>, withValues: boolean): ReadonlySet<Id> {
  const idsOf = withValues ? idsNeededBy : linksOfRecord;
  const used = new Set<Id>();
  for (const collection of COLLECTION_NAMES) {
    for (const record of tx.list(collection)) {
      if (ignored.has(record.id)) continue;
      for (const id of idsOf(collection, record)) used.add(id);
    }
  }
  return used;
}
