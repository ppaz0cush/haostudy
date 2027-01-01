import { z } from '@hono/zod-openapi';
import { getGraph } from '../../graph/graph';
import { graphQuery, type Graph } from '../../graph/schema';
import { readAddress } from '../pages';
import { fitting, MAX_ANSWER, withShortTexts } from '../size';
import { defineTool } from '../tool';

const { of, depth, direction, limit } = graphQuery.shape;
const ROOM_FOR_WORDS = 200;

/** Only the nearest concepts if there is no room for all, and the lines between those. */
function nearest({ start, concepts, lines, total }: Graph) {
  const all = concepts.map((concept) => ({
    concept: withShortTexts(concept, ROOM_FOR_WORDS),
    lines: [] as { id: string; reads: string }[],
  }));
  const places = new Map(concepts.map(({ id }, place) => [id, place]));
  for (const { id, sourceId, says, targetId } of lines) {
    const [source, target] = [places.get(sourceId)!, places.get(targetId)!];
    // It only has a meaning together with the later one of both.
    all[Math.max(source, target)]!.lines.push({
      id,
      reads: `${all[source]!.concept.title} ${says} ${all[target]!.concept.title}`,
    });
  }
  const kept = fitting(all, MAX_ANSWER - 1_000);
  return {
    start: withShortTexts(start, ROOM_FOR_WORDS),
    concepts: kept.map(({ concept }) => concept),
    lines: kept.flatMap((one) => one.lines),
    total,
  };
}

export const getGraphTool = defineTool({
  name: 'get_graph',
  title: 'Around a concept',
  description: `What is around a concept, over one or several lines: the nearest concepts first, and all lines between them as sentences ("Cache-aside uses Redis"). Use it to understand how things belong together, whatever drawing they are on. For the page of one of them, and for the notes on its lines, use fetch.

\`total\` says how many concepts there are; when that is more than you got, set a higher \`limit\`, or ask for one \`direction\` or some \`kindIds\`.`,
  effect: 'reads',
  input: z.strictObject({
    of: of.max(2_000),
    depth,
    direction,
    kindIds: z.array(z.string()).max(200).optional().meta({
      description: 'Only follow lines of these kinds. get_overview has their ids',
    }),
    limit,
  }),
  covers: ['GET /graph'],
  async run({ env, origin }, { kindIds, ...request }) {
    const graph = await getGraph(env.DB, {
      ...request,
      of: readAddress(request.of, origin)?.id ?? request.of,
      kindIds: kindIds?.length ? kindIds : undefined,
    });
    return nearest(graph);
  },
});
