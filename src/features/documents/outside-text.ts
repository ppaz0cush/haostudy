import { createExtension } from '@blocknote/core';
import { closeHistory, redoDepth, undoDepth } from '@tiptap/pm/history';
import type { Node } from '@tiptap/pm/model';
import { Plugin, PluginKey, type EditorState, type Transaction } from '@tiptap/pm/state';
import { findContents, locate, type Place } from './block-place';
import {
  findUnwanted,
  moveLost,
  moveUnwanted,
  putBack,
  removeUnwanted,
  takeLost,
  type LostPiece,
  type UnwantedBlock,
} from './put-back';
import { replaceDifference } from './replace-difference';

/**
 * Text that was written elsewhere, or the place from which some was deleted. Steps that were made
 * here before do not know that, so undoing or redoing them can reverse it, for example by bringing
 * back a block as it was before it was moved.
 */
interface OutsideText extends Place {
  /** How many of the steps that can be undone and redone are older than the text. */
  undoable: number;
  redoable: number;
}

/** An undo or redo that has to be corrected. */
interface Mistake {
  /** Which of the steps in the history it was, counted from the first one. */
  step: number;
  before: Node;
  /** The document before the step was made, if something was written elsewhere since then. */
  start: Node | undefined;
  /** What to do about it: remove these blocks and put back these pieces, or show this document. */
  unwanted: UnwantedBlock[];
  lost: LostPiece[];
  expected: Node | undefined;
}

/** What an undo or redo has led to. The opposite of it leads back, whatever was corrected. */
interface Correction {
  step: number;
  before: Node;
  after: Node;
}

interface OutsideState {
  texts: OutsideText[];
  /** The ids of blocks that were removed elsewhere. */
  removed: ReadonlySet<string>;
  /** The document before each step was made, and after that before it was last undone or redone. */
  starts: ReadonlyMap<number, Node>;
  mistake: Mistake | undefined;
  corrections: Correction[];
}

const key = new PluginKey<OutsideState>('outsideText');

/** For changes that were not made here: they cannot be undone here, and undo does not remove them. */
export function markAsOutside(tr: Transaction): Transaction {
  // What is typed next would otherwise be undone together with what was typed before.
  closeHistory(tr);
  // Turning an address into a link is up to the one who writes it.
  return tr.setMeta(key, true).setMeta('addToHistory', false).setMeta('preventAutolink', true);
}

export const isOutside = (tr: Transaction): boolean => tr.getMeta(key) === true;

/** Restores what was done elsewhere if undo or redo has reversed it. */
export const keepOutsideText = createExtension({
  key: 'keepOutsideText',
  prosemirrorPlugins: [
    new Plugin<OutsideState>({
      key,
      state: {
        init: () => ({
          texts: [],
          removed: new Set(),
          starts: new Map(),
          mistake: undefined,
          corrections: [],
        }),
        apply: (tr, value, state) => {
          if (isOutside(tr)) return followOutside(tr, value, state);
          if (!tr.docChanged) return value;
          const history = getHistory(tr);
          return history
            ? followHistory(tr, value, state, history.redo)
            : followTyping(tr, value, state);
        },
      },
      view: () => ({
        // Not in `appendTransaction`: the history would take the correction for a part of the undo.
        update(view) {
          const { mistake } = key.getState(view.state)!;
          if (!mistake) return;
          const { before, start, unwanted, lost, expected } = mistake;
          const tr = markAsOutside(view.state.tr);
          const show = (doc: Node) => replaceDifference(tr, 0, tr.doc.firstChild!, doc.firstChild!);
          if (expected) {
            show(expected);
          } else {
            removeUnwanted(tr, unwanted);
            for (const piece of lost) putBack(tr, piece);
            if (start && losesText(start, before, tr.doc)) show(before);
          }
          view.dispatch(tr);
        },
      }),
    }),
  ],
});

const getHistory = (tr: Transaction) => tr.getMeta('history$') as { redo: boolean } | undefined;

