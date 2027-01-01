import type { Id } from '../entities';
import type { DocBlock } from '../entities/document';
import { BOX_NOTE_BLOCK, DIAGRAM_BLOCK } from '../document/diagrams';
import { referencedDrawingIds } from '../document/drawings';
import { withUniqueIds } from '../document/merge-blocks';
import { mergeNotes } from '../document/notes-in-text';
import { isEmptyDocument, notesOf } from '../document/plain-text';
import { isSameContent } from '../document/same-content';
import { allOf, byId, isSameAlone } from './text-blocks';
import { outermost, withMissingWords, withWordsOfOthers, writtenBetween } from './text-remains';
import { rescueWords } from './text-rescue';

const idsOf = (blocks: readonly DocBlock[]): Id[] => allOf(blocks).map(({ id }) => id);

/** Blocks without some that are somewhere else already, wherever they are inside of others. */
const without = (blocks: readonly DocBlock[], ids: ReadonlySet<Id>): DocBlock[] =>
  blocks.filter(({ id }) => !ids.has(id)).map((block) => withChildren(block, ids));

/** A block with those of its children that are not somewhere else already. */
const withChildren = (block: DocBlock, ids: ReadonlySet<Id>): DocBlock =>
  block.children.length > 0 ? { ...block, children: without(block.children, ids) } : block;

/**
 * Most blocks are the same in all versions of a text. They become the same object, because taking the words out of a block
 * takes the longest, and is only done once for each.
 */
const sharing = (
  blocks: readonly DocBlock[],
  ...versions: readonly ReadonlyMap<Id, DocBlock>[]
): DocBlock[] =>
  blocks.map((block) => {
    const written = JSON.stringify(block);
    const same = versions
      .map((version) => version.get(block.id))
      .find((other) => other && JSON.stringify(other) === written);
    if (same) return same;
    if (block.children.length === 0) return block;
    return { ...block, children: sharing(block.children, ...versions) };
  });

interface Options {
  /** The text when somebody has asked for it, if some of it was taken back already. */
  pressed?: readonly DocBlock[];
  /** Drawings that somebody else has changed. A block that shows one of them stays. */
  touchedDrawings?: ReadonlySet<Id>;
  /** What an earlier attempt could not take back. Everything else is done, and may have been written since. */
  only?: ReadonlySet<Id> | null;
}

export interface TextTakenBack {
  blocks: DocBlock[];
  /** The blocks in it that are not as they were before, because somebody else has written in them or needs them. */
  stayed: Id[];
  /** As they were before: blocks that the change has written anew, and that somebody has deleted since. Their words are nowhere. */
  deleted: DocBlock[];
}

/**
 * Takes back what has turned the text `from` into `to`, although others have written in it since. A block is one piece with
 * everything inside of it, and it goes back only if it is still as it was left. So nothing that somebody else has written is
 * ever lost, and what was there before is there again. Whatever is not as it was before is named.
 */
export function takeBackText(
  from: readonly DocBlock[],
  to: readonly DocBlock[],
  now: readonly DocBlock[],
  options: Options = {},
): TextTakenBack {
  const { settled, stayed, deleted } = takeBackInDiagrams(from, to, now, options);
  if (settled.size === 0) return takeBackBlocks(from, to, now, options);
  // For everything else, these blocks have never been different.
  const settle = (blocks: readonly DocBlock[]) =>
    blocks.map((block) => settled.get(block.id) ?? block);
  const { pressed } = options;
  const rest = takeBackBlocks(settle(from), settle(to), settle(now), {
    ...options,
    ...(pressed && { pressed: settle(pressed) }),
  });
  return {
    blocks: rest.blocks,
    stayed: [...new Set([...rest.stayed, ...stayed])],
    deleted: [...rest.deleted, ...deleted],
  };
}

/**
 * A diagram consists of layers and notes that are written one by one, so it is not one piece as other blocks are: when the user has written in one note, what was
 * done to another one can still be taken back. The same goes for the blocks around a diagram. Returns how these blocks are in the end.
 */
