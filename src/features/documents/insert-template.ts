import { copyText } from '@/data';
import { isEmptyDocument, type DocBlock, type Id, type Tx } from '@/domain';
import { reasonOf } from '@/shared/lib/format';
import { toast } from '@/shared/ui/toast';
import { openAroundCursor } from './cursor';
import type { DocumentEditor } from './editor-schema';
import { PAGE_BLOCKS, type Beginning, type BlockProps } from './page-blocks';
import type { StartingText } from './starting-texts';
import { isEmptyLine, type TextSteps } from './text-steps';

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
 * Inserts a copy of the template at the cursor, as one step for undo with everything that belongs to it, and puts the cursor where there is something to write first.
 */
export async function insertTemplate(
  editor: DocumentEditor,
  { name, documentId }: StartingText,
  {
    steps,
    pageOf,
    also,
  }: {
    steps: TextSteps;
    pageOf: Id;
    /** What changes with it in the same step. */
    also?: ((tx: Tx) => void) | undefined;
  },
): Promise<void> {
  try {
    const blocks = documentId ? await copyText(documentId) : [];
    const renewed = await renewPlugged(blocks, pageOf);
    // The user may have left the page meanwhile.
    if (!editor.domElement) return;
    if (isEmptyDocument(blocks)) {
      toast({
        title: `“${name}” is empty`,
        description: 'Open it and write what new pages begin with.',
      });
      return;
    }
    const inserted = steps.putBlocks('Insert template', (tx, contents) => {
      also?.(tx);
      for (const { block, beginning } of renewed) {
        block.props = { ...block.props, ...beginning.make(tx, contents) };
      }
      return blocks;
    });
    startWriting(editor, inserted);
    editor.focus();
    openAroundCursor(editor);
  } catch (error) {
    toast({ title: `“${name}” could not be inserted`, description: reasonOf(error) });
  }
}

interface Renewed {
  block: DocBlock;
  beginning: Beginning;
}

/** A question of a template is not shared by all pages that begin with it: each gets its own. */
async function renewPlugged(blocks: readonly DocBlock[], pageOf: Id): Promise<Renewed[]> {
  const renewed: Renewed[] = [];
  for (const block of inOrder(blocks)) {
    const { renew } = PAGE_BLOCKS.find(block.type) ?? {};
    const beginning = await renew?.(block.props as BlockProps, pageOf);
    if (beginning) renewed.push({ block, beginning });
  }
  return renewed;
}

const inOrder = (blocks: readonly DocBlock[]): DocBlock[] =>
  blocks.flatMap((block) => [block, ...inOrder(block.children)]);

function startWriting(editor: DocumentEditor, inserted: readonly DocBlock[]): void {
  const all = inOrder(inserted);
  // Without an empty line, Enter behind the first heading makes one.
  const place = all.find(isEmptyLine) ?? all.find(({ type }) => type === 'heading') ?? all.at(-1);
  if (place && editor.getBlock(place.id)) editor.setTextCursorPosition(place.id, 'end');
}