function followOutside(tr: Transaction, value: OutsideState, state: EditorState): OutsideState {
  const [undoable, redoable] = [undoDepth(state), redoDepth(state)];
  const { mistake } = value;
  const { texts } = followTexts(tr, value.texts, state);
  if (undoable + redoable > 0) {
    texts.push(...findChanged(tr).map((place) => ({ ...place, undoable, redoable })));
  }
  const removed = new Set(value.removed);
  const corrections = [...value.corrections];
  if (mistake) corrections.push({ step: mistake.step, before: mistake.before, after: tr.doc });
  else for (const id of findContents(tr.before).keys()) removed.add(id);
  for (const id of findContents(tr.doc).keys()) removed.delete(id);
  return { ...value, texts, removed, mistake: undefined, corrections };
}

function followTyping(tr: Transaction, value: OutsideState, state: EditorState): OutsideState {
  const { mistake } = value;
  const { texts } = followTexts(tr, value.texts, state);
  if (tr.getMeta('appendedTransaction')) {
    const moved = mistake && {
      ...mistake,
      unwanted: moveUnwanted(mistake.unwanted, tr),
      lost: mistake.lost.map((piece) => moveLost(piece, tr)),
    };
    return { ...value, texts, mistake: moved };
  }
  const step = undoDepth(state) + 1;
  return {
    ...value,
    texts,
    starts: new Map(value.starts).set(step, tr.before),
    mistake,
    // What was undone before cannot be redone any more.
    corrections: value.corrections.filter((correction) => correction.step < step),
  };
}

function followHistory(
  tr: Transaction,
  value: OutsideState,
  state: EditorState,
  redo: boolean,
): OutsideState {
  const { corrections } = value;
  const { texts, lost } = followTexts(tr, value.texts, state);
  const step = undoDepth(state) + (redo ? 1 : 0);
  const start = value.starts.get(step);
  if (start) lost.push(...findDropped(tr, start));
  const unwanted = findUnwanted(tr, value.removed);
  const expected = corrections.findLast(
    (correction) => correction.step === step && correction.after.eq(tr.before),
  )?.before;
  const outdated = texts.length > 0 ? start : undefined;
  const isCorrect = expected
    ? expected.eq(tr.doc)
    : lost.length + unwanted.length === 0 && !(outdated && losesText(outdated, tr.before, tr.doc));
  return {
    ...value,
    texts,
    starts: new Map(value.starts).set(step, tr.before),
    mistake: isCorrect
      ? undefined
      : { step, before: tr.before, start: outdated, unwanted, lost, expected },
  };
}

/** Follows what was written elsewhere, and finds what an undo or redo has removed of it. */
function followTexts(
  tr: Transaction,
  known: readonly OutsideText[],
  state: EditorState,
): { texts: OutsideText[]; lost: LostPiece[] } {
  const history = getHistory(tr);
  const older = new Set<OutsideText>();
  const texts = known.flatMap((text) => {
    const undoable = Math.min(text.undoable, undoDepth(state));
    const redoable = Math.min(text.redoable, redoDepth(state));
    if (undoable + redoable === 0) return [];
    const isOlder = history && (history.redo ? redoable > 0 : undoable === undoDepth(state));
    // A step that is undone can be redone, and the other way around.
    const moved = !isOlder ? 0 : history.redo ? 1 : -1;
    const next = { ...text, undoable: undoable + moved, redoable: redoable - moved };
    if (isOlder) older.add(next);
    return [next];
  });
  const lost: LostPiece[] = [];
  if (texts.length === 0) return { texts, lost };

  const before = findContents(tr.before);
  const after = findContents(tr.doc);
  texts.forEach((text, index) => {
    const position = after.get(text.blockId);
    if (position !== undefined && tr.doc.nodeAt(position)!.eq(text.content)) return;
    const previous = before.get(text.blockId);
    // It was deleted here before, and may come back.
    if (previous === undefined || !tr.before.nodeAt(previous)!.eq(text.content)) return;

    const { place, isKept } = findAgain(tr, text, previous, position !== undefined);
    if (older.has(text) && !isKept) lost.push(takeLost(tr, text, previous));
    else if (place) texts[index] = { ...text, ...place };
  });
  return { texts, lost };
}

