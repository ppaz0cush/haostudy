import {
  buildAdjacency,
  EMPTY_DRAWING,
  GRAPH_FORMAT,
  MINDMAP_FORMAT,
  nodesIn,
  type DrawingContent,
  type Id,
} from '@/domain';
import { ApiError } from '../http/errors';
import { read } from '../shared/read';
import { all, allOf, belongsTo, isOneOf, select, withIds } from '../shared/selection';
import { describeElements, tellElements } from './excalidraw/describe';
import { describeGraph, tellGraph } from './graph/describe';
import { describeBranches, tellMindmap } from './mindmap/describe';
import type { DrawnElement } from './schema';

/** What is drawn, in a simple form that is the same for every kind of drawing. */
export function describeContent(content: DrawingContent): DrawnElement[] {
  switch (content.format) {
    case GRAPH_FORMAT:
      return describeGraph(content);
    case MINDMAP_FORMAT:
      return describeBranches(content);
    case EMPTY_DRAWING.format:
      return describeElements(content);
    default:
      throw new ApiError(
        'refused',
        `This drawing was made with “${content.format}”, whose elements HaoStudy does not know here. Only its text can be read`,
      );
  }
}

/**
 * A drawing as text, so that an AI can talk about it without seeing it: what is on it with its concepts and notes, and what connects that. `stored` is the content as the
 * database has it, also that of an earlier version. Concepts and lines are told as they are now.
 */
export async function describeDrawing(db: D1Database, stored: string): Promise<string> {
  const content = JSON.parse(stored) as DrawingContent;
  if (content.scene === null) return 'Nothing is drawn here.';
  const conceptIds = [...new Set(nodesIn(content).flatMap(({ conceptId }) => conceptId ?? []))];
  const told = await tell(db, content, conceptIds);
  return (
    told?.join('\n\n') ?? `HaoStudy knows only the words of this drawing:\n\n${content.plainText}`
  );
}

async function tell(
  db: D1Database,
  content: DrawingContent,
  conceptIds: readonly Id[],
): Promise<string[] | null> {
  const concepts = withIds('concepts', conceptIds);
  const titleOf = (found: { value: { id: Id; title: string } }[]) => {
    const titles = new Map(found.map(({ value }) => [value.id, value.title]));
    return (id: Id) => titles.get(id);
  };
  switch (content.format) {
    case GRAPH_FORMAT: {
      const found = await read(db, {
        concepts,
        lines: select(
          'relationships',
          allOf([
            belongsTo(conceptIds, 'relationships_by_source'),
            isOneOf('t.target_id', conceptIds),
          ]),
        ),
        kinds: all('relationshipTypes'),
      });
      const kinds = new Map(found.kinds.map(({ value }) => [value.id, value]));
      return tellGraph(content, {
        titleOf: titleOf(found.concepts),
        adjacency: buildAdjacency(found.lines.map(({ value }) => value)),
        kindOf: (id) => kinds.get(id),
      });
    }
    case MINDMAP_FORMAT:
      return tellMindmap(content, titleOf((await read(db, { concepts })).concepts));
    case EMPTY_DRAWING.format:
      return tellElements(content, titleOf((await read(db, { concepts })).concepts));
    default:
      return null;
  }
}
