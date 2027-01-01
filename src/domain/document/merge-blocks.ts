import type { DocBlock } from '../entities/document';
import { BOX_NOTE_BLOCK, DIAGRAM_BLOCK } from './diagrams';
import { DRAWING_BLOCK } from './drawings';
import { inlineToText } from './inline-text';
import { mergeNotes } from './notes-in-text';
import { inlineContent } from './plain-text';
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

const hasDiagram = ({ type, children }: DocBlock): boolean =>
  type === DIAGRAM_BLOCK || children.some(hasDiagram);

/** Without what is nested in it. */
const alone = (block: DocBlock): DocBlock => ({ ...block, children: [] });

/**
 * Both have changed the same diagram, layer or note. Everything about it comes from the side that has changed it: one can have renamed a layer while the other one
 * made its picture smaller. When both have given it another name, it says both, because it can only have one.
 */
function combineParts(base: DocBlock | undefined, mine: DocBlock, theirs: DocBlock): DocBlock {
  const join = (a: string, b: string) => [...new Set([a, b])].filter(Boolean).join(' / ');
  const choose = <T>(before: T, own: T, other: T, both: () => T): T => {
    if (isSameContent(own, other) || isSameContent(other, before)) return own;
    return isSameContent(own, before) ? other : both();
  };
  const title = mine.type === DIAGRAM_BLOCK ? 'name' : 'caption';
  const props: DocBlock['props'] = {};
  for (const key of Object.keys({ ...theirs.props, ...mine.props })) {
    const [own, other] = [mine.props[key], theirs.props[key]];
    const value = choose(base?.props[key], own, other, () =>
      key === title ? join(String(own ?? ''), String(other ?? '')) : own,
    );
    if (value !== undefined) props[key] = value;
  }
  const combined = { ...mine, props };
  if (mine.type !== BOX_NOTE_BLOCK) return combined;
  const content = choose<DocBlock['content']>(base?.content, mine.content, theirs.content, () => {
    const [a, b] = [mine, theirs].map((block) => inlineToText(inlineContent(block)).trim());
    return [{ type: 'text', text: join(a!, b!), styles: {} }];
  });
  return { ...combined, content };
}

/**
 * A diagram is not one piece like other blocks: two notes of it, or a note and the name of a layer, are often changed at the same time, also within one tab. Two
 * versions of the whole diagram would show the same drawings twice. So what is in it is combined one by one, and the same goes for blocks around a diagram.
 */
function combineInside(
  /** Undefined when nobody knows which side has changed it, because both have moved it here. */
  base: DocBlock | undefined,
  mine: DocBlock,
  theirs: DocBlock,
  isPart: boolean,
): DocBlock[] {
  const [own, other] = [alone(mine), alone(theirs)];
  const isDiagram = mine.type === DIAGRAM_BLOCK;
  const children = combine(base?.children ?? [], mine.children, theirs.children, isDiagram);
  const isChanged = (block: DocBlock) => !base || !isSameContent(block, alone(base));
  if (isSameContent(own, other) || !isChanged(other)) return [{ ...own, children }];
  if (!isChanged(own)) return [{ ...other, children }];
  if (isDiagram || isPart) return [{ ...combineParts(base, own, other), children }];
  return [{ ...own, children }, other];
}

/**
 * Combines two versions of a document that were both derived from `base`. Text is never lost:
 * when both sides changed the same block, both versions are kept, one below the other, and a block
 * that one side deleted remains if the other side changed it. A note is changed on its own, also while
 * somebody else writes in the same block.
 */
export const mergeBlocks = (
  base: readonly DocBlock[],
  mine: readonly DocBlock[],
  theirs: readonly DocBlock[],
): DocBlock[] =>
  withUniqueIds(combine(base, mine, theirs, false), [base, mine, theirs].flatMap(allIds));

function combine(
  base: readonly DocBlock[],
  mine: readonly DocBlock[],
  theirs: readonly DocBlock[],
  isInDiagram: boolean,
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
    const isPart = isInDiagram && [DRAWING_BLOCK, BOX_NOTE_BLOCK].includes(own.type);
    if (own.type === other.type && (isPart || hasDiagram(own) || hasDiagram(other))) {
      return combineInside(original, own, other, isPart);
    }
    const withBoth = original && mergeNotes(original, own, other);
    return withBoth ? [withBoth] : [own, other];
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