/** Where a piece of a block is now, and whether what was done there elsewhere is still the same. */
function findAgain(
  tr: Transaction,
  { content, from, to }: Place,
  previous: number,
  isBlockThere: boolean,
): { place: Place | null; isKept: boolean } {
  const move = (position: number, side: number) => tr.mapping.mapResult(previous + position, side);
  // Undoing Enter takes the block away, but its text is still there, at the end of the line above.
  const isJoined = !isBlockThere && content.isTextblock;
  const first = isJoined ? Math.max(from, 1) : from;
  const last = isJoined ? Math.min(to, content.nodeSize - 1) : to;
  if (first < last) {
    const [start, end] = [move(first, 1).pos, move(last, -1).pos];
    const place = start < end ? locate(tr.doc, start, end) : null;
    const before = tr.before.slice(previous + first, previous + last);
    return { place, isKept: place !== null && tr.doc.slice(start, end).eq(before) };
  }
  // Text that was deleted elsewhere only comes back when the whole block is replaced by a former one.
  const isReplaced = move(0, 1).deletedAcross && move(content.nodeSize, -1).deletedAcross;
  const { pos } = move(first, -1);
  return { place: locate(tr.doc, pos, pos), isKept: !isBlockThere || !isReplaced };
}

/**
 * Undoing a move takes the block away and brings it back where it was. When that place has changed
 * elsewhere, the second half fails. A block that is older than a step does not go away with it.
 */
function findDropped(tr: Transaction, start: Node): LostPiece[] {
  const after = findContents(tr.doc);
  const older = findContents(start);
  return [...findContents(tr.before)].flatMap(([blockId, position]) => {
    if (after.has(blockId) || !older.has(blockId)) return [];
    const content = tr.before.nodeAt(position)!;
    return [takeLost(tr, { blockId, content, from: 0, to: content.nodeSize }, position)];
  });
}

/**
 * Whether text that is older than the step is gone after undoing it. To undo that a line was joined to
 * another one, the history removes it there, and then cannot insert it where it was if that place is
 * gone. Such a step stays as it is.
 */
function losesText(start: Node, before: Node, after: Node): boolean {
  const textOf = (node: Node) => node.textBetween(0, node.content.size, '\n');
  const [textBefore, textAfter] = [textOf(before), textOf(after)];
  const isLost = (text: string) => textBefore.includes(text) && !textAfter.includes(text);
  return [...findContents(start).values()].some((position) => {
    const text = textOf(start.nodeAt(position)!);
    if (textAfter.includes(text)) return false;
    // The line may have been split elsewhere since then, so that only some of its words are in danger.
    return isLost(text) || text.split(/\s+/).some(isLost);
  });
}

/** The pieces that a transaction has written, one for each paragraph, cell or picture, and the places in a table where rows or cells were deleted. */
function findChanged(tr: Transaction): Place[] {
  const places: Place[] = [];
  tr.mapping.maps.forEach((map, index) => {
    const later = tr.mapping.slice(index + 1);
    map.forEach((oldStart, oldEnd, newStart, newEnd) => {
      const [start, end] = [later.map(newStart, -1), later.map(newEnd, 1)];
      const { tableRole } = tr.doc.resolve(start).parent.type.spec;
      const gap = start === end && tableRole ? locate(tr.doc, start, end) : null;
      if (gap) places.push(gap);
      tr.doc.nodesBetween(start, end, (node, position) => {
        if (!node.isTextblock && !(node.isLeaf && node.isBlock)) return true;
        let from = Math.max(start, position);
        let to = node.isLeaf ? position + 1 : Math.min(end, position + node.nodeSize - 1);
        if (oldStart < oldEnd && start < end && from > position) {
          // "The" → "This" replaces only "e", but undo must not remove the first letters either.
          // Letters next to a place where something was only deleted are not from elsewhere.
          const text = node.textBetween(0, node.content.size, '', ' ');
          from -= /[\p{L}\p{N}]*$/u.exec(text.slice(0, from - position - 1))![0].length;
          to += /^[\p{L}\p{N}]*/u.exec(text.slice(to - position - 1))![0].length;
        }
        const place = from <= to && locate(tr.doc, from, to);
        if (place) places.push(place);
        return false;
      });
    });
  });
  return places;
}
