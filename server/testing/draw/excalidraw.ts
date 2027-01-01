import {
  EMPTY_DRAWING,
  isSceneArrow,
  readElements,
  withNote,
  type Box,
  type ColorName,
  type JsonValue,
  type SceneElement,
} from '@/domain';
import { COLORS, type Color } from '../../drawings/excalidraw/elements';
import type { WorkingCopy } from '../../shared/working-copy';
import { placeInside, sceneOf, type Drawn } from '../scene';
import {
  boxOfFrame,
  inRows,
  isArrow,
  isFrame,
  isNode,
  requireEnds,
  targetOf,
  type Order,
  type Thing,
} from './things';

/** Excalidraw has fewer colors. */
const CLOSEST: Partial<Record<ColorName, Color>> = {
  amber: 'yellow',
  teal: 'green',
  indigo: 'purple',
  pink: 'red',
};
const colorsOf = ({ color }: Thing) => color && COLORS[CLOSEST[color] ?? (color as Color)];
const typeOf = ({ type, shape }: Thing): Drawn['type'] => {
  if (type === 'frame' || type === 'arrow' || type === 'text') return type;
  return shape === 'ellipse' || shape === 'diamond' ? shape : 'rectangle';
};

const GAP = 5;

/** From the edge of one shape to that of the other. */
function between(first: Box, second: Box): Box {
  const middle = ({ x, y, width, height }: Box) => [x + width / 2, y + height / 2] as const;
  const [[x1, y1], [x2, y2]] = [middle(first), middle(second)];
  const isAcross = Math.abs(x2 - x1) > Math.abs(y2 - y1);
  const step = Math.sign(isAcross ? x2 - x1 : y2 - y1);
  const leave = ({ width, height }: Box) => step * ((isAcross ? width : height) / 2 + GAP);
  const start = isAcross ? { x: x1 + leave(first), y: y1 } : { x: x1, y: y1 + leave(first) };
  const end = isAcross ? { x: x2 - leave(second), y: y2 } : { x: x2, y: y2 - leave(second) };
  return { ...start, width: end.x - start.x, height: end.y - start.y };
}

/** Draws in Excalidraw: new things as `sceneOf` makes them, and in what is there only what was asked for. */
export function drawInExcalidraw(
  scene: JsonValue,
  { things, remove }: Order,
  copy: WorkingCopy,
): JsonValue {
  const elements = new Map(readElements(scene));
  const isGone = (id: string | null = '') => remove.includes(id ?? '');
  for (const one of elements.values()) {
    if (isGone(one.id) || isGone(one.containerId)) elements.delete(one.id);
  }

  const isNew = ({ id }: Thing) => !elements.has(id);
  const nodes = inRows(
    things
      .filter((one) => isNode(one) && isNew(one))
      .map((one) => ({ width: 200, height: 80, ...one })),
    [...elements.values()],
  );
  const frames = things
    .filter((one) => isFrame(one) && isNew(one))
    .map((one) => ({ ...one, ...boxOfFrame(one, nodes.filter(({ inside }) => inside === one.id)) })); // prettier-ignore
  const arrows = things.filter((one) => isArrow(one) && isNew(one));
  const known = new Set([...elements.keys(), ...nodes.map(({ id }) => id)]);
  for (const arrow of arrows) requireEnds(arrow, (id) => known.has(id));
  const drawn = [...frames, ...nodes, ...arrows].map((one): Drawn => {
    const { id, words, x = 0, y = 0, width = 0, height = 0, inside, from, to, note } = one;
    const target = targetOf(one, copy);
    return {
      id,
      type: typeOf(one),
      words: words ?? target?.title,
      link: target?.link,
      colors: colorsOf(one),
      x,
      y,
      width,
      height,
      inside,
      from,
      to,
      own: note ? { customData: { note } } : {},
    };
  });
  const fresh = sceneOf(drawn).scene as { elements: unknown } & object;
  for (const one of readElements(fresh as JsonValue).values()) elements.set(one.id, one);

  const touched = new Set(drawn.map(({ id }) => id));
  /** With a number that is higher than before, or a canvas that is open would not notice it. */
  const change = (id: string, patch: Partial<SceneElement>) => {
    const before = elements.get(id);
    if (!before) return;
    const version = (before.version ?? 1) + 1;
    const versionNonce = Math.floor(Math.random() * 2 ** 31);
    elements.set(id, { ...before, ...patch, version, versionNonce });
  };
  const wordsIn = (id: string) =>
    [...elements.values()].find(({ containerId, type }) => type === 'text' && containerId === id);

  for (const one of things) {
    const before = elements.get(one.id);
    if (!before || touched.has(one.id)) continue;
    const { x = before.x, y = before.y, width = before.width, height = before.height } = one;
    const [target, colors] = [targetOf(one, copy), colorsOf(one)];
    const text = one.words === undefined ? null : { text: one.words, originalText: one.words };
    change(one.id, {
      x,
      y,
      width,
      height,
      ...(target && { link: target.link }),
      ...(colors && { strokeColor: colors[0], backgroundColor: colors[1] }),
      ...(one.note !== undefined && { customData: withNote(before, one.note).customData }),
      ...(text && isFrame(one) && { name: one.words! }),
      ...(text && before.type === 'text' && text),
    });
    const held = wordsIn(one.id);
    if (held) {
      const words = one.words ?? held.originalText ?? '';
      change(held.id, { ...text, ...placeInside({ x, y, width, height }, words) });
    }
    touched.add(one.id);
  }

  for (const arrow of [...elements.values()].filter(isSceneArrow)) {
    const ends = [arrow.startBinding, arrow.endBinding].map((end) =>
      elements.get(end?.elementId ?? ''),
    );
    const [first, second] = ends;
    for (const end of ends) {
      const bound = end?.boundElements ?? [];
      if (end && !bound.some(({ id }) => id === arrow.id)) {
        change(end.id, { boundElements: [...bound, { id: arrow.id, type: 'arrow' }] });
      }
    }
    if (isGone(arrow.startBinding?.elementId)) change(arrow.id, { startBinding: null });
    if (isGone(arrow.endBinding?.elementId)) change(arrow.id, { endBinding: null });
    const isMoved = [arrow.id, first?.id, second?.id].some((id) => id && touched.has(id));
    if (!first || !second || !isMoved) continue;
    const way = between(first, second);
    const [width, height] = [Math.abs(way.width), Math.abs(way.height)];
    change(arrow.id, { ...way, width, height, points: [[0, 0], [way.width, way.height]] }); // prettier-ignore
    const held = wordsIn(arrow.id);
    if (held) change(held.id, placeInside(way, held.originalText ?? ''));
  }
  if (elements.size === 0) return EMPTY_DRAWING.scene;
  const all = [...elements.values()];
  return { ...fresh, ...(scene as object | null), elements: all } as unknown as JsonValue;
}
