import { connectionPhrase } from '@/domain';
import { isBetween } from '../lines/lines';
import { read } from '../shared/read';
import { notFound } from '../shared/references';
import { all, allOf, isOneOf, select, withIds } from '../shared/selection';
import { prepareReach, type Reached } from './reach';
import type { Graph, GraphRequest } from './schema';

export async function getGraph(db: D1Database, request: GraphRequest): Promise<Graph> {
  const { results: nearest } = await prepareReach(db, request).all<Reached>();
  if (nearest.length === 0) throw notFound('concepts', request.of);
  const ids = nearest.map(({ id }) => id);
  const { concepts, lines, kinds } = await read(db, {
    concepts: withIds('concepts', ids),
    lines: select(
      'relationships',
      allOf([isBetween(ids), ...(request.kindIds ? [isOneOf('t.type_id', request.kindIds)] : [])]),
    ),
    kinds: all('relationshipTypes'),
  });
  const conceptOf = new Map(concepts.map(({ id, value }) => [id, value]));
  const kindOf = new Map(kinds.map(({ id, value }) => [id, value]));
  return {
    start: { id: request.of, title: conceptOf.get(request.of)?.title ?? '' },
    concepts: nearest.flatMap(({ id, steps }) => {
      const concept = conceptOf.get(id);
      if (!concept) return [];
      const { title, status, topicIds } = concept;
      return [{ id, title, status, topicIds: [...topicIds], steps }];
    }),
    lines: lines.map(({ value }) => ({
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
