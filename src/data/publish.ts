import { isSame, type EntityChange, type Id } from '@/domain';
import { applyEntityChanges } from './entity-store';
import { persistence, type QueuedChange } from './persistence';
import { endSharing } from './sharing';

/** Records that came back from the trash without some of their links. */
const incomplete = new Map<Id, { restored: object; original: object }>();

/** If the user takes back the restoration, the record must return into the trash with all of its links. */
export const rememberOriginal = (id: Id, restored: object, original: object): void =>
  void incomplete.set(id, { restored, original });

const originalOf = (id: Id, record: object | undefined): object | undefined => {
  const known = incomplete.get(id);
  return known && isSame(known.restored, record) ? known.original : undefined;
};

/**
 * Shows changes at once and queues them for saving. When something is deleted, all of them get the name of that
 * deletion, because what was unlinked or removed along with it is meant to return together. `cause` is the name of one
 * that waits already, and has led to these changes.
 */
export function publish(changes: readonly EntityChange[], cause?: string): void {
  if (changes.length === 0) return;
  endSharing(
    changes.flatMap(({ collection, id, after }) =>
      collection === 'concepts' && !after ? [id] : [],
    ),
  );
  applyEntityChanges(changes);
  const step = cause ?? (changes.some(({ after }) => !after) ? crypto.randomUUID() : undefined);
  persistence.enqueue(
    changes.map(
      ({ collection, id, before, after }) =>
        ({
          table: collection,
          id,
          value: after ?? null,
          base: before,
          step,
          last: after ? undefined : originalOf(id, before),
        }) as QueuedChange,
    ),
  );
}
