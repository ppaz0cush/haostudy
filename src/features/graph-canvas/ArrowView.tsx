import {
  useInternalNode,
  type Edge,
  type EdgeProps,
  type InternalNode,
  type Node,
} from '@xyflow/react';
import { createContext, use, type ReactNode } from 'react';
import type { ColorName, NodeShape } from '@/domain';
import { cn } from '@/shared/lib/cn';
import { DRAWN_DASHES, edgeGeometry, type ShapedBox } from '@/shared/lib/edge-geometry';

/** `type` instead of `interface` because React Flow needs an index signature. */
export type ArrowData = {
  words: string;
  color: ColorName;
  /** Only drawn, and so dashed. A line between two concepts is solid, whatever its kind looks like elsewhere. */
  isDrawn: boolean;
  isDirected: boolean;
  note: string;
  bend: number;
  /** It stands out with its words, because one of its ends is selected. */
  isActive: boolean;
  showsWords: boolean;
  isDimmed?: boolean;
};
export type ArrowEdge = Edge<ArrowData, 'arrow'>;

/** Shows that an arrow has a note, at this place of the canvas. It is a part of an SVG. */
type ShowSign = (sign: {
  id: string;
  x: number;
  y: number;
  name: string;
  note: string;
}) => ReactNode;
export const ArrowSignContext = createContext<ShowSign>(() => null);

type ShapedNode = Node<{ shape: NodeShape }>;

function boxOf(node: InternalNode<ShapedNode>): ShapedBox {
  const { x, y } = node.internals.positionAbsolute;
  const { shape } = node.data;
  return { x, y, width: node.width ?? 0, height: node.height ?? 0, shape };
}

/** An arrow that always begins and ends where it is shortest. */
export function ArrowView({ id, source, target, data, selected }: EdgeProps<ArrowEdge>) {
  const showSign = use(ArrowSignContext);
  const from = useInternalNode<ShapedNode>(source);
  const to = useInternalNode<ShapedNode>(target);
  if (!from || !to || !data) return null;
  const { words, color, isDrawn, isDirected, note, bend, isActive, showsWords, isDimmed } = data;
  const { path, label, end, angle } = edgeGeometry(boxOf(from), boxOf(to), bend, isDirected);
  const isStrong = selected || isActive;
  const lines = words.split('\n').slice(0, 5);
  return (
    <g
      data-tone={color}
      className={cn('relationship', isStrong && 'relationship-strong', isDimmed && 'opacity-10')}
    >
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
        strokeDasharray={isDrawn ? DRAWN_DASHES : undefined}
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
      {note &&
        showSign({
          id,
          x: label.x + 8,
          y: label.y + (words ? 16 + (lines.length - 1) * 7 : 0),
          name: words || 'this arrow',
          note,
        })}
    </g>
  );
}
