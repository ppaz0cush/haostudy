import { createReactBlockSpec } from '@blocknote/react';
import { use } from 'react';
import type { DocBlock, Id } from '@/domain';
import { PluggedPart } from '@/shared/ui/PluggedPart';
import { TextPlaceContext } from './open-diagram';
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
              ? (changed) => editor.updateBlock(block.id, { props: changed as never })
              : null
          }
        />
      ),
      toExternalHTML: ({ block }) => <p>{inWords(block.props as BlockProps)}</p>,
    },
  )();

interface PluggedBlockProps {
  /** Of the `PageBlock`. */
  id: string;
  blockId: Id;
  props: DocBlock['props'];
  onChange: ((props: Partial<BlockProps>) => void) | null;
}

/** Nothing for a block that is not in this workspace. */
export function PluggedBlock({ id, blockId, props, onChange }: PluggedBlockProps) {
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
        />
      </PluggedPart>
    </div>
  );
}
