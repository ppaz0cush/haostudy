import type { Id } from '../entities';
import { idsIn, linkFieldsOf } from '../references';
import { COLLECTION_NAMES, type Tx } from '../transaction';

/**
 * The ids of everything that is in use, by any record except the ignored ones. Undo asks for them so
 * that taking back a creation never destroys what has been built on it since. That a board hides a
 * connection is no use of it.
 */
export function idsInUse(tx: Tx, ignored: ReadonlySet<Id>): ReadonlySet<Id> {
  const used = new Set<Id>();
  for (const collection of COLLECTION_NAMES) {
    const fields = linkFieldsOf(collection).filter(([field]) => field !== 'hiddenRelationshipIds');
    for (const record of tx.list(collection)) {
      if (ignored.has(record.id)) continue;
      for (const [field] of fields) for (const id of idsIn(record, field)) used.add(id);
    }
  }
  return used;
}