function takeBackInDiagrams(
  from: readonly DocBlock[],
  to: readonly DocBlock[],
  now: readonly DocBlock[],
  options: Options,
): { settled: Map<Id, DocBlock>; stayed: Id[]; deleted: DocBlock[] } {
  const settled = new Map<Id, DocBlock>();
  const stayed: Id[] = [];
  const deleted: DocBlock[] = [];
  const [had, left] = [byId(from), byId(to)];
  const pressed = byId(options.pressed ?? now);
  for (const block of now) {
    const [original, changed] = [had.get(block.id), left.get(block.id)];
    if (!original || !changed || isSameContent(original, changed)) continue;
    if (![original, changed, block].some(hasDiagram)) {
      const isOpen = !options.only || allOf([block]).some(({ id }) => options.only?.has(id));
      // Whoever has written in a block since keeps that, and the notes of the change go, or the other way round.
      const apart =
        isOpen && !isSameContent(block, changed) && mergeNotes(changed, original, block);
      if (!apart) continue;
      settled.set(block.id, apart);
      const own = new Set(allOf([original]).flatMap(notesOf));
      const written = allOf([changed]).flatMap(notesOf).filter((note) => !own.has(note));
      if (allOf([apart]).flatMap(notesOf).some((note) => written.includes(note))) stayed.push(block.id);
      continue;
    }
    const inside = takeBackText(original.children, changed.children, block.children, {
      ...options,
      pressed: (pressed.get(block.id) ?? block).children,
    });
    const isAsLeft = isSameAlone(block, changed);
    if (!isAsLeft && !isSameAlone(original, changed)) stayed.push(block.id);
    settled.set(block.id, { ...(isAsLeft ? original : block), children: inside.blocks });
    stayed.push(...inside.stayed);
    deleted.push(...inside.deleted);
  }
  return { settled, stayed, deleted };
}

const hasDiagram = ({ type, children }: DocBlock): boolean =>
  type === DIAGRAM_BLOCK || type === BOX_NOTE_BLOCK || children.some(hasDiagram);

function takeBackBlocks(
  from: readonly DocBlock[],
  to: readonly DocBlock[],
  now: readonly DocBlock[],
  { pressed = now, touchedDrawings, only = null }: Options = {},
): TextTakenBack {
  // Otherwise, one of two blocks with the same id would be forgotten.
  const before = withUniqueIds(from);
  const had = byId(allOf(before));
  const after = sharing(withUniqueIds(to), had);
  const written = byId(allOf(after));
  const current = sharing(withUniqueIds(now), written, had);
  const atFirst = pressed === now ? current : pressed;
  const versions = { before, after, current, had, left: written };
  const [old, left] = [byId(before), byId(after)];
  const isOpen = (block: DocBlock) => !only || allOf([block]).some(({ id }) => only.has(id));
  const blocks = new Map<Id, DocBlock>();
  const returning = new Set<Id>();
  /** Both have changed something in them. */
  const shared = new Set<Id>();
  /** Somebody else has written these, and what is taken back is beside them. */
  const copied = new Set<Id>();

  for (const block of current) {
    const { id } = block;
    const [original, changed] = [old.get(id), left.get(id)];
    if (!isOpen(block)) blocks.set(id, block);
    else if (!changed) {
      const source = sourceOfCopy(block, old, left);
      if (source) copied.add(source);
      else blocks.set(id, block);
    } else if (isSameContent(changed, original)) blocks.set(id, block);
    else if (!isSameContent(block, changed)) {
      blocks.set(id, block);
      const isAllHis = !original && isEmptyDocument([changed]);
      if (!isAllHis && !isSameContent(block, original)) shared.add(id);
    } else if (original) returning.add(id);
    else if (referencedDrawingIds([block]).some((drawing) => touchedDrawings?.has(drawing))) {
      blocks.set(id, block);
    }
  }

  const present = new Set(idsOf([...blocks.values()]));
  for (const id of [...returning, ...copied]) {
    const original = old.get(id);
    if (!original || present.has(id)) continue;
    blocks.set(id, withChildren(original, present));
  }

  for (const id of idsOf([...blocks.values()])) present.add(id);
  const seen = new Set(idsOf(current));
  /** What has disappeared by the change or by taking it back, but not because somebody else has deleted it. */
  const missingIn = (candidates: readonly DocBlock[], isInside = false): DocBlock[] =>
    candidates.flatMap((block) => {
      const { id, children } = block;
      if (present.has(id)) return missingIn(children);
      if (isInside) return missingIn(children, true);
      if (!seen.has(id) && (only || versions.left.has(id))) return missingIn(children);
      const back = withChildren(block, present);
      return [back, ...missingIn(children, true)];
    });
  const order = before.flatMap((block) => {
    const missing = missingIn([block]);
    for (const one of missing) blocks.set(one.id, one);
    return [...new Set([block.id, ...missing.map(({ id }) => id)])];
  });

  const shown = current.map(({ id }) => id);
  const wasReordered = !only && isMoved(before, after) && !isMoved(after, current);
  // What was replaced returns to the place of what has replaced it.
  const ids = wasReordered
    ? fillIn(order, shown)
    : fillIn(
        shown,
        fillIn(
          after.map(({ id }) => id),
          order,
        ),
      );
  const rescued = rescueWords(
    versions,
    atFirst,
    ids.flatMap((id) => blocks.get(id) ?? []),
  );
  const result = ids.flatMap((id) => [
    ...[blocks.get(id) ?? []].flat(),
    ...(rescued.get(id) ?? []),
  ]);

  const isWritten = writtenBetween(versions);
  const looked = result.filter(isOpen);
  const missing = withMissingWords(versions, result).filter(({ id }) => !only || only.has(id));
  const isThere = byId(allOf(result));
  const stayed = new Set([
    ...looked
      .flatMap((block) => {
        // Beside a copy that is gone, only what the change has written is still from it.
        const isHis = copied.has(block.id);
        const concerned = outermost(
          [block],
          (one) => isWritten(one) && (!isHis || isSameAlone(one, versions.left.get(one.id))),
        );
        return concerned.length > 0 || isHis || !shared.has(block.id) ? concerned : [block];
      })
      .map(({ id }) => id),
    ...(only?.size === 0 ? [] : withWordsOfOthers(versions, result, isOpen)),
    ...missing.map(({ id }) => id).filter((id) => isThere.has(id)),
    ...[...rescued.values()].flat().map(({ id }) => id),
  ]);
  return {
    blocks: result,
    stayed: [...stayed],
    deleted: missing.filter(({ id }) => !isThere.has(id)),
  };
}

