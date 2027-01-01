import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { Plus } from 'lucide-react';
import { createContext, use } from 'react';
import type { ColorName, Id } from '@/domain';
import { NODE_TEXT } from '@/features/drawings';
import { NodeOutline } from '@/features/graph-canvas';
import { cn } from '@/shared/lib/cn';

/** `type` instead of `interface` because React Flow needs an index signature. */
type ExploredData = {
  /** Its name with the breaks that it gets in its width. */
  words: string;
  color: ColorName;
  isDimmed: boolean;
  isCenter: boolean;
  /** Connected concepts that are not on the canvas. */
  more: number;
};
export type ExploredNode = Node<ExploredData, 'concept'>;

/** Brings what is connected to this concept and not yet there. */
export const ExpandContext = createContext<(conceptId: Id) => void>(() => {});

export function ExploredConcept({ id, data, selected }: NodeProps<ExploredNode>) {
  const expand = use(ExpandContext);
  const { words, color, isDimmed, isCenter, more } = data;
  return (
    <div
      data-tone={color}
      data-testid={`node-${id}`}
      className={cn(
        'relative flex size-full cursor-pointer items-center justify-center text-tone-fg',
        isDimmed && 'opacity-20',
        selected && 'concept-selected',
        isCenter && 'concept-focus',
      )}
      style={{
        fontSize: NODE_TEXT.size,
        fontWeight: NODE_TEXT.weight,
        lineHeight: `${NODE_TEXT.line}px`,
      }}
    >
      <NodeOutline shape="rounded" dashed={false} />
      <span className="pointer-events-none relative text-center whitespace-pre">{words}</span>
      {more > 0 && (
        <button
          type="button"
          title={`Show ${more} more connected concepts`}
          onClick={(event) => {
            event.stopPropagation();
            expand(id);
          }}
          className="nodrag absolute -top-2.5 -right-2.5 z-10 flex h-5 min-w-5 items-center justify-center gap-px rounded-full border border-line-strong bg-raised px-1 text-2xs font-semibold text-fg-muted shadow-sm hover:text-fg"
        >
          <Plus size={9} strokeWidth={3} aria-hidden />
          {more}
        </button>
      )}
      <Handle type="source" position={Position.Top} className="concept-anchor" />
      <Handle type="target" position={Position.Top} className="concept-anchor" />
    </div>
  );
}
