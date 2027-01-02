import { createExtension } from '@blocknote/core';
import type { Node } from '@tiptap/pm/model';
import { NodeSelection, Plugin } from '@tiptap/pm/state';

/** Words of a line can go on in another one. Those of code and of a table cannot, and nothing with a format can go on in code. */
const isLine = ({ type }: Node): boolean => type.spec.content === 'inline*';

/** The content of the next block, however deep it is. */
function findNext(doc: Node, from: number): Node | null {
  let next: Node | null = null;
  doc.nodesBetween(from, doc.content.size, (node) => {
    if (!next && node.type.isInGroup('blockContent')) next = node;
    return !next;
  });
  return next;
}

/**
 * Keeps blocks that a single key would take away together with their words:
 *
 * - Delete at the end of a line brings the words of the next one into it. Where that is impossible, BlockNote deletes them: a whole table or all code below a line, and every line below code. They
 *   stay here, as with Backspace from the other side, and only an empty line goes.
 * - Letters do nothing while a drawing is chosen. The emoji window of Windows writes without a key: the browser would put that in the place of the drawing, and join the lines around it.
 */
export const keepBlocks = createExtension({
  key: 'keepBlocks',
  keyboardShortcuts: {
    Delete: ({ editor }) => {
      const { doc, selection } = editor.prosemirrorState;
      const { $from: place, empty: isCursor } = selection;
      const line = place.parent;
      const isAtEnd = line.isTextblock && place.parentOffset === line.content.size;
      if (!isCursor || !isAtEnd || place.node(-1).type.name !== 'blockContainer') return false;
      const next = findNext(doc, place.after());
      if (!next?.textContent || (isLine(line) && isLine(next))) return false;
      const { block } = editor.getTextCursorPosition();
      if (line.content.size === 0 && block.children.length === 0) editor.removeBlocks([block]);
      return true;
    },
  },
  prosemirrorPlugins: [
    new Plugin({
      props: {
        handleDOMEvents: {
          beforeinput({ state }, event) {
            if (!(state.selection instanceof NodeSelection) || event.inputType !== 'insertText') {
              return false;
            }
            event.preventDefault();
            return true;
          },
        },
      },
    }),
  ],
});
