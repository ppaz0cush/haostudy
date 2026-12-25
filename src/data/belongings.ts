import { COLLECTION_NAMES, type CollectionName, type Id } from '@/domain';
import type { TableName } from '@/contract';
import type { EntityChange } from './entity-store';
import type { UnsavedChange } from './gateway/types';
import { isSame } from './merge';
import { persistence } from './persistence';
import { publish } from './publish';
import { revert } from './revert';

/** These exist only as part of others and are deleted with them. */
const PARTS: readonly TableName[] = ['relationships', 'boardNodes', 'questionReviews'];

const isCollection = (table: TableName): boolean =>
  (COLLECTION_NAMES as readonly CollectionName[]).includes(table as CollectionName);

const mentions = (record: object | undefined, ids: ReadonlySet<Id>): boolean =>
  Object.values(record ?? {}).some((value) =>
    Array.isArray(value) ? value.some((item) => ids.has(item as Id)) : ids.has(value as Id),
  );

/**
 * A deletion also takes away what belongs to a record: the reviews of a question, or the connections of a concept, its
 * places on boards and the links to it. `overruled` are deletions that do not happen after all, because somebody has
 * edited the record since. This takes back what waits to be saved of the same deletion and belongs to these records.
 */
export function keepBelongings(overruled: readonly UnsavedChange[]): void {
  const steps = new Set(overruled.flatMap(({ step }) => step ?? []));
  if (steps.size === 0) return;
  const staying = new Set(overruled.map(({ id }) => id));
  const candidates = persistence
    .pending()
    .filter(
      ({ table, step, value }) =>
        step && steps.has(step) && isCollection(table) && (value || PARTS.includes(table)),
    );
  const belongings = new Set<UnsavedChange>();
  // Twice, because a board refers to a connection that it hides, and only the connection to the concept.
  for (let round = 0; round < 2; round++) {
    for (const change of candidates) {
      if (!mentions(change.base, staying)) continue;
      belongings.add(change);
      if (!change.value) staying.add(change.id);
    }
  }
  const changes = [...belongings].map(
    ({ table, id, base, value }) =>
      ({ collection: table, id, before: base, after: value ?? undefined }) as EntityChange,
  );
  publish(revert({ changes }));
  for (const { table, id } of belongings) {
    const change = persistence.get(table, id);
    if (change && isSame(change.value, change.base)) persistence.drop(table, id);
  }
}
