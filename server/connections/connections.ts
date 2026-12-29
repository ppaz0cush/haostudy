import type { Id } from '@/domain';
import { hasOneOf } from '../shared/fields';
import { listPage, type Page } from '../shared/pages';
import { read } from '../shared/read';
import { notFound } from '../shared/references';
import {
  all,
  allOf,
  belongsTo,
  type Condition,
  isOneOf,
  type Subquery,
  withIds,
} from '../shared/selection';
import { ENDS, toConnection, type ConnectionAnswer, type ConnectionFilter } from './schema';

/** Connections that begin or end at one of these concepts. */
export const touches = (conceptIds: readonly Id[]): Condition =>
  belongsTo(conceptIds, 'relationships_by_source', 'relationships_by_target');

/** Connections that begin and end at one of these concepts. */
export const isBetween = (conceptIds: readonly Id[] | Subquery): Condition =>
  allOf([belongsTo(conceptIds, 'relationships_by_source'), isOneOf('t.target_id', conceptIds)]);

export async function listConnections(
  db: D1Database,
  { conceptIds, kindIds, ...page }: ConnectionFilter,
): Promise<Page<ConnectionAnswer>> {
  const { kinds } = await read(db, { kinds: all('relationshipTypes') });
  const known = kinds.map(({ value }) => value);
  return listPage(db, {
    ...page,
    table: 'relationships',
    conditions: [...(conceptIds ? [touches(conceptIds)] : []), ...hasOneOf('t.type_id', kindIds)],
    order: 't.created_at DESC, t.id',
    also: ENDS,
    convert: (found) => toConnection(found, known),
  });
}

export async function getConnection(db: D1Database, id: Id): Promise<ConnectionAnswer> {
  const { found, kinds } = await read(db, {
    found: { ...withIds('relationships', [id]), also: ENDS },
    kinds: all('relationshipTypes'),
  });
  if (!found[0]) throw notFound('relationships', id);
  return toConnection(
    found[0],
    kinds.map(({ value }) => value),
  );
}
