import { applyEntityChanges, type EntityChange } from './entity-store';
import { persistence, type QueuedChange } from './persistence';

/**
 * Shows changes at once and queues them for saving. When something is deleted, all of them get the name of that
 * deletion, because what was unlinked or removed along with it is meant to return together.
 */
export function publish(changes: readonly EntityChange[]): void {
  if (changes.length === 0) return;
  applyEntityChanges(changes);
  const step = changes.some(({ after }) => !after) ? crypto.randomUUID() : undefined;
  persistence.enqueue(
    changes.map(
      ({ collection, id, before, after }) =>
        ({ table: collection, id, value: after ?? null, base: before, step }) as QueuedChange,
    ),
  );
}
