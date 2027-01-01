import { bendFor } from './edge-geometry';

/** What goes between the same two things is bent, so that it stays apart. */
export function spread<T extends { from: string; to: string }>(
  arrows: readonly T[],
): (T & { bend: number })[] {
  const pairOf = ({ from, to }: T) => [from, to].toSorted().join(' ');
  const pairs = Map.groupBy(arrows, pairOf);
  return arrows.map((arrow) => {
    const pair = pairs.get(pairOf(arrow))!;
    // The bend is counted from the direction in which it is drawn, so it is mirrored for the other one.
    const mirrored = arrow.from > arrow.to ? -1 : 1;
    return { ...arrow, bend: bendFor(pair.indexOf(arrow), pair.length) * mirrored };
  });
}
