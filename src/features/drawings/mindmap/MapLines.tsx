import { memo } from 'react';
import type { ColorName, Mindmap } from '@/domain';
import { edgeGeometry } from '@/shared/lib/edge-geometry';
import type { Colors } from '../colors';
import type { LivePictureProps } from '../engine';
import { SignShapes } from '../nodes/SignShapes';
import type { Knowledge } from '../knowledge';
import { connectionsOn, type Drawn } from './knowledge';
import { curveBetween, type PlacedBranch } from './layout';

const DASHES = { solid: undefined, dashed: '6 5', dotted: '1.5 5' } as const;

const asBox = ({ x, y, width, height }: PlacedBranch) =>
  ({ x, y, width, height, shape: 'rectangle' }) as const;

interface MapLinesProps {
  map: Mindmap;
  placed: readonly PlacedBranch[];
  knowledge: Knowledge;
  colors: Colors;
  /** What belongs to this branch stands out. */
  activeId?: string | null;
  chosenId?: string | null;
  onChoose?: (id: string, at: { x: number; y: number }) => void;
  onNote?: LivePictureProps['onNote'];
}

/** The lines of all branches, and the connections between them. Goes into an SVG. */
export function MapLines({
  map,
  placed,
  knowledge,
  colors,
  activeId = null,
  chosenId = null,
  onChoose,
  onNote,
}: MapLinesProps) {
  const byId = new Map(placed.map((item) => [item.branch.id, item]));
  const { drawn, labels, behindLabels } = connectionsOn(map, knowledge);
  const branches = placed.flatMap((item) => {
    const above = byId.get(item.parentId ?? '');
    return above && !item.branch.isLoose ? [{ item, curve: curveBetween(above, item) }] : [];
  });
  return (
    <>
      {drawn.map((one) => {
        const [from, to] = [byId.get(one.from), byId.get(one.to)];
        if (!from || !to) return null;
        const { id, bend, isDirected } = one;
        const shape = edgeGeometry(asBox(from), asBox(to), bend, isDirected);
        const isActive = id === chosenId || one.from === activeId || one.to === activeId;
        return (
          <ConnectionLine
            key={id}
            {...one}
            path={shape.path}
            endX={shape.end.x}
            endY={shape.end.y}
            angle={shape.angle}
            isActive={isActive}
            colors={colors}
            onChoose={onChoose}
          />
        );
      })}
      {drawn.map(({ id, from, to, bend, text, note }) => {
        const [start, end] = [byId.get(from), byId.get(to)];
        if (!start || !end || !note) return null;
        const { label } = edgeGeometry(asBox(start), asBox(end), bend, false);
        return (
          <SignShapes
            key={id}
            x={label.x + 8}
            y={label.y + (text ? 15 : 0)}
            name={text || 'this line'}
            note={note}
            conceptId={null}
            colors={colors}
            {...(onNote && { onNote: (anchor, isWriting) => onNote(id, anchor, isWriting) })}
          />
        );
      })}
      {branches.map(({ item, curve }) => (
        <BranchLine key={item.branch.id} path={curve.path} tone={item.tone} colors={colors} />
      ))}
      {branches.map(({ item: { branch }, curve }) => {
        const label = labels.get(branch.id);
        const behind = behindLabels.get(branch.id);
        return (
          label && (
            <Label
              key={branch.id}
              text={label}
              x={curve.x}
              y={curve.y}
              colors={colors}
              onChoose={
                onChoose &&
                behind &&
                ((event) => onChoose(behind, { x: event.clientX, y: event.clientY }))
              }
            />
          )
        );
      })}
    </>
  );
}

/** The words of what is active, in front of everything. */
export function ActiveLabels({
  map,
  placed,
  knowledge,
  colors,
  activeId,
  chosenId,
}: Required<Omit<MapLinesProps, 'onChoose' | 'onNote'>>) {
  const byId = new Map(placed.map((item) => [item.branch.id, item]));
  return connectionsOn(map, knowledge).drawn.map(({ id, from, to, text, bend, tone }) => {
    const [start, end] = [byId.get(from), byId.get(to)];
    if (!start || !end || !text || !(id === chosenId || from === activeId || to === activeId)) {
      return null;
    }
    const { label } = edgeGeometry(asBox(start), asBox(end), bend, false);
    return <Label key={id} text={text} x={label.x} y={label.y} tone={tone} colors={colors} />;
  });
}

const BranchLine = memo(function BranchLine({
  path,
  tone,
  colors,
}: {
  path: string;
  tone: ColorName;
  colors: Colors;
}) {
  return (
    <path
      data-tone={tone}
      className="map-branch"
      d={path}
      style={{ stroke: colors.tone(tone).solid }}
      fill="none"
      strokeWidth={1.75}
      strokeLinecap="round"
    />
  );
});

const ConnectionLine = memo(function ConnectionLine({
  id,
  text,
  tone,
  style,
  isDirected,
  path,
  endX,
  endY,
  angle,
  isActive,
  colors,
  onChoose,
}: Drawn & {
  path: string;
  endX: number;
  endY: number;
  angle: number;
  isActive: boolean;
  colors: Colors;
  onChoose: MapLinesProps['onChoose'];
}) {
  const { solid } = colors.tone(tone);
  return (
    <g data-tone={tone} className="map-connection" opacity={isActive ? 1 : 0.45}>
      {onChoose && (
        <path
          className="map-grab"
          d={path}
          fill="none"
          strokeWidth={14}
          onClick={(event) => onChoose(id, { x: event.clientX, y: event.clientY })}
        >
          <title>{text || 'Line on this mindmap'}</title>
        </path>
      )}
      <path
        d={path}
        fill="none"
        strokeWidth={isActive ? 1.8 : 1.3}
        strokeDasharray={DASHES[style]}
        strokeLinecap="round"
        style={{ stroke: solid }}
      />
      {isDirected && (
        <path
          d="M0,0 L-8,-3.5 L-8,3.5 Z"
          transform={`translate(${endX},${endY}) rotate(${angle})`}
          style={{ fill: solid }}
        />
      )}
    </g>
  );
});

function Label({
  text,
  x,
  y,
  tone,
  colors,
  onChoose,
}: {
  text: string;
  x: number;
  y: number;
  tone?: ColorName;
  colors: Colors;
  onChoose?: ((event: { clientX: number; clientY: number }) => void) | '' | undefined;
}) {
  return (
    <text
      data-tone={tone}
      className={onChoose ? 'map-label map-label-button' : 'map-label'}
      x={x}
      y={y}
      dy="0.35em"
      textAnchor="middle"
      fontSize={10.5}
      fontWeight={450}
      strokeWidth={5}
      strokeLinejoin="round"
      style={{
        fill: tone ? colors.tone(tone).text : colors.muted,
        stroke: colors.background,
        paintOrder: 'stroke',
      }}
      onClick={onChoose || undefined}
    >
      {text.replace(/\s*\n\s*/g, ' ')}
    </text>
  );
}
