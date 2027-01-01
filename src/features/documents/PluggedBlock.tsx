import { createReactBlockSpec } from '@blocknote/react';
import { use } from 'react';
import type { DocBlock, Id } from '@/domain';
import { PluggedPart } from '@/shared/ui/PluggedPart';
import { TextPlaceContext } from './text-place';
import type { DocumentEditor } from './editor-schema';
import { PAGE_BLOCKS, type BlockProps, type PageBlock } from './page-blocks';

/** The blocks that other features bring, as the editor needs them. */
export const createPluggedBlocks = () =>
  Object.fromEntries(PAGE_BLOCKS.all().map((block) => [block.id, createSpec(block)]));

const createSpec = ({ id, props, inWords }: PageBlock) =>
  createReactBlockSpec(
    {
      type: id,
      content: 'none',
      propSchema: Object.fromEntries(
        Object.entries(props).map(([name, value]) => [name, { default: value }]),
      ),
    },
    {
      render: ({ block, editor }) => (
        <PluggedBlock
          id={id}
          blockId={block.id}
          props={block.props as BlockProps}
          onChange={
            editor.isEditable
              ? (changed) => {
                  editor.updateBlock(block.id, { props: changed as never });
                  goOnIn(editor);
                }
              : null
          }
          onRemove={
            editor.isEditable
              ? () => {
                  editor.removeBlocks([block.id]);
                  goOnIn(editor);
                }
              : null
          }
        />
      ),
      toExternalHTML: ({ block }) => <>{inWords(block.props as BlockProps)}</>,
    },
  )();

/** The keyboard belongs to the text again, once the popup or menu in which it was changed is gone: Ctrl+Z takes it back then. */
const goOnIn = (editor: { domElement?: unknown; focus: () => void }) =>
  void setTimeout(() => editor.domElement && editor.focus());

interface PluggedBlockProps {
  /** Of the `PageBlock`. */
  id: string;
  blockId: Id;
  props: DocBlock['props'];
  onChange: ((props: Partial<BlockProps>) => void) | null;
  onRemove: (() => void) | null;
}

/** Nothing for a block that is not in this workspace. */
export function PluggedBlock({ id, blockId, props, onChange, onRemove }: PluggedBlockProps) {
  const pageOf = use(TextPlaceContext)?.ownerId ?? null;
  const block = PAGE_BLOCKS.find(id);
  if (!block) return null;
  return (
    <div contentEditable={false} className="w-full">
      <PluggedPart>
        <block.Content
          blockId={blockId}
          // What was stored before a property was added lacks it.
          props={{ ...block.props, ...props } as BlockProps}
          pageOf={pageOf}
          onChange={onChange}
          onRemove={onRemove}
        />
      </PluggedPart>
    </div>
  );
}

/** Opens what the block that is selected as a whole leads to, as a click on it does. Returns false when there is none. */
export function openSelectedBlock(editor: DocumentEditor): boolean {
  if (!editor.isFocused()) return false;
  const { block } = editor.getTextCursorPosition();
  if (!PAGE_BLOCKS.find(block.type)?.opensWithEnter) return false;
  editor.domElement?.querySelector<HTMLElement>(`[data-id="${CSS.escape(block.id)}"] a`)?.click();
  return true;
}
