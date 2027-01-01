import { createExtension } from '@blocknote/core';
import { Fragment, Slice, type Node, type ResolvedPos } from '@tiptap/pm/model';
import { Plugin } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { COLUMN, COLUMN_LIST } from '@/domain';

export const columnAt = (place: ResolvedPos): Node | undefined =>
  Array.from({ length: place.depth }, (_, depth) => place.node(depth)).find(
    ({ type }) => type.name === COLUMN,
  );

/** The blocks of a part of a text, which can begin and end in the middle of a column. Less than two columns are none. */
function blocksOf(part: Fragment, keepsColumns: boolean): Node[] {
  return part.content.flatMap((node) => {
    const { type, content, firstChild } = node;
    const isCutOff = type.name === 'blockContainer' && firstChild?.type.name === 'blockGroup';
    if (type.name === 'blockGroup' || type.name === COLUMN || isCutOff) {
      return blocksOf(content, keepsColumns);
    }
    if (type.name !== COLUMN_LIST) return [node];
    const columns = content.content.map((column) => blocksOf(column.content, false));
    if (!keepsColumns || columns.length < 2) return columns.flat();
    const whole = content.content.map((column, index) =>
      column.copy(Fragment.from(columns[index])),
    );
    return [node.copy(Fragment.from(whole))];
  });
}

const contains = (part: Fragment, name: string): boolean => {
  let found = false;
  part.descendants(({ type }) => {
    found ||= type.name === name;
    return !found;
  });
  return found;
};

/** How much of its first or last block is open, so that its words can become a part of the line with the cursor. */
function openIn(part: Fragment, open: number, block: Node, side: 'firstChild' | 'lastChild') {
  let node = part[side];
  for (let left = open; node && left > 0; left--) {
    if (node === block) return left;
    node = node[side];
  }
  return 0;
}

/** A part of a text, with columns that are whole. */
function withWholeColumns(slice: Slice, keepsColumns: boolean): Slice {
  const { content, openStart, openEnd } = slice;
  if (!contains(content, COLUMN)) return slice;
  const blocks = blocksOf(content, keepsColumns);
  return new Slice(
    Fragment.from(blocks),
    openIn(content, openStart, blocks[0]!, 'firstChild'),
    openIn(content, openEnd, blocks.at(-1)!, 'lastChild'),
  );
}

/** What is chosen can begin and end in the middle of a column. BlockNote would copy nothing of it then, or an empty column with it. */
function copyWholeColumns({ state: { selection } }: EditorView): void {
  const part = selection.content();
  const { content, openStart, openEnd } = withWholeColumns(part, true);
  if (content === part.content) return;
  const group = Fragment.from(selection.$from.node(1).copy(content));
  selection.content = () => new Slice(group, openStart + 1, openEnd + 1);
}

/** Columns in a column, as in a box that was dragged into it. What stands in them stays there. */
function findInner(doc: Node): { at: number; list: Node } | null {
  let inner: { at: number; list: Node } | null = null;
  const look = (parent: Node, start: number, isInside: boolean) =>
    parent.forEach((node, offset) => {
      if (inner || node.isTextblock) return;
      const at = start + offset;
      if (node.type.name === COLUMN_LIST && isInside) inner = { at, list: node };
      else look(node, at + 1, isInside || node.type.name === COLUMN);
    });
  look(doc, 0, false);
  return inner;
}

export const keepColumnsInOrder = createExtension({
  key: 'columnsInOrder',
  prosemirrorPlugins: [
    new Plugin({
      view(view) {
        const before = () => copyWholeColumns(view);
        // Before the editor, which copies as soon as the event gets to it.
        for (const type of ['copy', 'cut']) view.dom.addEventListener(type, before, true);
        return {
          destroy() {
            for (const type of ['copy', 'cut']) view.dom.removeEventListener(type, before, true);
          },
        };
      },
      // ProseMirror would tear the columns apart into which others are pasted.
      props: {
        transformPasted: (slice, view) =>
          withWholeColumns(slice, !columnAt(view.state.selection.$from)),
      },
      appendTransaction(transactions, _, { doc, tr }) {
        if (!transactions.some(({ docChanged }) => docChanged)) return null;
        for (let inner = findInner(doc); inner; inner = findInner(tr.doc)) {
          const { at, list } = inner;
          tr.replaceWith(at, at + list.nodeSize, blocksOf(Fragment.from(list), false));
        }
        return tr.docChanged ? tr : null;
      },
    }),
  ],
});
