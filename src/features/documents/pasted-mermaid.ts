import { Selection } from '@tiptap/pm/state';
import {
  isMermaidLink,
  MERMAID_BLOCK,
  pastedMermaid,
  readMermaidLink,
  type PastedDiagram,
} from '@/domain';
import type { DocumentEditor } from './editor-schema';
import { startUndoStep } from './MentionMenu';

/**
 * Turns code of Mermaid, or a link to a diagram at mermaid.live, into a diagram. Null when it is something else. A link is only read after a moment, and when that is impossible, it stays one.
 */
export function pasteMermaid(editor: DocumentEditor, text: string): Promise<void> | true | null {
  const diagram = pastedMermaid(text);
  if (diagram) {
    insertDiagram(editor, text, diagram);
    return true;
  }
  // Selected words become a link.
  if (!isMermaidLink(text) || !editor.prosemirrorState.selection.empty) return null;
  return readMermaidLink(text).then((code) => {
    // The page may have been left.
    if (!editor.domElement) return;
    if (code === null) editor.pasteText(text);
    else insertDiagram(editor, text, { code, name: '' });
  });
}

/** First the text as it is, and then the diagram in its place. So one Ctrl+Z brings back what was pasted. */
function insertDiagram(editor: DocumentEditor, text: string, props: PastedDiagram): void {
  const { $from } = editor.prosemirrorState.selection;
  editor.pasteText(text);
  const { doc, selection } = editor.prosemirrorState;
  // Beside a drawing or code, the cursor can stand where no line is yet. Then there is one now.
  const from = $from.parent.isTextblock ? $from.pos : Selection.near(doc.resolve($from.pos)).from;
  const { to } = selection;
  startUndoStep(editor);
  editor.transact((tr) => {
    tr.delete(from, to);
    const { block: line } = editor.getTextCursorPosition();
    const diagram = { type: MERMAID_BLOCK, props } as never;
    const isEmptyLine =
      line.type === 'paragraph' && line.content.length === 0 && line.children.length === 0;
    // As with “/”: he goes on writing below it.
    if (isEmptyLine) editor.insertBlocks([diagram], line, 'before');
    else {
      const [, next] = editor.insertBlocks([diagram, { type: 'paragraph' }], line, 'after');
      if (next) editor.setTextCursorPosition(next);
    }
  });
}