/**
 * When a tab had unsaved changes in the same block, both versions were kept, and one of them got the id "<id>-2" (`mergeBlocks`).
 * Returns the id if this is the version that is to be taken back.
 */
function sourceOfCopy(
  block: DocBlock,
  before: ReadonlyMap<Id, DocBlock>,
  after: ReadonlyMap<Id, DocBlock>,
): Id | null {
  const id = block.id.replace(/-\d+$/, '');
  const changed = id === block.id || before.has(block.id) ? undefined : after.get(id);
  if (!changed || isSameContent(changed, before.get(id))) return null;
  return isSameContent(anonymous(block), anonymous(changed)) ? id : null;
}

const anonymous = (block: DocBlock): DocBlock => ({
  ...block,
  id: '',
  children: block.children.map(anonymous),
});

/** Whether the blocks that both have are in another order. */
function isMoved(from: readonly DocBlock[], to: readonly DocBlock[]): boolean {
  const [had, has] = [byId(from), byId(to)];
  const kept = from.filter(({ id }) => has.has(id));
  return to.filter(({ id }) => had.has(id)).some(({ id }, index) => kept[index]?.id !== id);
}

/** Adds to `ids` what else there is in `source`, each after what it follows there. */
function fillIn(ids: readonly Id[], source: readonly Id[]): Id[] {
  const known = new Set(ids);
  const added = new Map<Id, { before: Id[]; after: Id[] }>();
  let last: Id | null = null;
  let waiting: Id[] = [];
  for (const id of source) {
    if (known.has(id)) {
      if (!added.has(id)) added.set(id, { before: waiting, after: [] });
      waiting = [];
      last = id;
    } else if (last === null) waiting.push(id);
    else added.get(last)!.after.push(id);
  }
  return [
    ...ids.flatMap((id) => [...(added.get(id)?.before ?? []), id, ...(added.get(id)?.after ?? [])]),
    ...waiting,
  ];
}
