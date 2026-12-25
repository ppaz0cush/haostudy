import type { DocBlock } from '../entities/document';
import { isSameContent } from './same-content';

const byId = (blocks: readonly DocBlock[]) => new Map(blocks.map((block) => [block.id, block]));

const allIds = (blocks: readonly DocBlock[]): string[] =>
  blocks.flatMap(({ id, children }) => [id, ...allIds(children)]);

/**
 * Combines two versions of a document that were both derived from `base`. Text is never lost:
 * when both sides changed the same block, both versions are kept, one below the other, and a block
 * that one side deleted remains if the other side changed it.
 */
export function mergeBlocks(
  base: readonly DocBlock[],
  mine: readonly DocBlock[],
  theirs: readonly DocBlock[],
): DocBlock[] {
  const before = byId(base);
  const here = byId(mine);
  const there = byId(theirs);
  const usedIds = new Set([base, mine, theirs].flatMap(allIds));
  const copyOf = (block: DocBlock): DocBlock => {
    let number = 2;
    while (usedIds.has(`${block.id}-${number}`)) number++;
    const id = `${block.id}-${number}`;
    usedIds.add(id);
    return { ...block, id, children: block.children.map(copyOf) };
  };

  const resolve = (id: string): DocBlock[] => {
    const original = before.get(id);
    const own = here.get(id);
    const other = there.get(id);
    if (!own || !other) {
      const remaining = own ?? other;
      const wasDeletedUnchanged = original !== undefined && isSameContent(remaining, original);
      return remaining && !wasDeletedUnchanged ? [remaining] : [];
    }
    if (isSameContent(own, other) || isSameContent(other, original)) return [own];
    if (isSameContent(own, original)) return [other];
    return [own, copyOf(other)];
  };

  // Follow the side that moved blocks around; additions of the other side are filled in.
  const order = (blocks: readonly DocBlock[]) =>
    blocks.filter(({ id }) => before.has(id)).map(({ id }) => id);
  const kept = new Set(order(mine));
  const movedHere =
    order(mine).join() !==
    order(base)
      .filter((id) => kept.has(id))
      .join();
  const [leading, following] = movedHere ? [mine, theirs] : [theirs, mine];
  const ids = leading.map(({ id }) => id);
  const listed = new Set(ids);
  following.forEach(({ id }, index) => {
    if (listed.has(id)) return;
    const previous = following[index - 1];
    ids.splice(previous ? ids.indexOf(previous.id) + 1 : 0, 0, id);
    listed.add(id);
  });
  return ids.flatMap(resolve);
}
