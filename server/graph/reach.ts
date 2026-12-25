import type { Id } from '@/domain';
import { allOf, CURRENT_WORKSPACE, isOneOf, type Condition } from '../shared/selection';
import type { GraphRequest } from './schema';

/** The two ends of a connection `r`, seen from one of them. */
const FORWARD = {
  from: 'r.source_id',
  to: 'r.target_id',
  index: 'relationships_by_source',
} as const;
const BACKWARD = {
  from: 'r.target_id',
  to: 'r.source_id',
  index: 'relationships_by_target',
} as const;
type Way = typeof FORWARD | typeof BACKWARD;

/** Which connections may be followed that way. Those without a direction can be followed both ways. */
function mayFollow(way: Way, { direction, kindIds }: GraphRequest): Condition {
  const wanted = way === FORWARD ? 'outgoing' : 'incoming';
  return allOf([
    ...(kindIds ? [isOneOf('r.type_id', kindIds)] : []),
    ...(direction === 'any' || direction === wanted ? [] : [{ sql: 'NOT r.directed', values: [] }]),
  ]);
}

/**
 * The neighbors that way. Left to itself, the database reads all connections for every concept that was reached:
 * `CROSS JOIN` makes it begin with the concepts, and `INDEXED BY` makes it use the index for this end.
 */
function step(way: Way, request: GraphRequest): Condition {
  const { sql, values } = mayFollow(way, request);
  return {
    sql: `SELECT ${way.to}, reached.steps + 1 FROM reached
          CROSS JOIN relationships r INDEXED BY ${way.index}
            ON r.workspace_id = ${CURRENT_WORKSPACE} AND ${way.from} = reached.id
          CROSS JOIN concepts c ON c.workspace_id = r.workspace_id AND c.id = ${way.to}
          WHERE reached.steps < ? AND c.archived_at IS NULL AND ${sql}`,
    values: [request.depth, ...values],
  };
}

function countLinks(way: Way, request: GraphRequest): Condition {
  const { sql, values } = mayFollow(way, request);
  return {
    sql: `(SELECT count(*) FROM relationships r INDEXED BY ${way.index}
           WHERE r.workspace_id = ${CURRENT_WORKSPACE} AND ${way.from} = counted.id AND ${sql}
             AND ${way.to} IN (SELECT id FROM nearest))`,
    values,
  };
}

export interface Reached {
  id: Id;
  steps: number;
  total: number;
}

/**
 * Finds the surroundings in the database, by the rules of `exploreFrom` that the app uses. Three steps can reach
 * most of the workspace, so loading all connections to find out would take too long.
 */
export function prepareReach(db: D1Database, request: GraphRequest): D1PreparedStatement {
  const { of, limit } = request;
  const forward = step(FORWARD, request);
  const backward = step(BACKWARD, request);
  const linksForward = countLinks(FORWARD, request);
  const linksBackward = countLinks(BACKWARD, request);
  return db
    .prepare(
      `WITH RECURSIVE reached(id, steps) AS (
         SELECT * FROM (
           SELECT id, 0 FROM concepts WHERE workspace_id = ${CURRENT_WORKSPACE} AND id = ?
           UNION ALL
           SELECT c.id, 1 FROM question_concepts q
           JOIN concepts c ON c.workspace_id = q.workspace_id AND c.id = q.concept_id
           WHERE q.workspace_id = ${CURRENT_WORKSPACE} AND q.question_id = ? AND c.archived_at IS NULL
         )
         UNION ${forward.sql}
         UNION ${backward.sql}
       ),
       nearest AS MATERIALIZED (SELECT id, min(steps) AS steps FROM reached GROUP BY id),
       counted AS MATERIALIZED (SELECT id, steps, count(*) OVER () AS total FROM nearest)
       SELECT id, steps, total FROM counted
       ORDER BY steps,
         CASE WHEN total > ? THEN ${linksForward.sql} + ${linksBackward.sql} END DESC,
         id
       LIMIT ?`,
    )
    .bind(
      of,
      of,
      ...forward.values,
      ...backward.values,
      limit,
      ...linksForward.values,
      ...linksBackward.values,
      limit,
    );
}
