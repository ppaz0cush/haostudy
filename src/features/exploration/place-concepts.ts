import { forceLayout, suggestNodeSize, type Id, type LayoutLink } from '@/domain';
import { centerOf, type Box } from '@/features/graph-canvas';

type Size = Pick<Box, 'width' | 'height'>;
export type Placement = ReadonlyMap<Id, Box>;

/**
 * Finds a place for every concept; the first one is the center. What is on screen already stays
 * where it is, so that expanding does not cost orientation. Only when most of the concepts are
 * new is everything arranged again.
 */
export function placeConcepts(
  concepts: readonly { id: Id; title: string; distance: number; size?: Size }[],
  links: readonly LayoutLink[],
  current: Placement,
): Placement {
  const known = concepts.map(({ id }) => id).filter((id) => current.has(id));
  const added = concepts.length - known.length;
  if (added === 0) {
    return known.length === current.size
      ? current
      : new Map(known.map((id) => [id, current.get(id)!]));
  }
  const keepInPlace = known.length > added;
  return forceLayout(
    concepts.map(({ id, title, distance, size }) => {
      const box = keepInPlace ? current.get(id) : undefined;
      return {
        id,
        ...(box ? { ...box, ...centerOf(box) } : (size ?? suggestNodeSize(title))),
        ...(keepInPlace ? { fixed: box !== undefined } : { fixed: distance === 0, ring: distance }),
      };
    }),
    links,
  );
}
