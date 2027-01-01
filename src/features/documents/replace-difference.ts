import type { Fragment, Node } from '@tiptap/pm/model';
import type { Transaction } from '@tiptap/pm/state';
import { COLUMN_LIST } from '@/domain';
import { holdsBlocks } from './block-place';

/**
 * Turns `node`, which starts at `start`, into `next` and replaces only what differs. The cursor and
 * the undo steps belong to positions in the document, and are lost with the text around them.
 */
export function replaceDifference(tr: Transaction, start: number, node: Node, next: Node): void {
  if (node.eq(next)) return;
  if (!next.type.validContent(node.content)) {
    tr.replaceWith(start, start + node.nodeSize, next);
    return;
  }
  if (!node.hasMarkup(next.type, next.attrs, next.marks)) {
    tr.setNodeMarkup(start, next.type, next.attrs, next.marks);
  }
  if (next.isTextblock) replaceText(tr, start + 1, node, next);
  else replaceChildren(tr, start + 1, node, next);
}

function replaceText(tr: Transaction, start: number, node: Node, next: Node): void {
  if (lettersIn(node) === lettersIn(next)) return changeMarks(tr, start, node, next);
  const from = node.content.findDiffStart(next.content);
  const to = node.content.findDiffEnd(next.content);
  if (from === null || !to) return;
  // In "aa" → "aaa" the same letter is found from both sides.
  const overlap = Math.max(0, from - Math.min(to.a, to.b));
  const [end, nextEnd] = [to.a + overlap, to.b + overlap];
  let shift = 0;
  if (end === from) shift = distanceToWord(next.content, from, nextEnd);
  else if (nextEnd === from) shift = distanceToWord(node.content, from, end);
  const added = next.content.cut(from - shift, nextEnd - shift);
  tr.replaceWith(start + from - shift, start + end - shift, added);
}

const lettersIn = ({ content }: Node): string =>
  content.textBetween(0, content.size, '\n', ({ type }) => `\0${type.name}\0`);

/** The letters stay, so the steps that were made to them before can still be undone. Words that became a link are the same words. */
function changeMarks(tr: Transaction, start: number, node: Node, next: Node): void {
  next.forEach((piece, from) => {
    const to = from + piece.nodeSize;
    node.nodesBetween(from, to, ({ isInline, marks }) => {
      if (!isInline) return;
      for (const mark of marks) {
        if (!mark.isInSet(piece.marks)) tr.removeMark(start + from, start + to, mark);
      }
    });
    for (const mark of piece.marks) tr.addMark(start + from, start + to, mark);
  });
}

/**
 * "cat" → "car cat" could mean that "r ca" was added within "cat", or "car " in front of it. This
 * tells how much further to the left an added or removed piece has to begin to consist of whole words.
 */
function distanceToWord(content: Fragment, from: number, to: number): number {
  for (let distance = 0; distance <= from; distance++) {
    const [start, end] = [from - distance, to - distance];
    if (start === 0 || !/[\p{L}\p{N}]/u.test(content.textBetween(start - 1, start)))
      return distance;
    if (!content.cut(start - 1, start).eq(content.cut(end - 1, end))) break;
  }
  return 0;
}

function replaceChildren(tr: Transaction, start: number, node: Node, next: Node): void {
  const starts = [start];
  node.forEach((child, offset) => starts.push(start + offset + child.nodeSize));
  const hasIds = holdsBlocks(node) && node.type.name !== 'blockContainer';
  let pairs = hasIds
    ? findCommonBlocks(node.children, next.children)
    : pairInOrder(node.children, next.children);
  // There is no moment in which a list has less than two columns.
  if (node.type.name === COLUMN_LIST && pairs.length < 2) pairs = [];

  // From back to front, so that the positions of what comes before remain valid.
  let [end, nextEnd] = [node.childCount, next.childCount];
  for (const [index, nextIndex] of [...pairs, [-1, -1]] as const) {
    const others = next.children.slice(nextIndex + 1, nextEnd);
    tr.replaceWith(starts[index + 1]!, starts[end]!, others);
    if (index >= 0) replaceDifference(tr, starts[index]!, node.child(index), next.child(nextIndex));
    [end, nextEnd] = [index, nextIndex];
  }
}

/** Pairs of positions in the old and in the new list, starting with the last one. */
type Pairs = [index: number, nextIndex: number][];

/** Pairs the rows of a table, or the cells of a row, of which some may have been added or removed. */
function pairInOrder(children: readonly Node[], next: readonly Node[]): Pairs {
  const count = Math.min(children.length, next.length);
  let ahead = 0;
  while (ahead < count && children[ahead]!.eq(next[ahead]!)) ahead++;
  let behind = 0;
  while (behind < count - ahead && children.at(-1 - behind)!.eq(next.at(-1 - behind)!)) behind++;
  return Array.from({ length: count }, (_, index) =>
    index < behind
      ? [children.length - 1 - index, next.length - 1 - index]
      : [count - 1 - index, count - 1 - index],
  );
}

interface Match {
  index: number;
  nextIndex: number;
  previous: Match | undefined;
}

/** Pairs the blocks that are in both lists and in the same order. */
function findCommonBlocks(blocks: readonly Node[], next: readonly Node[]): Pairs {
  const positions = new Map(blocks.map((node, index) => [node.attrs.id as string, index]));
  for (const [id, newId] of findRenamedBlocks(blocks, next)) {
    positions.set(newId, positions.get(id)!);
    positions.delete(id);
  }
  /** For each length, the chain of pairs that leaves the most blocks to continue with. */
  const chains: Match[] = [];
  next.forEach((node, nextIndex) => {
    const index = positions.get(node.attrs.id as string);
    if (index === undefined) return;
    const length = chains.findLastIndex((chain) => chain.index < index) + 1;
    chains[length] = { index, nextIndex, previous: chains[length - 1] };
  });
  const pairs: Pairs = [];
  for (let match = chains.at(-1); match; match = match.previous) {
    pairs.push([match.index, match.nextIndex]);
  }
  return pairs;
}

/**
 * Enter at the start of a block leaves its id to the new line above, and its text continues under a
 * new id. The cursor and the undo steps belong to the text.
 */
function findRenamedBlocks(blocks: readonly Node[], next: readonly Node[]): [string, string][] {
  const ids = new Set(blocks.map((node) => node.attrs.id as string));
  const added = next.filter((node) => !ids.has(node.attrs.id as string));
  return blocks.flatMap((node) => {
    const now = next.find((other) => other.attrs.id === node.attrs.id);
    if (!now || now.firstChild!.eq(node.firstChild!)) return [];
    const index = added.findIndex((other) => other.firstChild!.eq(node.firstChild!));
    if (index < 0) return [];
    const [renamed] = added.splice(index, 1);
    return [[node.attrs.id as string, renamed!.attrs.id as string]];
  });
}
