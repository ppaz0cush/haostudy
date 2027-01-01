import type { Box, NodeShape } from '@/domain';
import { edgeGeometry } from '@/shared/lib/edge-geometry';
import { PAGE_COLORS, type Colors } from '../colors';
import type { LivePictureProps } from '../engine';
import { Signs } from '../nodes/Signs';
import { FONT, measure } from '../text-lines';
import { DASHES } from './ArrowView';
import { arrowsOn, existingConcept, useKnowledge, wordsOf, type Knowledge } from './knowledge';
import { readGraph } from '@/domain';
import { asDrawn, TEXT } from './sizes';

const PADDING = 20;
const TITLE = { size: 13, room: 24 };
const LABEL = { size: 11, line: 13 };

const POLYGONS: Partial<Record<NodeShape, readonly (readonly [number, number])[]>> = {
  diamond: [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]], // prettier-ignore
  hexagon: [[0.12, 0], [0.88, 0], [1, 0.5], [0.88, 1], [0.12, 1], [0, 0.5]], // prettier-ignore
};

const around = (boxes: readonly Box[]): Box => {
  const [x, y] = [Math.min(...boxes.map((box) => box.x)), Math.min(...boxes.map((box) => box.y))];
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  return { x, y, width: right - x, height: bottom - y };
};

/** On a page, with what its concepts are called now. Its signs can be used at once. */
export function GraphPicture(props: LivePictureProps) {
  return <GraphSvg {...props} knowledge={useKnowledge()} colors={PAGE_COLORS} />;
}

/** What is on a graph as an SVG in its natural size. Without `onNote`, it is for a file, which is shown without the app and its font. */
export function GraphSvg({
  content,
  onNote,
  knowledge,
  colors,
}: Pick<LivePictureProps, 'content'> & {
  onNote?: LivePictureProps['onNote'];
  knowledge: Knowledge;
  colors: Colors;
}) {
  const graph = readGraph(content.scene);
  const nodes = graph.nodes.map((node) => asDrawn(node, wordsOf(node, knowledge)));
  const byId = new Map(nodes.map((node) => [node.id, node]));
  const frames = graph.frames.toSorted((a, b) => b.width * b.height - a.width * a.height);
  const { x, y, width, height } = around([
    ...nodes,
    ...frames.map((frame) => ({
      ...frame,
      y: frame.y - TITLE.room,
      height: frame.height + TITLE.room,
    })),
  ]);
  const [fullWidth, fullHeight] = [width + 2 * PADDING, height + 2 * PADDING].map(Math.ceil);
  const isForFile = !onNote;
  /** Each line gets the width that it was given room for, also in another font. */
  const sized = (line: string, size: number, weight: number) =>
    isForFile && line
      ? ({
          textLength: Math.round(measure(line, size, weight)),
          lengthAdjust: 'spacingAndGlyphs',
        } as const)
      : {};
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={fullWidth}
      height={fullHeight}
      viewBox={`${x - PADDING} ${y - PADDING} ${fullWidth} ${fullHeight}`}
      fontFamily={FONT}
      // In a text, BlockNote takes the width away from every picture like this one.
      className="h-auto! w-full!"
    >
      {frames.map((frame) => {
        const tone = colors.tone(frame.color);
        return (
          <g key={frame.id} data-tone={frame.color}>
            <rect
              {...{ x: frame.x, y: frame.y, width: frame.width, height: frame.height }}
              rx={10}
              fillOpacity={0.45}
              style={{ fill: tone.background, stroke: tone.line }}
            />
            <text
              x={frame.x + 4}
              y={frame.y - 9}
              fontSize={TITLE.size}
              fontWeight={500}
              style={{ fill: tone.text }}
            >
              {frame.title}
            </text>
          </g>
        );
      })}
      {arrowsOn(graph, knowledge).map((arrow) => {
        const [from, to] = [byId.get(arrow.from)!, byId.get(arrow.to)!];
        const tone = colors.tone(arrow.color);
        const { path, label, end, angle } = edgeGeometry(from, to, arrow.bend, arrow.isDirected);
        const lines = arrow.words.split('\n');
        return (
          <g key={arrow.id} data-tone={arrow.color}>
            <path
              d={path}
              fill="none"
              strokeWidth={1.4}
              strokeDasharray={arrow.isDrawn ? DASHES : undefined}
              style={{ stroke: tone.line }}
            />
            {arrow.isDirected && (
              <path
                d="M0,0 L-9,-4 L-9,4 Z"
                transform={`translate(${end.x},${end.y}) rotate(${angle})`}
                style={{ fill: tone.line }}
              />
            )}
            {lines.map((line, index) => (
              <text
                key={index}
                x={label.x}
                y={label.y + (index - (lines.length - 1) / 2) * LABEL.line}
                dy="0.35em"
                textAnchor="middle"
                fontSize={LABEL.size}
                fontWeight={500}
                strokeWidth={5}
                strokeLinejoin="round"
                style={{ fill: tone.text, stroke: colors.background, paintOrder: 'stroke' }}
              >
                {line}
              </text>
            ))}
            <Signs
              x={label.x + 8}
              y={label.y + (arrow.words ? 16 + (lines.length - 1) * 7 : 0)}
              name={arrow.words || 'this arrow'}
              note={arrow.note}
              conceptId={null}
              colors={colors}
              {...(onNote && {
                onNote: (anchor, isWriting) => onNote(arrow.id, anchor, isWriting),
              })}
            />
          </g>
        );
      })}
      {nodes.map((node) => {
        const own = node.color && colors.tone(node.color);
        const look = {
          fill: own?.background ?? colors.raised,
          stroke: own?.line ?? colors.line,
        };
        const middle = node.x + node.width / 2;
        const first = node.y + node.height / 2 - ((node.lines.length - 1) * TEXT.line) / 2;
        return (
          <g key={node.id} data-tone={node.color}>
            <Outline {...node} look={look} />
            {node.lines.map((line, index) => (
              <text
                key={index}
                x={middle}
                y={first + index * TEXT.line}
                dy="0.35em"
                textAnchor="middle"
                fontSize={TEXT.size}
                fontWeight={TEXT.weight}
                {...sized(line, TEXT.size, TEXT.weight)}
                style={{ fill: own?.text ?? colors.text, whiteSpace: 'pre' }}
              >
                {line}
              </text>
            ))}
            <Signs
              x={node.x + node.width + 4}
              y={node.y}
              name={node.text}
              note={node.note}
              conceptId={existingConcept(node, knowledge)}
              colors={colors}
              {...(onNote && {
                onNote: (anchor, isWriting) => onNote(node.id, anchor, isWriting),
              })}
            />
          </g>
        );
      })}
    </svg>
  );
}

function Outline({
  x,
  y,
  width,
  height,
  shape,
  look,
}: Box & { shape: NodeShape; look: { fill: string; stroke: string } }) {
  const polygon = POLYGONS[shape];
  if (polygon) {
    const points = polygon.map(([a, b]) => `${x + a * width},${y + b * height}`).join(' ');
    return <polygon points={points} strokeWidth={1.5} strokeLinejoin="round" style={look} />;
  }
  if (shape === 'ellipse') {
    return (
      <ellipse
        cx={x + width / 2}
        cy={y + height / 2}
        rx={width / 2}
        ry={height / 2}
        strokeWidth={1.5}
        style={look}
      />
    );
  }
  const radius = shape === 'pill' ? Math.min(width, height) / 2 : shape === 'rectangle' ? 2 : 8;
  return <rect {...{ x, y, width, height }} rx={radius} strokeWidth={1.5} style={look} />;
}
