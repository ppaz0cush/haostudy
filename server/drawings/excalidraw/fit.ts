import { pointsOf } from './arrows';
import { isLinear, newElement } from './elements';
import { middleOf, type Area, type Element, type Point, type Scene } from './scene';
import { cleaned, goodWidth, toLines, widthOf, type Font, type Lines } from './words';

/** Excalidraw keeps this free around the words in a shape, and breaks lines that come nearer. */
const PADDING = 5;
/** With this much around its words a new shape looks good. */
const COMFORTABLE = { width: 16, height: 12 };
const SMALLEST = { width: 120, height: 60 };
/** Sizes are multiples of it, so that shapes with similar words are equally wide. */
const STEP = 20;

/** Which part of the width and height of a shape is there for words. The corners are not. */
const shareOf = (type: string): number =>
  type === 'ellipse' ? Math.SQRT1_2 : type === 'diamond' ? 0.5 : 1;

const ARROW_FONT_SIZE = 16;
/** Longer words on an arrow get a second line. Excalidraw breaks them at the same width. */
const widestOnArrow = ({ size }: Font): number => 11 * size;
/** Words that stand for themselves are easy to read up to this width. */
const WIDEST_TEXT = 480;

const fontOf = ({ fontSize = 20, fontFamily = 0, lineHeight = 1.25 }: Element): Font => ({
  size: fontSize,
  family: fontFamily,
  lineHeight,
});

/** Writes words into a shape or on an arrow, or takes them away. */
export function writeInside(scene: Scene, owner: Element, words: string): void {
  const text = scene.wordsOf(owner.id);
  const originalText = cleaned(words);
  const others = (owner.boundElements ?? []).filter(({ id }) => id !== text?.id);
  if (!originalText) {
    if (!text) return;
    scene.remove(text.id);
    scene.change(owner.id, { boundElements: others });
  } else if (text) {
    scene.change(text.id, { originalText });
  } else {
    const id = `${owner.id}-${crypto.randomUUID()}`;
    scene.add(
      newElement(id, 'text', {
        originalText,
        containerId: owner.id,
        textAlign: 'center',
        verticalAlign: 'middle',
        ...(isLinear(owner) && { fontSize: ARROW_FONT_SIZE }),
      }),
    );
    scene.change(owner.id, { boundElements: [{ id, type: 'text' }, ...others] });
  }
}

/** Breaks the words of a shape into lines, and makes the shape large enough for them. Sizes that are given are kept if possible. */
export function fitShape(scene: Scene, id: string, given: Partial<Area>): void {
  const shape = scene.get(id)!;
  const text = scene.wordsOf(shape.id);
  const share = shareOf(shape.type);
  const lines = text && linesIn(text, given.width && given.width * share - 2 * PADDING);
  const size = (side: 'width' | 'height') => {
    const own = given[side];
    const needed = (padding: number) => (lines ? (lines[side] + 2 * padding) / share : 0);
    if (own !== undefined) return Math.max(own, Math.ceil(needed(PADDING)));
    const good = Math.ceil(needed(COMFORTABLE[side]) / STEP) * STEP;
    return Math.max(SMALLEST[side], good);
  };
  const [width, height] = [size('width'), size('height')];
  scene.change(id, {
    width,
    height,
    // What becomes larger because of its words does so on all sides.
    x: shape.x - (width - (given.width ?? width)) / 2,
    y: shape.y - (height - (given.height ?? height)) / 2,
  });
  if (text) scene.change(text.id, lines!);
}

const linesIn = (text: Element, widest?: number): Lines => {
  const [words, font] = [text.originalText ?? '', fontOf(text)];
  return toLines(words, font, goodWidth(words, font, widest));
};

/** Words that stand for themselves are as large as they are, unless a width is given. */
export function fitText(scene: Scene, id: string, given?: number): void {
  const text = scene.get(id)!;
  const [words, font] = [text.originalText ?? '', fontOf(text)];
  const natural = Math.max(...words.split('\n').map((line) => widthOf(line, font)));
  const width = given ?? (natural > WIDEST_TEXT ? WIDEST_TEXT : undefined);
  const lines = toLines(words, font, width ?? natural);
  scene.change(id, {
    ...lines,
    width: width ?? lines.width,
    autoResize: width === undefined,
  });
}

export function fitLabel(scene: Scene, id: string): void {
  const text = scene.wordsOf(id);
  if (!text) return;
  const font = fontOf(text);
  scene.change(text.id, toLines(text.originalText ?? '', font, widestOnArrow(font)));
}

/** Puts the words of a shape or an arrow where Excalidraw puts them. */
export function placeWords(scene: Scene, id: string): void {
  const [owner, text] = [scene.get(id)!, scene.wordsOf(id)];
  if (!text) return;
  const { width, height } = text;
  scene.change(text.id, { frameId: owner.frameId });
  if (isLinear(owner)) {
    const [x, y] = middleOfWay(pointsOf(owner));
    scene.change(text.id, { x: x - width / 2, y: y - height / 2 });
    return;
  }
  const share = shareOf(owner.type);
  const [x, y] = middleOf(owner);
  const [across, down] = [
    (owner.width * share) / 2 - PADDING - width / 2,
    (owner.height * share) / 2 - PADDING - height / 2,
  ];
  scene.change(text.id, {
    x: x - width / 2 + across * SIDES[text.textAlign ?? '']!,
    y: y - height / 2 + down * SIDES[text.verticalAlign ?? '']!,
  });
}
const SIDES: Partial<Record<string, number>> = {
  left: -1,
  right: 1,
  top: -1,
  bottom: 1,
  center: 0,
  middle: 0,
};

function middleOfWay(way: readonly Point[]): Point {
  const middle = Math.floor(way.length / 2);
  if (way.length % 2 === 1) return way[middle]!;
  const [from, to] = [way[middle - 1]!, way[middle]!];
  return [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
}
