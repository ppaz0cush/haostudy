import { GapCursor } from '@tiptap/pm/gapcursor';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { COLUMN_LIST, documentToPlainText, type Id } from '@/domain';
import { fromEditor, type DocumentEditor, type EditorBlock } from './editor-schema';
import { contentOf, openFolded } from './show-passage';

/**
 * The block that is selected as a whole, such as a drawing. Above, below and between such blocks, the cursor can also stand where no line is yet. The editor names the block beside it then, but
 * Enter begins a line there.
 */
export function selectedBlock(editor: DocumentEditor): EditorBlock | null {
  const isSelected =
    editor.isFocused() && editor.prosemirrorState.selection instanceof NodeSelection;
  return isSelected ? editor.getTextCursorPosition().block : null;
}

/**
 * Begins the line in which the cursor stands beside a drawing or code, as Enter does there. What is pasted belongs at the block with the cursor, and without a line, the editor names one beside it, or
 * even the box that the drawing is in.
 */
export function beginLine(editor: DocumentEditor): void {
  const { selection, schema } = editor.prosemirrorState;
  if (!(selection instanceof GapCursor)) return;
  const { blockContainer, paragraph } = schema.nodes;
  const line = blockContainer!.create(null, paragraph!.create());
  editor.transact((tr) => {
    tr.insert(selection.from, line);
    tr.setSelection(TextSelection.create(tr.doc, selection.from + 2));
  });
}

/**
 * Puts the cursor below a file that was just inserted, into an empty line. The editor would leave it above, or select the
 * file and then ignore every letter. `url` is where the file is, if the block does not know it yet.
 */
export function continueBelow(editor: DocumentEditor, blockId: Id, url?: string): void {
  if (!editor.getBlock(blockId)) return;
  const next = editor.getNextBlock(blockId);
  const isEmptyLine =
    next?.type === 'paragraph' && documentToPlainText(fromEditor([next])).trim() === '';
  editor.transact((transaction) => {
    // To the undo history, this looks like a part of what inserted the file, and disappears with it.
    transaction.setMeta('appendedTransaction', transaction);
    const line = isEmptyLine
      ? next
      : editor.insertBlocks([{ type: 'paragraph' }], blockId, 'after')[0]!;
    editor.setTextCursorPosition(line, 'start');
    // At the end, because the editor does the same right after this. That way, it is not a step of its own for undo.
    if (url) editor.updateBlock(blockId, { props: { url } });
  });
}

/**
 * Puts the cursor behind the last letter, of the text or of one of its columns. False if there is nothing to go on in, as after a table or columns: that needs a new line.
 */
export function continueLastLine(editor: DocumentEditor, columnId?: string): boolean {
  const blocks = columnId ? editor.getBlock(columnId)?.children : editor.document;
  let last = blocks?.at(-1);
  while (last?.children.length && last.type !== COLUMN_LIST) last = last.children.at(-1);
  if (!last || last.type === 'codeBlock' || !Array.isArray(last.content)) return false;
  editor.setTextCursorPosition(last, 'end');
  editor.focus();
  return true;
}

/** Writes text at the cursor, a line for each Enter. When the cursor is nowhere, it goes on below everything. */
export function typeInto(editor: DocumentEditor, text: string): void {
  if (!editor.isFocused()) {
    const last = editor.document.at(-1)!;
    editor.setTextCursorPosition(editor.insertBlocks([{ type: 'paragraph' }], last, 'after')[0]!);
    editor.focus();
  }
  editor.pasteText(text);
}

/**
 * Opens the closed part that the cursor has come into. Backspace joins a line with the last one above, which may be in
 * such a part: what was written would seem to be gone.
 */
export function openAroundCursor(editor: DocumentEditor): void {
  const { block } = editor.getTextCursorPosition();
  const content = editor.domElement && contentOf(editor.domElement, block.id);
  if (content) openFolded(content);
}

/**
 * Before something is typed into an empty line. When the page has only a drawing or a divider above it, Chrome can have worked out its cursor before the line had its place, and then takes no
 * letters there, although the cursor blinks. The same cursor once more helps.
 */
export function renewCursor(): void {
  const selection = document.getSelection();
  const line = selection?.anchorNode;
  if (selection?.isCollapsed && line instanceof Element) {
    selection.collapse(line, selection.anchorOffset);
  }
}
