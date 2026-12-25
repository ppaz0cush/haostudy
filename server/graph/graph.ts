import { connectionPhrase, type Id } from '@/domain';
import { isBetween } from '../connections/connections';
import { ApiError } from '../http/errors';
import { read } from '../shared/read';
import { all, allOf, CURRENT_WORKSPACE, isOneOf, select, withIds } from '../shared/selection';
import { prepareReach, type Reached } from './reach';
import type { Graph, GraphRequest } from './schema';

const prepareStart = (db: D1Database, id: Id) =>
  db
    .prepare(
      `SELECT id, 'concept' AS type, title FROM concepts
       WHERE workspace_id = ${CURRENT_WORKSPACE} AND id = ?1
       UNION ALL
       SELECT id, 'question', title FROM questions
       WHERE workspace_id = ${CURRENT_WORKSPACE} AND id = ?1`,
    )
    .bind(id);

export async function getGraph(db: D1Database, request: GraphRequest): Promise<Graph> {
  const [starts, reached] = await db.batch([
    prepareStart(db, request.of),
    prepareReach(db, request),
  ]);
  const start = starts?.results[0] as Graph['start'] | undefined;
  if (!start) {
    throw new ApiError(
      'not_found',
      `There is no concept or question "${request.of}". GET /search finds them by their words`,
    );
  }
  const nearest = (reached?.results ?? []) as unknown as Reached[];
  const ids = nearest.map(({ id }) => id);
  const { concepts, connections, kinds } = await read(db, {
    concepts: withIds('concepts', ids),
    connections: select(
      'relationships',
      allOf([isBetween(ids), ...(request.kindIds ? [isOneOf('t.type_id', request.kindIds)] : [])]),
    ),
    kinds: all('relationshipTypes'),
  });
  const conceptOf = new Map(concepts.map(({ id, value }) => [id, value]));
  const kindOf = new Map(kinds.map(({ id, value }) => [id, value]));
  return {
    start,
    concepts: nearest.flatMap(({ id, steps }) => {
      const concept = conceptOf.get(id);
      if (!concept) return [];
      const { title, description, status, topicIds } = concept;
      return [{ id, title, description, status, topicIds: [...topicIds], steps }];
    }),
    connections: connections.map(({ value }) => ({
      id: value.id,
      sourceId: value.sourceId,
      says: connectionPhrase(value, kindOf.get(value.typeId), true),
      targetId: value.targetId,
      kindId: value.typeId,
      directed: value.directed,
    })),
    total: nearest[0]?.total ?? 0,
  };
}
