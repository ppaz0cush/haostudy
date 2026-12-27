import type { TableName } from '@/contract';
import {
  FALLBACK_RELATIONSHIP_TYPE_ID,
  idsIn,
  linkFieldsOf,
  type CollectionName,
  type Collections,
  type Id,
} from '@/domain';
import { allOf, belongsTo, isOneOf, select, withIds, type Selection } from './selection';

/** How a record is, was or will be. */
export type State = {
  [K in CollectionName]: readonly [collection: K, record: Collections[K]];
}[CollectionName];

/** Selects any records by their ids. */
export const selectAll = (records: readonly { table: string; id: Id }[]): Selection[] =>
  [...Map.groupBy(records, ({ table }) => table as TableName)].map(([table, some]) =>
    withIds(table, [...new Set(some.map(({ id }) => id))]),
  );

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
  const nodes = states.flatMap(([collection, it]) => (collection === 'boardNodes' ? [it] : []));
  return [
    ...selectAll([...linked, { table: 'relationshipTypes', id: FALLBACK_RELATIONSHIP_TYPE_ID }]),
    select(
      'relationships',
      allOf([belongsTo(ends, 'relationships_by_source'), isOneOf('t.target_id', ends)]),
    ),
    select(
      'boardNodes',
      allOf([
        belongsTo(
          nodes.map(({ boardId }) => boardId),
          'board_nodes_once_per_board',
        ),
        isOneOf(
          't.concept_id',
          nodes.map(({ conceptId }) => conceptId),
        ),
      ]),
    ),
  ];
}
