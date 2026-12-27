/** What Excalidraw stores about one shape. Nothing is certain about it, because another version may have written it. */
interface Shape {
  id?: string;
  type?: string;
  x?: number;
  y?: number;
  text?: string;
  name?: string | null;
  isDeleted?: boolean;
  containerId?: string | null;
  startBinding?: { elementId?: string } | null;
  endBinding?: { elementId?: string } | null;
  startArrowhead?: string | null;
  endArrowhead?: string | null;
}

const ROW = 40;
/** As somebody reads: from top to bottom, and what is side by side from left to right. */
const inReadingOrder = (left: Shape, right: Shape): number =>
  Math.round((left.y ?? 0) / ROW) - Math.round((right.y ?? 0) / ROW) ||
  (left.x ?? 0) - (right.x ?? 0);

const ARROWS: Readonly<Record<string, string>> = { '←→': '↔', '←–': '←', '–→': '→', '––': '–' };

const oneLine = (text: string): string => text.replaceAll(/\s+/g, ' ').trim();

/**
 * A drawing in words: what is written in it, what the arrows connect, and what else is there. An AI cannot do much with coordinates, and gets
 * the picture itself with get_file if it matters how it looks.
 */
export function describeDrawing(content: string): string {
  const { scene } = JSON.parse(content) as { scene?: { elements?: Shape[] } };
  const shapes = (scene?.elements ?? []).filter(({ isDeleted }) => !isDeleted);
  const inside = new Map(
    shapes.flatMap((shape) =>
      shape.type === 'text' && shape.containerId ? [[shape.containerId, shape.text ?? '']] : [],
    ),
  );
  const byId = new Map(shapes.map((shape) => [shape.id, shape]));
  const wordsOf = (shape: Shape): string =>
    oneLine(shape.text ?? inside.get(shape.id ?? '') ?? shape.name ?? '');
  const nameOf = (id: string | undefined): string => {
    const shape = byId.get(id);
    if (!shape) return 'nothing';
    const words = wordsOf(shape);
    return words ? `"${words}"` : `a ${shape.type} without words`;
  };

  const isLine = ({ type }: Shape) => type === 'arrow' || type === 'line';
  const isLabel = ({ type, containerId }: Shape) =>
    type === 'text' && containerId && byId.has(containerId);
  const boxes = shapes.filter((shape) => !isLine(shape) && !isLabel(shape) && wordsOf(shape));
  const bound = shapes.filter(
    (shape) => isLine(shape) && (shape.startBinding || shape.endBinding || wordsOf(shape)),
  );
  const others = shapes.filter(
    (shape) => !boxes.includes(shape) && !bound.includes(shape) && !isLabel(shape),
  );
  const counts = Map.groupBy(others, ({ type }) => type);
  const sections = [
    [
      'What is written in it, from top to bottom:',
      boxes
        .toSorted(inReadingOrder)
        .map((shape) => `- "${wordsOf(shape)}"${shape.type === 'text' ? '' : ` (${shape.type})`}`),
    ],
    [
      'What its lines connect:',
      bound.toSorted(inReadingOrder).map((line) => {
        const words = wordsOf(line);
        const ends = [nameOf(line.startBinding?.elementId), nameOf(line.endBinding?.elementId)];
        const arrow = `${line.startArrowhead ? '←' : '–'}${line.endArrowhead ? '→' : '–'}`;
        return `- ${ends.join(` ${ARROWS[arrow]} `)}${words ? `: "${words}"` : ''}`;
      }),
    ],
    [
      'And without words:',
      [...counts].map(([type, { length }]) => `- ${type}${length > 1 ? ` (${length} times)` : ''}`),
    ],
  ] as const;
  return sections
    .filter(([, lines]) => lines.length > 0)
    .map(([title, lines]) => [title, ...lines].join('\n'))
    .join('\n\n');
}
