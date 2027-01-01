import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import { Plus } from 'lucide-react';
import { createContext, use } from 'react';
import { shownLines, type ColorName, type Id, type NodeShape } from '@/domain';
import { NodeOutline } from '@/features/graph-canvas';
import { cn } from '@/shared/lib/cn';

/** `type` instead of `interface` because React Flow needs an index signature. */
type ExploredData = {
  title: string;
  color: ColorName;
  shape: NodeShape;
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
  const { title, color, shape, isDimmed, isCenter, more } = data;
  return (
    <div
      data-tone={color}
      data-testid={`node-${id}`}
      className={cn(
        'relative flex size-full cursor-pointer items-center justify-center px-2.5 text-tone-fg',
        isDimmed && 'opacity-20',
        selected && 'concept-selected',
        isCenter && 'concept-focus',
      )}
    >
      <NodeOutline shape={shape} dashed={false} />
      <span
        className="pointer-events-none relative line-clamp-3 min-w-0 text-center leading-tight font-medium break-words whitespace-pre-line"
        style={{ WebkitLineClamp: Math.max(3, shownLines(title)) }}
      >
        {title}
      </span>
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
