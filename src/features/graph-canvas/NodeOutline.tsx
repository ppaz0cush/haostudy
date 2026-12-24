import type { NodeShape } from '@/domain';
import { cn } from '@/shared/lib/cn';

const POLYGONS: Partial<Record<NodeShape, string>> = {
  diamond: '50,1 99,50 50,99 1,50',
  hexagon: '12,2 88,2 99,50 88,98 12,98 1,50',
};

const ROUNDING: Partial<Record<NodeShape, string>> = {
  rounded: 'rounded-lg',
  rectangle: 'rounded-xs',
  pill: 'rounded-full',
  ellipse: 'rounded-[50%]',
};

/** The colored outline behind a node's title. */
export function NodeOutline({ shape, dashed }: { shape: NodeShape; dashed?: boolean }) {
  const polygon = POLYGONS[shape];
  if (!polygon) {
    return (
      <div
        className={cn(
          'concept-outline absolute inset-0 border-[1.5px] border-tone-line bg-tone-bg',
          ROUNDING[shape],
          dashed && 'border-dashed',
        )}
      />
    );
  }
  return (
    <svg
      aria-hidden
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      className="concept-outline absolute inset-0 size-full overflow-visible"
    >
      <polygon
        points={polygon}
        className="fill-tone-bg stroke-tone-line"
        strokeWidth={1.5}
        strokeDasharray={dashed ? '4 3' : undefined}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
