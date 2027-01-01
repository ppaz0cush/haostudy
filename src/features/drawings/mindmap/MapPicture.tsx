import { branchesIn, changeMap, readMindmap, type DrawingContent, type Mindmap } from '@/domain';
import type { Colors } from '../colors';
import { FONT } from '../text-lines';
import { lookOf, targetOf, type Knowledge } from './knowledge';
import {
  boundsOf,
  layout,
  LINE_HEIGHT,
  MARK_WIDTH,
  styleOf,
  UNTITLED,
  type PlacedBranch,
} from './layout';
import { MapLines } from './MapLines';

const PADDING = 16;

/** Nobody can open anything in a file, so nothing is folded away there. */
const openEverything = (map: Mindmap): Mindmap =>
  changeMap(map, ({ root }) => {
    for (const branch of branchesIn(root)) delete branch.isFolded;
  });

interface MapPictureProps {
  content: Pick<DrawingContent, 'scene'>;
  knowledge: Knowledge;
  colors: Colors;
  /** For a picture that is shown without the font of the app: each line gets the width that it was given room for. */
  isForFile?: boolean;
}

/** What is on a mindmap as an SVG in its natural size. */
export function MapPicture({ content, knowledge, colors, isForFile = false }: MapPictureProps) {
  const stored = readMindmap(content.scene);
  const map = isForFile ? openEverything(stored) : stored;
  const look = lookOf(map, knowledge);
  const placed = layout(map, look);
  const bounds = boundsOf(placed);
  const [width, height] = [bounds.width + 2 * PADDING, bounds.height + 2 * PADDING].map(Math.ceil);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={width}
      height={height}
      viewBox={`${bounds.x - PADDING} ${bounds.y - PADDING} ${width} ${height}`}
      fontFamily={FONT}
      className="h-auto w-full"
    >
      <MapLines map={map} placed={placed} knowledge={knowledge} colors={colors} />
      {placed.map((item) => (
        <BranchPicture
          key={item.branch.id}
          item={item}
          knowledge={knowledge}
          colors={colors}
          widthOf={isForFile ? look.measure : null}
        />
      ))}
    </svg>
  );
}

function BranchPicture({
  item: { branch, depth, tone, side, x, y, width, height, lines },
  knowledge,
  colors,
  widthOf,
}: {
  item: PlacedBranch;
  knowledge: Knowledge;
  colors: Colors;
  widthOf: ((text: string, size: number, weight: number) => number) | null;
}) {
  const { size, weight, across, down } = styleOf(depth);
  const own = colors.tone(tone);
  const target = targetOf(branch, knowledge);
  const isMain = depth === 1;
  const box =
    depth === 0
      ? { fill: colors.center, stroke: 'none' }
      : isMain
        ? { fill: own.background, stroke: own.line }
        : branch.link
          ? { fill: colors.raised, stroke: colors.line }
          : null;
  const start = x + across / 2 + (branch.link ? MARK_WIDTH : 0);
  const isUntitled = lines.join() === UNTITLED && !branch.text;
  return (
    <g data-tone={tone} opacity={isUntitled ? 0.6 : undefined}>
      {box && (
        <rect x={x} y={y} width={width} height={height} rx={depth === 0 ? 14 : 8} style={box} />
      )}
      {branch.link && (
        <rect
          data-tone={target?.tone ?? 'gray'}
          x={x + across / 2}
          y={y + height / 2 - 4}
          width={8}
          height={8}
          rx={3}
          style={{ fill: colors.tone(target?.tone ?? 'gray').solid }}
        />
      )}
      {lines.map((line, index) => (
        <text
          key={index}
          x={start}
          y={y + down / 2 + (index + 0.5) * size * LINE_HEIGHT}
          dy="0.35em"
          fontSize={size}
          fontWeight={weight}
          textLength={widthOf && line ? Math.round(widthOf(line, size, weight)) : undefined}
          lengthAdjust={widthOf ? 'spacingAndGlyphs' : undefined}
          style={{
            fill: depth === 0 ? '#ffffff' : isMain ? own.text : colors.text,
            whiteSpace: 'pre',
          }}
        >
          {line}
        </text>
      ))}
      {branch.isFolded && branch.children.length > 0 && (
        <circle
          cx={side === 'right' ? x + width + 8 : x - 8}
          cy={y + height / 2}
          r={3}
          style={{ fill: own.solid }}
        />
      )}
    </g>
  );
}
