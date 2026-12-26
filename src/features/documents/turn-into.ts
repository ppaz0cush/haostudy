import { CALLOUT_BLOCK, isFoldable, type DocBlock } from '@/domain';
import type { BlockType } from './block-types';
import { fromEditor, type DocumentEditor } from './editor-schema';
import { leaveOpen } from './left-open';

type EditorBlock = DocumentEditor['document'][number];

const levelOf = ({ type, props }: DocBlock): number =>
  type === 'heading' ? Number(props.level) || 1 : Infinity;

/** What stands below a heading on the page, up to the next one of the same or a higher level. */
function blocksBelow(siblings: readonly DocBlock[], headingId: string): DocBlock[] {
  const start = siblings.findIndex(({ id }) => id === headingId);
  if (start < 0) return [];
  const level = levelOf(siblings[start]!);
  const rest = siblings.slice(start + 1);
  const end = rest.findIndex((block) => levelOf(block) <= level);
  return end < 0 ? rest : rest.slice(0, end);
}

const siblingsOf = (editor: DocumentEditor, block: EditorBlock): EditorBlock[] =>
  editor.getParentBlock(block)?.children ?? editor.document;

/** A part is closed at first. Closing it with something inside would look as if the text was gone. */
function keepInSight(id: string, inside: readonly EditorBlock[]): void {
  if (inside.length > 0) leaveOpen(id, true);
}

/** A heading that folds has its section inside of it. */
function foldSection(editor: DocumentEditor, id: string, level: 1 | 2 | 3): void {
  editor.transact(() => {
    const block = editor.getBlock(id);
    if (!block) return;
    const isHeading = block.type === 'heading';
    const below = isHeading ? blocksBelow(fromEditor(siblingsOf(editor, block)), id) : [];
    const moved = below.map((other) => editor.getBlock(other.id)!);
    if (moved.length > 0) editor.removeBlocks(moved);
    keepInSight(id, [...block.children, ...moved]);
    editor.updateBlock(block, {
      type: 'heading',
      props: { level, isToggleable: true },
      children: [...block.children, ...moved],
    });
  });
}

/** Puts what is inside of a block below it, for one that shows everything on the same level. */
function unfoldSection(editor: DocumentEditor, id: string): void {
  editor.transact(() => {
    const block = editor.getBlock(id);
    if (!block || block.children.length === 0) return;
    const moved = block.children;
    editor.removeBlocks(moved);
    editor.insertBlocks(moved, id, 'after');
  });
}

/** Makes something else of the selected lines, without losing or rearranging what stands in them. */
export function turnInto(
  editor: DocumentEditor,
  blocks: readonly EditorBlock[],
  { type, props = {} }: BlockType,
): void {
  editor.transact(() => {
    if (type === CALLOUT_BLOCK) {
      putIntoCallout(editor, blocks);
      return;
    }
    for (const { id } of blocks) {
      const block = editor.getBlock(id);
      if (!block) continue;
      const hasContentInside = block.type === CALLOUT_BLOCK || isFoldable(block);
      if (type === 'heading' && props.isToggleable) {
        foldSection(editor, id, props.level as 1 | 2 | 3);
        continue;
      }
      if (type === 'toggleListItem' && !hasContentInside) keepInSight(id, block.children);
      editor.updateBlock(id, { type, props } as never);
      if (hasContentInside && type !== 'toggleListItem') unfoldSection(editor, id);
    }
  });
}

/** Several lines become one box, and not a box each. */
function putIntoCallout(editor: DocumentEditor, blocks: readonly EditorBlock[]): void {
  const [first, ...rest] = blocks;
  if (!first || first.type === CALLOUT_BLOCK) return;
  const nested = new Set(blocks.flatMap(({ children }) => children.map(({ id }) => id)));
  const others = rest.filter(({ id }) => !nested.has(id));
  if (others.length > 0) editor.removeBlocks(others);
  editor.updateBlock(first.id, {
    type: CALLOUT_BLOCK,
    children: [...first.children, ...others],
  });
}
