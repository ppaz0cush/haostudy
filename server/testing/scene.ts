import type { Box, DrawingContent } from '@/domain';

/** Something drawn, in short. Words stand in a box or on an arrow, and are the name of a frame. */
export interface Drawn {
  id: string;
  type?: 'rectangle' | 'ellipse' | 'diamond' | 'text' | 'frame' | 'arrow';
  words?: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  link?: string;
  /** Of the line and the filling. */
  colors?: readonly [string, string];
  /** The id of the frame around it. */
  inside?: string;
  /** Of an arrow. */
  from?: string;
  to?: string;
  /** What the drawing program stores for it, and has no name here. */
  own?: object;
}

const LINE_HEIGHT = 27;
/** Wide enough for every letter, because nothing can be measured here. */
const LETTER = 12;

const sizeOf = (words: string) => {
  const lines = words.split('\n');
  const width = Math.max(...lines.map(({ length }) => length)) * LETTER;
  return { width, height: lines.length * LINE_HEIGHT };
};
/** Where words stand in the middle of a shape or an arrow. */
export function placeInside({ x, y, width, height }: Box, words: string): Box {
  const own = sizeOf(words);
  return { ...own, x: x + (width - own.width) / 2, y: y + (height - own.height) / 2 };
}

/** What the drawing program stores when somebody has drawn this, complete enough for it to open. Scenarios use it as well. */
export function sceneOf(drawn: readonly Drawn[]): DrawingContent {
  const arrowsAt = (id: string) => drawn.filter(({ from, to }) => from === id || to === id);
  const elements = drawn.flatMap((one) => {
    const { id, type = 'rectangle', words, link = null, inside = null, from, to, own } = one;
    const { x = 0, y = 0, width = 200, height = 80, colors: [stroke, filling] = [] } = one;
    const base = {
      angle: 0,
      strokeColor: '#1e1e1e',
      backgroundColor: 'transparent',
      fillStyle: 'solid',
      strokeWidth: 1,
      strokeStyle: 'solid',
      roughness: 0,
      opacity: 100,
      groupIds: [],
      frameId: inside,
      roundness: null,
      seed: 1,
      version: 1,
      versionNonce: 1,
      updated: 1,
      isDeleted: false,
      boundElements: [],
      link: null,
      locked: false,
    };
    const text = (more: object) => ({
      ...base,
      type: 'text',
      text: words,
      originalText: words,
      ...sizeOf(words ?? ''),
      fontSize: 20,
      fontFamily: 6,
      lineHeight: 1.35,
      autoResize: true,
      ...more,
    });
    if (type === 'text') {
      const free = { textAlign: 'left', verticalAlign: 'top', containerId: null };
      return [text({ id, x, y, link, ...free })];
    }
    const isNamed = type === 'frame';
    const bound = [
      ...(words && !isNamed ? [{ id: `${id}-words`, type: 'text' }] : []),
      ...arrowsAt(id).map((arrow) => ({ id: arrow.id, type: 'arrow' })),
    ];
    const ends = {
      points: [
        [0, 0],
        [width, height],
      ],
      lastCommittedPoint: null,
      startBinding: from ? { elementId: from, focus: 0, gap: 5 } : null,
      endBinding: to ? { elementId: to, focus: 0, gap: 5 } : null,
      startArrowhead: null,
      endArrowhead: 'arrow',
      elbowed: false,
    };
    const element = {
      ...base,
      id,
      type,
      x,
      y,
      width,
      height,
      link,
      boundElements: bound,
      ...(stroke && { strokeColor: stroke, backgroundColor: filling }),
      ...(isNamed && { name: words ?? null }),
      ...(type === 'arrow' && ends),
      ...own,
    };
    if (!words || isNamed) return [element];
    const place = placeInside({ x, y, width, height }, words);
    const held = { textAlign: 'center', verticalAlign: 'middle', containerId: id };
    return [element, text({ id: `${id}-words`, ...place, ...held })];
  });
  return {
    format: 'excalidraw',
    formatVersion: 2,
    scene: {
      type: 'excalidraw',
      version: 2,
      source: 'test',
      elements,
      appState: { viewBackgroundColor: '#ffffff' },
      files: {},
    },
    files: {},
    plainText: drawn.flatMap(({ words = [] }) => words).join('\n'),
  };
}
