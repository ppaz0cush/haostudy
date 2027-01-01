import { copyText } from '@/data';
import { isEmptyDocument, type DocBlock, type Id } from '@/domain';
import { IS_NEW } from '@/shared/config/space';
import { reasonOf } from '@/shared/lib/format';
import { toast } from '@/shared/ui/toast';
import { openAroundCursor } from './cursor';
import { toEditor, type DocumentEditor, type EditorBlock } from './editor-schema';
import { PAGE_BLOCKS, type Beginning, type BlockProps } from './page-blocks';
import type { StartingText } from './starting-texts';
import type { TextSteps } from './text-steps';

const isEmptyLine = ({ content, children }: EditorBlock) =>
  Array.isArray(content) && content.length === 0 && children.length === 0;

/** Whether nothing was written and nothing chosen, not even a heading. Asked with every key, so it must not read the text. */
export function isUntouched(editor: DocumentEditor): boolean {
  const lines = editor.prosemirrorState.doc.firstChild;
  const [line] = lines?.childCount === 1 ? lines.children : [];
  return (
    line?.childCount === 1 &&
    line.firstChild?.type.name === 'paragraph' &&
    line.firstChild.content.size === 0
  );
}

/**
 * Inserts a copy of the template at the cursor, as one step for undo, and puts the cursor where there is something to
 * write first. Says whether it is there.
 */
export async function insertTemplate(
  editor: DocumentEditor,
  { name, documentId }: StartingText,
  { steps, pageOf }: { steps: TextSteps; pageOf: Id | null },
): Promise<boolean> {
  try {
    const blocks = documentId ? await copyText(documentId) : [];
    // The user may have left the page meanwhile.
    if (!editor.domElement) return false;
    if (isEmptyDocument(blocks)) {
      toast({
        title: `“${name}” is empty`,
        description: IS_NEW
          ? 'Open it and write what new pages begin with.'
          : 'Write in it under Settings, Templates.',
      });
      return false;
    }
    if (pageOf) await renewPlugged(blocks, { steps, pageOf });
    if (!editor.domElement) return false;
    editor.transact(() => {
      const { block } = editor.getTextCursorPosition();
      const inserted = isEmptyLine(block)
        ? editor.replaceBlocks([block], toEditor(blocks)).insertedBlocks
        : editor.insertBlocks(toEditor(blocks), block, 'after');
      startWriting(editor, inserted as EditorBlock[]);
    });
    editor.focus();
    openAroundCursor(editor);
    return true;
  } catch (error) {
    toast({ title: `“${name}” could not be inserted`, description: reasonOf(error) });
    return false;
  }
}

/** A question of a template is not shared by all pages that begin with it: each gets its own. */
async function renewPlugged(
  blocks: DocBlock[],
  { steps, pageOf }: { steps: TextSteps; pageOf: Id },
): Promise<void> {
  const inOrder = (list: DocBlock[]): DocBlock[] =>
    list.flatMap((block) => [block, ...inOrder(block.children)]);
  const renewed: { block: DocBlock; beginning: Beginning }[] = [];
  for (const block of inOrder(blocks)) {
    const beginning = await PAGE_BLOCKS.find(block.type)?.renew?.(block.props as BlockProps, pageOf);
    if (beginning) renewed.push({ block, beginning });
  }
  if (renewed.length === 0) return;
  steps.run({
    label: 'Copy what belongs to the template',
    change: (tx, contents) => {
      for (const { block, beginning } of renewed) {
        block.props = { ...block.props, ...beginning.make(tx, contents) };
      }
    },
  });
}

function startWriting(editor: DocumentEditor, inserted: EditorBlock[]): void {
  const inOrder = (blocks: EditorBlock[]): EditorBlock[] =>
    blocks.flatMap((block) => [block, ...inOrder(block.children)]);
  const all = inOrder(inserted);
  const line = all.find(isEmptyLine);
  // Without an empty line, Enter behind the first heading makes one.
  const place = line ?? all.find(({ type }) => type === 'heading') ?? all.at(-1);
  if (place) editor.setTextCursorPosition(place, 'end');
}
