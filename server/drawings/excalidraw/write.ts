import { ApiError } from '../../http/errors';
import type { ElementInput } from '../schema';
import { move } from './arrange';
import { connect, connectedBy } from './arrows';
import {
  COLORS,
  isBindable,
  isFrame,
  isFreeText,
  isLinear,
  isShape,
  KINDS,
  newElement,
  roundnessOf,
} from './elements';
import { fitLabel, fitShape, fitText, writeInside } from './fit';
import type { Scene } from './scene';
import { cleaned } from './words';

export const refuse = (id: string, problem: string): ApiError =>
  new ApiError('inconsistent', `body.elements: "${id}" ${problem}`);

/** The picture uses the ids as well, where other characters mean something. */
const NEW_ID = /^[\w-]+$/;

/** Adds the element if there is none, or gives it another kind. */
function prepare(scene: Scene, { id, kind }: ElementInput): void {
  const existing = scene.get(id);
  if (!existing) {
    if (!kind) throw refuse(id, 'does not exist yet, so it needs a `kind`');
    if (!NEW_ID.test(id))
      throw refuse(id, 'is new, so use only letters, digits, - and _ in its id');
    scene.add(newElement(id, KINDS[kind], kind === 'line' ? { endArrowhead: null } : {}));
    return;
  }
  if (existing.containerId) {
    throw refuse(id, `is the text of "${existing.containerId}", so change the \`words\` of that`);
  }
  if (!kind) return;
  const type = KINDS[kind];
  if (isShape(existing) && isShape({ type })) {
    if (type !== existing.type) scene.change(id, { type, roundness: roundnessOf(type) });
  } else if (isLinear(existing) && isLinear({ type })) {
    const hasHead = Boolean(existing.startArrowhead ?? existing.endArrowhead);
    if (kind === 'line') scene.change(id, { startArrowhead: null, endArrowhead: null });
    else if (!hasHead) scene.change(id, { type, endArrowhead: 'arrow' });
  } else if (type !== existing.type) {
    throw refuse(id, 'cannot become that kind. Remove it, and add a new one with another id');
  }
}

/** Returns whether a place has to be found for it. */
export function writeShape(scene: Scene, input: ElementInput): boolean {
  const { id, kind, words, color, width, height } = input;
  const isNew = !scene.get(id);
  prepare(scene, input);
  const element = scene.get(id)!;
  if (input.from !== undefined || input.to !== undefined) {
    throw refuse(id, 'has `from` or `to`, which only arrows and lines have');
  }
  const isFitted = [kind, words, width, height].some((value) => value !== undefined);
  if (isShape(element)) {
    if (words !== undefined) writeInside(scene, element, words);
    if (isFitted) {
      const own = isNew ? {} : { width: element.width, height: element.height };
      fitShape(scene, id, { ...own, ...sent({ width, height }) });
    }
  } else if (isFreeText(element)) {
    if (isNew || words !== undefined) {
      if (!cleaned(words ?? '')) throw refuse(id, 'is a text, so it needs words');
      scene.change(id, { originalText: cleaned(words!) });
    }
    if (isFitted) fitText(scene, id, width ?? (element.autoResize ? undefined : element.width));
  } else if (isFrame(element)) {
    scene.change(id, sent({ name: words, width, height }));
  } else if (isFitted) {
    throw refuse(id, 'was not made of the kinds that you can write, so only move or remove it');
  }
  if (color) {
    if (isFrame(element) || element.type === 'image') throw refuse(id, 'cannot have a color');
    const [strokeColor, backgroundColor] = COLORS[color];
    scene.change(id, isShape(element) ? { strokeColor, backgroundColor } : { strokeColor });
  }
  return place(scene, input, isNew);
}

const sent = <T extends object>(values: T) =>
  Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined)) as {
    [K in keyof T]?: Exclude<T[K], undefined>;
  };

function place(scene: Scene, { id, x, y, inside }: ElementInput, isNew: boolean): boolean {
  const element = scene.get(id)!;
  const isElsewhere = inside !== undefined && inside !== (element.frameId ?? '');
  if (isElsewhere) {
    if (isFrame(element)) throw refuse(id, 'is a frame, and a frame cannot be inside another one');
    scene.change(id, { frameId: inside || null });
  }
  if (x === undefined && y === undefined) return isNew || (isElsewhere && inside !== '');
  if (!isNew) move(scene, element, { x: x ?? element.x, y: y ?? element.y });
  else if (x === undefined || y === undefined) throw refuse(id, 'needs both `x` and `y`, or none');
  else scene.change(id, { x, y });
  return false;
}

/** Returns whether it connects something else than before. */
export function writeArrow(scene: Scene, input: ElementInput): boolean {
  const { id, words, from, to, inside, color, x, y, width, height } = input;
  const isNew = !scene.get(id);
  prepare(scene, input);
  if (from !== undefined) connectTo(scene, id, 'startBinding', from);
  if (to !== undefined) connectTo(scene, id, 'endBinding', to);
  const arrow = scene.get(id)!;
  const [start, end] = connectedBy(arrow);
  if (start && start === end) throw refuse(id, 'leads back to where it starts');
  const own = [x, y, width, height];
  if (isNew && (start ? !end : own.includes(undefined))) {
    throw refuse(id, 'needs `from` and `to`, or else all of `x`, `y`, `width` and `height`');
  }
  if (start) {
    if (own.some((value) => value !== undefined)) {
      throw refuse(id, 'is connected, so it has no `x`, `y`, `width` and `height` of its own');
    }
  } else {
    if ((width ?? height) !== undefined && arrow.points!.length > 2) {
      throw refuse(id, 'has bends, so its `width` and `height` cannot be changed');
    }
    const size = {
      width: width ?? arrow.points!.at(-1)![0],
      height: height ?? arrow.points!.at(-1)![1],
    };
    scene.change(id, {
      ...sent({ x, y }),
      ...((width ?? height) !== undefined && {
        width: Math.abs(size.width),
        height: Math.abs(size.height),
        points: [
          [0, 0],
          [size.width, size.height],
        ],
      }),
      ...(inside !== undefined && { frameId: inside || null }),
    });
  }
  if (color) scene.change(id, { strokeColor: COLORS[color][0] });
  if (words !== undefined) {
    // Excalidraw writes on arrows only. Without heads they look the same as lines.
    scene.change(id, { type: 'arrow' });
    writeInside(scene, scene.get(id)!, words);
    fitLabel(scene, id);
  }
  return (from ?? to) !== undefined;
}

function connectTo(scene: Scene, id: string, end: 'startBinding' | 'endBinding', shapeId: string) {
  const shape = scene.get(shapeId);
  if (!shape) throw refuse(id, `connects "${shapeId}", which does not exist`);
  if (!isBindable(shape)) throw refuse(id, `cannot be connected with "${shapeId}"`);
  connect(scene, id, end, shapeId);
}
