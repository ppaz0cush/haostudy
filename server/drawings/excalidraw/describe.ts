import {
  isInElement,
  isSceneArrow,
  isSceneFrame,
  isSceneShape,
  linkedItem,
  noteOfLink,
  readElements,
  type DrawingContent,
  type SceneElement,
} from '@/domain';
import type { DrawnElement } from '../schema';
import { COLORS, KINDS, type Color, type Kind } from './elements';

const OTHER_KINDS: Partial<Record<string, DrawnElement['kind']>> = {
  freedraw: 'freehand',
  image: 'image',
  magicframe: 'frame',
};

/** A line is an arrow without heads. */
const kindOf = (element: SceneElement): DrawnElement['kind'] => {
  if (isSceneArrow(element))
    return element.startArrowhead || element.endArrowhead ? 'arrow' : 'line';
  const found = Object.entries(KINDS).find(([, type]) => type === element.type);
  return (found?.[0] as Kind | undefined) ?? OTHER_KINDS[element.type] ?? 'other';
};

/** What is drawn, in a simple form, with a note about everything that this has no field for. */
export function describeElements(content: DrawingContent): DrawnElement[] {
  const elements = readElements(content.scene);
  /** The words in a shape or on an arrow. */
  const wordsOf = ({ boundElements }: SceneElement) =>
    elements.get(boundElements?.find(({ type }) => type === 'text')?.id ?? '');
  // Words that belong to something are told together with it.
  return [...elements.values()]
    .filter((element) => !isInElement(element, elements))
    .map((element) => describe(element, element.type === 'text' ? element : wordsOf(element)));
}

function describe(element: SceneElement, text: SceneElement | undefined): DrawnElement {
  const { id, frameId, x, y, width, height, points = [[0, 0]] } = element;
  const words = isSceneFrame(element) ? element.name : text?.originalText;
  const { startBinding, endBinding } = element;
  const color = colorOf(element);
  const more = notesOn(element, text);
  const linkTo = element.link && linkedItem(element.link)?.id;
  const [right, down] = points.at(-1)!;
  return {
    id,
    kind: kindOf(element),
    ...(words && { words }),
    ...(startBinding && { from: startBinding.elementId }),
    ...(endBinding && { to: endBinding.elementId }),
    ...(frameId && { inside: frameId }),
    ...(linkTo && { linkTo }),
    ...(color && color !== 'black' && { color }),
    // The place of an arrow follows from what it connects.
    ...(!(startBinding && endBinding) && {
      x: Math.round(x),
      y: Math.round(y),
      width: Math.round(isSceneArrow(element) ? right : width),
      height: Math.round(isSceneArrow(element) ? down : height),
    }),
    ...(more.length > 0 && { more }),
  };
}

/** The filling counts only for what has one. */
function colorOf(element: SceneElement): Color | undefined {
  const { strokeColor, backgroundColor } = element;
  const isSame = ([stroke, filling]: readonly [string, string]) =>
    stroke === strokeColor && (!isSceneShape(element) || filling === backgroundColor);
  return (Object.keys(COLORS) as Color[]).find((name) => isSame(COLORS[name]));
}

/** What the fields do not say. */
function notesOn(element: SceneElement, text: SceneElement | undefined): string[] {
  const { type, strokeColor, backgroundColor, points = [], groupIds, angle } = element;
  const isPainted = !isSceneFrame(element) && type !== 'image' && !colorOf(element);
  const note = noteOfLink(element.link ?? '');
  const degrees = Math.round((angle * 180) / Math.PI);
  return [
    ...(type in OTHER_KINDS || Object.values(KINDS).some((known) => known === type) ? [] : [type]),
    ...(isPainted ? [`color ${strokeColor}, filled with ${backgroundColor}`] : []),
    ...(note ? [`opens the note with the key "${note}" in the text that shows this`] : []),
    ...(degrees === 0 ? [] : [`turned by ${degrees} degrees`]),
    ...(element.strokeStyle === 'solid' ? [] : [element.strokeStyle]),
    ...(element.opacity === 100 ? [] : [`${element.opacity} % opaque`]),
    ...(isSceneArrow(element) && points.length > 2 ? [`${points.length} points`] : []),
    ...(element.startArrowhead ? ['a head at its start'] : []),
    ...(text && text !== element && text.strokeColor !== COLORS.black[0]
      ? [`words in ${text.strokeColor}`]
      : []),
    ...(groupIds.length > 0 ? [`group ${groupIds.at(-1)}`] : []),
    ...(element.link && !linkedItem(element.link) ? [`link to ${element.link}`] : []),
    ...(element.locked ? ['locked by the user'] : []),
  ];
}
