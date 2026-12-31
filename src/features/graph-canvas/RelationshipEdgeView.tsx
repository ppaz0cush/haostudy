import { useInternalNode, type EdgeProps, type InternalNode } from '@xyflow/react';
import { MAX_LINES } from '@/domain';
import { cn } from '@/shared/lib/cn';
import { edgeGeometry, type ShapedBox } from '@/shared/lib/edge-geometry';
import type { ConceptNode, RelationshipEdge } from './types';

const DASHES = { solid: undefined, dashed: '7 5', dotted: '1.5 5' } as const;

function boxOf(node: InternalNode<ConceptNode>): ShapedBox {
  const { x, y } = node.internals.positionAbsolute;
  return {
    x,
    y,
    width: node.measured.width ?? node.width ?? 0,
    height: node.measured.height ?? node.height ?? 0,
    shape: node.data.shape,
  };
}

/** A line between two concepts that always attaches where it is shortest. */
export function RelationshipEdgeView({
  source,
  target,
  data,
  selected,
}: EdgeProps<RelationshipEdge>) {
  const sourceNode = useInternalNode<ConceptNode>(source);
  const targetNode = useInternalNode<ConceptNode>(target);
  if (!sourceNode || !targetNode || !data) return null;
  const { path, label, end, angle } = edgeGeometry(
    boxOf(sourceNode),
    boxOf(targetNode),
    data.bend,
    data.directed,
  );
  const strong = selected || data.active;
  const lines = data.label.split('\n').slice(0, MAX_LINES);
  return (
    <g
      data-tone={data.color}
      className={cn('relationship', strong && 'relationship-strong', data.dimmed && 'opacity-10')}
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
        strokeWidth={selected ? 2.5 : strong ? 2 : 1.4}
        strokeDasharray={DASHES[data.line]}
        strokeLinecap={data.line === 'dotted' ? 'round' : undefined}
        className="relationship-line"
      />
      {data.directed && (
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
          data.showLabel || strong ? '' : 'relationship-label-hover',
        )}
      >
        {lines.map((line, index) => (
          <tspan key={index} x={label.x} dy={`${index === 0 ? (1 - lines.length) * 0.6 : 1.2}em`}>
            {line}
          </tspan>
        ))}
      </text>
    </g>
  );
}
