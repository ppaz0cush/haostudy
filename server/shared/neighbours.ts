import type { TableName } from '@/contract';
import {
  FALLBACK_RELATIONSHIP_TYPE_ID,
  idsIn,
  linkFieldsOf,
  type CollectionName,
  type Collections,
  type Id,
} from '@/domain';
import {
  all,
  allOf,
  belongsTo,
  isOneOf,
  parseRows,
  prepareSelection,
  select,
  withIds,
  type Selection,
} from './selection';

/** How a record is, was or will be. */
export type State = {
  [K in CollectionName]: readonly [collection: K, record: Collections[K]];
}[CollectionName];

/** Selects any records by their ids. */
export const selectAll = (records: readonly { table: string; id: Id }[]): Selection[] =>
  [...Map.groupBy(records, ({ table }) => table as TableName)].map(([table, some]) =>
    withIds(table, [...new Set(some.map(({ id }) => id))]),
  );

/** How these records are at present. */
export async function readStates(
  db: D1Database,
  records: readonly { table: CollectionName; id: Id }[],
): Promise<State[]> {
  const selections = selectAll(records);
  if (selections.length === 0) return [];
  const found = await db.batch(selections.map((selection) => prepareSelection(db, selection)));
  return selections.flatMap(({ table }, index) =>
    parseRows(found[index]).map(({ value }) => [table, value] as State),
  );
}

/** What can be in each other is only right as a whole. */
export const selectTrees = (tables: Iterable<string>): Selection[] => {
  const changed = new Set(tables);
  return (['topics', 'folders'] as const)
    .filter((table) => changed.has(table))
    .map((table) => all(table));
};

/** What these records refer to, and everything that could be in the way of their return. */
export function selectNeighbours(states: readonly State[]): Selection[] {
  const linked = states.flatMap(([collection, record]) =>
    linkFieldsOf(collection).flatMap(([field, table]) =>
      idsIn(record, field).map((id) => ({ table, id })),
    ),
  );
  const ends = states.flatMap(([collection, it]) =>
    collection === 'relationships' ? [it.sourceId, it.targetId] : [],
  );
  return [
    ...selectAll([...linked, { table: 'relationshipTypes', id: FALLBACK_RELATIONSHIP_TYPE_ID }]),
    select(
      'relationships',
      allOf([belongsTo(ends, 'relationships_by_source'), isOneOf('t.target_id', ends)]),
    ),
  ];
}
