import { linkedItem, type DrawingContent } from '@/domain';
import type { DrawnElement, ElementInput } from '../schema';
import { hasPlace } from './arrange';
import { connectedBy } from './arrows';
import { COLORS, isFrame, isLinear, isShape, KINDS, type Color, type Kind } from './elements';
import { Scene, type Element } from './scene';

const OTHER_KINDS: Partial<Record<string, DrawnElement['kind']>> = {
  freedraw: 'freehand',
  image: 'image',
  magicframe: 'frame',
};

/** A line is an arrow without heads. */
const kindOf = (element: Element): DrawnElement['kind'] => {
  if (isLinear(element)) return element.startArrowhead || element.endArrowhead ? 'arrow' : 'line';
  const found = Object.entries(KINDS).find(([, type]) => type === element.type);
  return (found?.[0] as Kind | undefined) ?? OTHER_KINDS[element.type] ?? 'other';
};

/** The elements in the form in which they can be written, with a note about everything that it has no word for. */
export function describeElements(content: DrawingContent): DrawnElement[] {
  const scene = new Scene(content);
  return scene
    .list()
    .filter((element) => hasPlace(element) || isLinear(element))
    .map((element) => describe(scene, element));
}

/** Who sends back what he has read does not change it, although places were rounded for him. */
export function withoutKnown(scene: Scene, input: ElementInput): ElementInput {
  const element = scene.get(input.id);
  if (!element) return input;
  const known = describe(scene, element);
  const news = Object.entries(input).filter(
    ([field, value]) => value !== known[field as keyof ElementInput],
  );
  return { ...Object.fromEntries(news), id: input.id };
}

function describe(scene: Scene, element: Element): DrawnElement {
  const { id, frameId, x, y, width, height, points = [[0, 0]] } = element;
  const text = element.type === 'text' ? element : scene.wordsOf(id);
  const words = isFrame(element) ? element.name : text?.originalText;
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
    ...(connectedBy(element).length < 2 && {
      x: Math.round(x),
      y: Math.round(y),
      width: Math.round(isLinear(element) ? right : width),
      height: Math.round(isLinear(element) ? down : height),
    }),
    ...(more.length > 0 && { more }),
  };
}

/** The filling counts only for what has one. */
function colorOf(element: Element): Color | undefined {
  const { strokeColor, backgroundColor } = element;
  const isSame = ([stroke, filling]: readonly [string, string]) =>
    stroke === strokeColor && (!isShape(element) || filling === backgroundColor);
  return (Object.keys(COLORS) as Color[]).find((name) => isSame(COLORS[name]));
}

/** What a program cannot write, but should know before it changes something. */
function notesOn(element: Element, text: Element | undefined): string[] {
  const { type, strokeColor, backgroundColor, points = [], groupIds, angle } = element;
  const isPainted = !isFrame(element) && type !== 'image' && !colorOf(element);
  const degrees = Math.round((angle * 180) / Math.PI);
  return [
    ...(type in OTHER_KINDS || Object.values(KINDS).some((known) => known === type) ? [] : [type]),
    ...(isPainted ? [`color ${strokeColor}, filled with ${backgroundColor}`] : []),
    ...(degrees === 0 ? [] : [`turned by ${degrees} degrees`]),
    ...(element.strokeStyle === 'solid' ? [] : [element.strokeStyle]),
    ...(element.opacity === 100 ? [] : [`${element.opacity} % opaque`]),
    ...(isLinear(element) && points.length > 2 ? [`${points.length} points`] : []),
    ...(element.startArrowhead ? ['a head at its start'] : []),
    ...(text && text !== element && text.strokeColor !== COLORS.black[0]
      ? [`words in ${text.strokeColor}`]
      : []),
    ...(groupIds.length > 0 ? [`group ${groupIds.at(-1)}`] : []),
    ...(element.link && !linkedItem(element.link) ? [`link to ${element.link}`] : []),
    ...(element.locked ? ['locked by the user'] : []),
  ];
}
