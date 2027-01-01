import type { DocBlock } from '../entities/document';
import { COLUMN, COLUMN_LIST, withFittingColumns } from './columns';
import { mergeMarks } from './merge-marks';
import { mergeNotes } from './notes-in-text';
import { isSameContent } from './same-content';

const byId = (blocks: readonly DocBlock[]) => new Map(blocks.map((block) => [block.id, block]));

const allIds = (blocks: readonly DocBlock[]): string[] =>
  blocks.flatMap(({ id, children }) => [id, ...allIds(children)]);

/**
 * Gives a block that occurs again an id of its own. That is the second version of a block, or a
 * block that one side changed while the other one moved it into another block.
 */
export function withUniqueIds(
  blocks: readonly DocBlock[],
  usedIds: readonly string[] = [],
): DocBlock[] {
  const used = new Set(usedIds);
  const seen = new Set<string>();
  const unique = (block: DocBlock): DocBlock => {
    let { id } = block;
    for (let number = 2; seen.has(id) || (id !== block.id && used.has(id)); number++) {
      id = `${block.id}-${number}`;
    }
    seen.add(id);
    return { ...block, id, children: block.children.map(unique) };
  };
  return blocks.map(unique);
}

/**
 * Combines two versions of a document that were both derived from `base`. Text is never lost:
 * when both sides changed the same block, both versions are kept, one below the other, and a block
 * that one side deleted remains if the other side changed it. A note is changed on its own, also while
 * somebody else writes in the same block, and so are links, styles and the blocks that are indented below it or stand in a column.
 */
export const mergeBlocks = (
  base: readonly DocBlock[],
  mine: readonly DocBlock[],
  theirs: readonly DocBlock[],
): DocBlock[] =>
  withUniqueIds(
    withFittingColumns(combine(base, mine, theirs)),
    [base, mine, theirs].flatMap(allIds),
  );

const isPlace = ({ type }: DocBlock): boolean => type === COLUMN || type === COLUMN_LIST;

const alone = (block: DocBlock): DocBlock => ({ ...block, children: [] });

/** One block with what both have changed. Null when two are needed for that. */
function joinAlone(base: DocBlock, mine: DocBlock, theirs: DocBlock): DocBlock | null {
  if (isSameContent(theirs, base)) return mine;
  if (isSameContent(mine, base)) return theirs;
  return mergeNotes(base, mine, theirs) ?? mergeMarks(base, mine, theirs);
}

function combine(
  base: readonly DocBlock[],
  mine: readonly DocBlock[],
  theirs: readonly DocBlock[],
): DocBlock[] {
  const before = byId(base);
  const here = byId(mine);
  const there = byId(theirs);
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
    if (!original) return [own, other];
    // What is indented below a block is not a part of its words, and both can have changed it in other places.
    const children = combine(original.children, own.children, other.children);
    if (isPlace(original) && own.type === original.type && other.type === original.type) {
      // There are no words of which both versions would have to stay.
      const { props } = isSameContent(own.props, original.props) ? other : own;
      return [{ ...own, props, children }];
    }
    const joined = joinAlone(alone(original), alone(own), alone(other));
    return joined ? [{ ...joined, children }] : [{ ...own, children }, alone(other)];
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
