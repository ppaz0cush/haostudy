import { COLUMN, COLUMN_LIST } from '../document/columns';
import type { Id } from '../entities';
import type { DocBlock } from '../entities/document';

/*
 * Columns are only a place. So that a change can be taken back in one of them while somebody has written in the other one, their blocks are looked at like all others: one after the other, with
 * an empty list and empty columns as marks between them.
 */

const endOf = (listId: Id): Id => `${listId}:end`;
const alone = (block: DocBlock): DocBlock => ({ ...block, children: [] });
const shapeOf = ({ children }: DocBlock): string => children.map(({ id }) => id).join();

/** The lists that all versions have, with the same columns in them. */
export function listsInAll(versions: readonly (readonly DocBlock[])[]): ReadonlySet<Id> {
  const [first = new Map<Id, string>(), ...others] = versions.map(
    (blocks) =>
      new Map(
        blocks.flatMap((block) =>
          block.type === COLUMN_LIST ? [[block.id, shapeOf(block)] as const] : [],
        ),
      ),
  );
  return new Set(
    [...first].flatMap(([id, shape]) =>
      others.every((other) => other.get(id) === shape) ? id : [],
    ),
  );
}

export const layOpen = (blocks: readonly DocBlock[], lists: ReadonlySet<Id>): DocBlock[] =>
  blocks.flatMap((block) =>
    block.type === COLUMN_LIST && lists.has(block.id)
      ? [
          alone(block),
          ...block.children.flatMap((column) => [alone(column), ...column.children]),
          { ...alone(block), id: endOf(block.id) },
        ]
      : [block],
  );

/** Null when the marks do not stand as they did: somebody has moved the columns themselves. */
export function putTogether(
  blocks: readonly DocBlock[],
  lists: ReadonlySet<Id>,
  now: readonly DocBlock[],
): DocBlock[] | null {
  const shapes = new Map(now.map((block) => [block.id, shapeOf(block)]));
  const result: DocBlock[] = [];
  let list: DocBlock | null = null;
  for (const block of blocks) {
    const isList = block.type === COLUMN_LIST;
    if (isList && list && block.id === endOf(list.id)) {
      if (shapeOf(list) !== shapes.get(list.id)) return null;
      list = null;
    } else if (isList && lists.has(block.id)) {
      if (list) return null;
      list = { ...block, children: [] };
      result.push(list);
    } else if (!list) {
      if (block.type === COLUMN || block.id.endsWith(':end')) return null;
      result.push(block);
    } else if (block.type === COLUMN) list.children.push({ ...block, children: [] });
    else {
      const column = list.children.at(-1);
      if (!column) return null;
      column.children.push(block);
    }
  }
  return list ? null : result;
}
