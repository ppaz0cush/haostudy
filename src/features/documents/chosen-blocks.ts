import { COLUMN, COLUMN_LIST } from '@/domain';
import { columnAt } from './column-content';
import type { DocumentEditor, EditorBlock } from './editor-schema';

/**
 * The chosen blocks. In several columns, BlockNote names the later ones as a whole, with lines that are not chosen.
 * @param opensLists for what is done with every line, also if the columns are chosen together with what is around them.
 */
export function chosenBlocks(
  editor: DocumentEditor,
  { opensLists = false } = {},
): EditorBlock[] | undefined {
  const blocks = editor.getSelection()?.blocks;
  const isOpened = ({ type }: EditorBlock) =>
    type === COLUMN || (opensLists && type === COLUMN_LIST);
  if (!blocks?.some(isOpened)) return blocks;
  const chosen = new Set<unknown>();
  editor.transact(({ doc, selection: { from, to } }) =>
    doc.nodesBetween(from, to, (node) => void chosen.add(node.attrs.id)),
  );
  const open = (block: EditorBlock): EditorBlock[] =>
    block.type === COLUMN || block.type === COLUMN_LIST
      ? block.children.filter(({ id }) => chosen.has(id)).flatMap(open)
      : [block];
  return blocks.flatMap((block) => (isOpened(block) ? open(block) : [block]));
}

/** BlockNote cannot drag what is chosen in several columns. So only the block is dragged whose handle it is. */
export function dragFromOneColumn(editor: DocumentEditor, blockId: string): void {
  const { $from, $to } = editor.prosemirrorState.selection;
  const [first, last] = [columnAt($from), columnAt($to)];
  if (first && last && first !== last) editor.setTextCursorPosition(blockId);
}
