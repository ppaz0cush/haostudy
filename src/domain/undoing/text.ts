import type { Id } from '../entities';
import type { DocBlock } from '../entities/document';
import { referencedDrawingIds } from '../document/drawings';
import { withUniqueIds } from '../document/merge-blocks';
import { isEmptyDocument } from '../document/plain-text';
import { isSameContent } from '../document/same-content';

const byId = (blocks: readonly DocBlock[]) => new Map(blocks.map((block) => [block.id, block]));

/** All blocks, also those inside of others. */
const allOf = (blocks: readonly DocBlock[]): DocBlock[] =>
  blocks.flatMap((block) => [block, ...allOf(block.children)]);

const idsOf = (blocks: readonly DocBlock[]): Id[] => allOf(blocks).map(({ id }) => id);

const withoutChildren = (block: DocBlock): DocBlock => ({ ...block, children: [] });

/** Blocks without some that are somewhere else already, wherever they are inside of others. */
const without = (blocks: readonly DocBlock[], ids: ReadonlySet<Id>): DocBlock[] =>
  blocks
    .filter(({ id }) => !ids.has(id))
    .map((block) => ({ ...block, children: without(block.children, ids) }));

interface Options {
  /** Drawings that somebody else has changed. A block that shows one of them stays. */
  touchedDrawings?: ReadonlySet<Id>;
  /** What an earlier attempt could not take back. Everything else is done, and may have been written since. */
  only?: ReadonlySet<Id> | null;
}

/**
 * Takes back what has turned the text `from` into `to`, although others have written in it since. A block is one piece with
 * everything inside of it, and it goes back only if it is still as it was left. So nothing that somebody else has written is
 * ever lost, and what was there before is there again. `stayed` names the blocks that both have changed.
 */
export function takeBackText(
  from: readonly DocBlock[],
  to: readonly DocBlock[],
  now: readonly DocBlock[],
  { touchedDrawings, only = null }: Options = {},
): { blocks: DocBlock[]; stayed: Id[] } {
  // Otherwise, one of two blocks with the same id would be forgotten.
  const before = withUniqueIds(from);
  const after = withUniqueIds(to);
  const current = withUniqueIds(now);
  const [old, left] = [byId(before), byId(after)];
  const stayed = new Set<Id>();
  const blocks = new Map<Id, DocBlock>();
  const returning = new Set<Id>();
  const copied = new Set<Id>();

  for (const block of current) {
    const { id } = block;
    const [original, changed] = [old.get(id), left.get(id)];
    if (only && !only.has(id)) blocks.set(id, block);
    else if (!changed) {
      const source = sourceOfCopy(block, old, left);
      if (source) copied.add(source);
      else blocks.set(id, block);
    } else if (isSameContent(changed, original)) blocks.set(id, block);
    else if (!isSameContent(block, changed)) {
      blocks.set(id, block);
      const isAllHis = !original && isEmptyDocument([changed]);
      if (!isAllHis && !isSameContent(block, original)) stayed.add(id);
    } else if (original) returning.add(id);
    else if (referencedDrawingIds([block]).some((drawing) => touchedDrawings?.has(drawing))) {
      blocks.set(id, block);
      stayed.add(id);
    }
  }
  // The other version of it was written by somebody else, and the one that is taken back has just gone.
  for (const id of copied) stayed.delete(id);

  const written = writtenBy(before, after);
  for (const block of blocks.values()) {
    if (only ? only.has(block.id) : !stayed.has(block.id)) {
      if (allOf([block]).some(written)) stayed.add(block.id);
    }
  }
  const present = new Set(idsOf([...blocks.values()]));
  for (const id of returning) {
    if (present.has(id)) continue;
    blocks.set(id, { ...old.get(id)!, children: without(old.get(id)!.children, present) });
  }

  for (const id of idsOf([...blocks.values()])) present.add(id);
  const [known, seen] = [new Set(idsOf(after)), new Set(idsOf(current))];
  /** What has disappeared by the change or by taking it back, but not because somebody else has deleted it. */
  const missingIn = (
    candidates: readonly DocBlock[],
    parent?: 'outermost' | 'returns',
  ): DocBlock[] =>
    candidates.flatMap((block) => {
      const { id, children } = block;
      if (present.has(id)) return missingIn(children);
      if (parent === 'returns') return missingIn(children, 'returns');
      if (!seen.has(id) && (parent !== 'outermost' || only || known.has(id))) {
        return missingIn(children);
      }
      const back = { ...block, children: without(children, present) };
      return [back, ...missingIn(children, 'returns')];
    });
  const order = before.flatMap((block) => {
    const missing = missingIn([block], 'outermost');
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
  return { blocks: ids.flatMap((id) => blocks.get(id) ?? []), stayed: [...stayed] };
}

/** Tells of a block whether its own words are those that `after` has brought, without looking at what is inside of it. */
function writtenBy(before: readonly DocBlock[], after: readonly DocBlock[]) {
  const [had, has] = [byId(allOf(before)), byId(allOf(after))];
  return (block: DocBlock): boolean => {
    const [original, changed] = [had.get(block.id), has.get(block.id)];
    if (!changed || !isSameContent(withoutChildren(block), withoutChildren(changed))) return false;
    if (!original) return !isEmptyDocument([withoutChildren(changed)]);
    return !isSameContent(withoutChildren(original), withoutChildren(changed));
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
