import { useInternalNode, type EdgeProps, type InternalNode } from '@xyflow/react';
import { createContext, use } from 'react';
import { cn } from '@/shared/lib/cn';
import { edgeGeometry, type ShapedBox } from '@/shared/lib/edge-geometry';
import { Signs } from '../nodes/Signs';
import type { ArrowEdge, ThingNode } from './nodes';

export const ArrowNoteContext = createContext<
  (id: string, anchor: Element, isWriting: boolean) => void
>(() => {});

/** Of something that is only drawn. A line between two concepts is solid, whatever its kind looks like elsewhere. */
export const DASHES = '7 5';

function boxOf(node: InternalNode<ThingNode>): ShapedBox {
  const { x, y } = node.internals.positionAbsolute;
  const { shape } = node.data;
  return { x, y, width: node.width ?? 0, height: node.height ?? 0, shape };
}

/** An arrow that always begins and ends where it is shortest. */
export function ArrowView({ id, source, target, data, selected }: EdgeProps<ArrowEdge>) {
  const onNote = use(ArrowNoteContext);
  const from = useInternalNode<ThingNode>(source);
  const to = useInternalNode<ThingNode>(target);
  if (!from || !to || !data) return null;
  const { words, color, isDrawn, isDirected, note, bend, isActive, showsWords } = data;
  const { path, label, end, angle } = edgeGeometry(boxOf(from), boxOf(to), bend, isDirected);
  const isStrong = selected || isActive;
  const lines = words.split('\n').slice(0, 5);
  return (
    <g data-tone={color} className={cn('relationship', isStrong && 'relationship-strong')}>
      <path
        d={path}
        className="react-flow__edge-interaction"
        fill="none"
        strokeOpacity={0}
        strokeWidth={16}
      />
      <path
        d={path}
        fill="none"
        strokeWidth={selected ? 2.5 : isStrong ? 2 : 1.4}
        strokeDasharray={isDrawn ? DASHES : undefined}
        className="relationship-line"
      />
      {isDirected && (
        <path
          d="M0,0 L-9,-4 L-9,4 Z"
          transform={`translate(${end.x},${end.y}) rotate(${angle})`}
          className="relationship-arrow"
        />
      )}
      <text
        x={label.x}
        y={label.y}
        textAnchor="middle"
        dominantBaseline="middle"
        className={cn(
          'relationship-label',
          showsWords || isStrong ? '' : 'relationship-label-hover',
        )}
      >
        {lines.map((line, index) => (
          <tspan key={index} x={label.x} dy={`${index === 0 ? (1 - lines.length) * 0.6 : 1.2}em`}>
            {line}
          </tspan>
        ))}
      </text>
      <Signs
        x={label.x + 8}
        y={label.y + (words ? 16 + (lines.length - 1) * 7 : 0)}
        name={words || 'this arrow'}
        note={note}
        conceptId={null}
        onNote={(anchor, isWriting) => onNote(id, anchor, isWriting)}
      />
    </g>
  );
}
