import type { Id, Space } from '@/domain';
import { hasOneOf } from '../shared/fields';
import { listPage, type Page, type PageRequest } from '../shared/pages';
import { read, readRecord } from '../shared/read';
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
import { spaceOf, type WorkspaceRow } from '../workspaces/workspaces';
import {
  ENDS,
  toLine,
  toLineKind,
  type LineAnswer,
  type LineFilter,
  type LineKindAnswer,
  type LineKindDetail,
} from './schema';

/** Lines that begin or end at one of these concepts. */
export const touches = (conceptIds: readonly Id[]): Condition =>
  belongsTo(conceptIds, 'relationships_by_source', 'relationships_by_target');

/** Lines that begin and end at one of these concepts. */
export const isBetween = (conceptIds: readonly Id[] | Subquery): Condition =>
  allOf([belongsTo(conceptIds, 'relationships_by_source'), isOneOf('t.target_id', conceptIds)]);

export async function listLines(
  db: D1Database,
  { conceptIds, kindIds, ...page }: LineFilter,
): Promise<Page<LineAnswer>> {
  const { kinds } = await read(db, { kinds: all('relationshipTypes') });
  const known = kinds.map(({ value }) => value);
  return listPage(db, {
    ...page,
    table: 'relationships',
    conditions: [...(conceptIds ? [touches(conceptIds)] : []), ...hasOneOf('t.type_id', kindIds)],
    order: 't.created_at DESC, t.id',
    also: ENDS,
    convert: (found) => toLine(found, known),
  });
}

export async function getLine(db: D1Database, id: Id): Promise<LineAnswer> {
  const { found, kinds } = await read(db, {
    found: { ...withIds('relationships', [id]), also: ENDS },
    kinds: all('relationshipTypes'),
  });
  if (!found[0]) throw notFound('relationships', id);
  return toLine(
    found[0],
    kinds.map(({ value }) => value),
  );
}

export const listLineKinds = (db: D1Database, page: PageRequest): Promise<Page<LineKindAnswer>> =>
  listPage(db, {
    ...page,
    table: 'relationshipTypes',
    order: 't.sort_order, t.id',
    convert: toLineKind,
  });

export async function getLineKind(db: D1Database, id: Id): Promise<LineKindDetail> {
  const [kind, lineCounts] = await Promise.all([
    readRecord(db, 'relationshipTypes', id),
    countLines(db, id),
  ]);
  return { ...toLineKind(kind), lineCounts };
}

const LINES_IN_EACH = `
  SELECT w.status, (SELECT count(*) FROM relationships r WHERE r.workspace_id = w.id AND r.type_id = ?1) AS number
  FROM workspaces w WHERE w.status LIKE '%current%'`;

/** In both workspaces, because both have the same kinds. */
async function countLines(db: D1Database, kindId: Id): Promise<Record<Space, number>> {
  const { results } = await db
    .prepare(LINES_IN_EACH)
    .bind(kindId)
    .all<Pick<WorkspaceRow, 'status'> & { number: number }>();
  const counts = { tech: 0, life: 0 };
  for (const row of results) counts[spaceOf(row)] = row.number;
  return counts;
}
