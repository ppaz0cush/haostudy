import {
  conceptOfLink,
  isInElement,
  isSceneArrow,
  isSceneFrame,
  isSceneShape,
  noteOfElement,
  readElements,
  type DrawingContent,
  type SceneElement,
} from '@/domain';
import type { DrawnElement } from '../schema';
import {
  inReadingOrder,
  leadsTo,
  namesOf,
  section,
  tellArrow,
  tellThing,
  type ArrowSign,
  type TitleOf,
} from '../telling';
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
  const linkTo = element.link && conceptOfLink(element.link);
  const note = noteOfElement(element);
  const [right, down] = points.at(-1)!;
  return {
    id,
    kind: kindOf(element),
    ...(words && { words }),
    ...(note && { note }),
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

/** The filling counts only for what has one, and then more than a black line around it. */
function colorOf(element: SceneElement): Color | undefined {
  const { strokeColor, backgroundColor } = element;
  const isSame = ([stroke, filling]: readonly [string, string]) =>
    isSceneShape(element)
      ? filling === backgroundColor && [stroke, COLORS.black[0]].includes(strokeColor)
      : stroke === strokeColor;
  return (Object.keys(COLORS) as Color[]).find((name) => isSame(COLORS[name]));
}

const HEAD_AT_ITS_START = 'a head only at its start';
const HEADS_AT_BOTH_ENDS = 'heads at both ends';

/** What the fields do not say. */
function notesOn(element: SceneElement, text: SceneElement | undefined): string[] {
  const { type, strokeColor, backgroundColor, points = [], groupIds, angle } = element;
  const isPainted = !isSceneFrame(element) && type !== 'image' && !colorOf(element);
  const { link, customData } = element;
  // Beside a concept, a website has its place there.
  const website = link && !conceptOfLink(link) ? link : customData?.website;
  const degrees = Math.round((angle * 180) / Math.PI);
  return [
    ...(type in OTHER_KINDS || Object.values(KINDS).some((known) => known === type) ? [] : [type]),
    ...(isPainted ? [`color ${strokeColor}, filled with ${backgroundColor}`] : []),
    ...(degrees === 0 ? [] : [`turned by ${degrees} degrees`]),
    ...(element.strokeStyle === 'solid' ? [] : [element.strokeStyle]),
    ...(element.opacity === 100 ? [] : [`${element.opacity} % opaque`]),
    ...(isSceneArrow(element) && points.length > 2 ? [`${points.length} points`] : []),
    ...(element.startArrowhead
      ? [element.endArrowhead ? HEADS_AT_BOTH_ENDS : HEAD_AT_ITS_START]
      : []),
    ...(text && text !== element && text.strokeColor !== COLORS.black[0]
      ? [`words in ${text.strokeColor}`]
      : []),
    ...(groupIds.length > 0 ? [`group ${groupIds.at(-1)}`] : []),
    ...(typeof website === 'string' ? [`link to ${website}`] : []),
    ...(element.locked ? ['locked by the user'] : []),
  ];
}

const signOf = ({ kind, more = [] }: DrawnElement): ArrowSign =>
  kind === 'line'
    ? '—'
    : more.includes(HEAD_AT_ITS_START)
      ? '←'
      : more.includes(HEADS_AT_BOTH_ENDS)
        ? '↔'
        : '→';

/** Its places matter more than in the other kinds: only they say what belongs together. */
export function tellElements(content: DrawingContent, titleOf: TitleOf): string[] {
  const elements = describeElements(content);
  const placeOf = ({ x = 0, y = 0, width, height }: DrawnElement) =>
    `at (${x}, ${y}), ${width} × ${height}`;
  const names = namesOf(
    elements.map((one) => ({ id: one.id, words: one.words ?? `${one.kind} ${placeOf(one)}` })),
  );
  const nameOf = (id: string) => names.get(id) ?? 'something that is gone';
  const tell = (element: DrawnElement) => {
    const { kind, words, note, linkTo = null, color, more = [] } = element;
    return tellThing(
      {
        words: words ?? kind,
        conceptId: linkTo,
        note,
        more: [...(words ? [kind] : []), placeOf(element), ...(color ? [color] : []), ...more],
      },
      titleOf,
    );
  };
  const isArrow = ({ kind }: DrawnElement) => kind === 'arrow' || kind === 'line';
  const {
    arrows = [],
    strokes = [],
    frames = [],
    others = [],
  } = Object.groupBy(elements, (one) =>
    isArrow(one)
      ? 'arrows'
      : one.kind === 'freehand' && !one.linkTo && !one.note
        ? 'strokes'
        : one.kind === 'frame'
          ? 'frames'
          : 'others',
  );
  const inOrder = (some: readonly DrawnElement[]) =>
    inReadingOrder(some.map((one) => ({ ...one, x: one.x ?? 0, y: one.y ?? 0 })));
  return [
    'This is a free drawing, told from top to bottom. x grows to the right, and y downwards. What has an id after its words is a concept.',
    ...inOrder(frames).flatMap((frame) => [
      [
        `In the frame "${nameOf(frame.id)}", ${placeOf(frame)}:`,
        ...(frame.note || frame.linkTo ? [tell(frame)] : []),
        ...inOrder(others.filter(({ inside }) => inside === frame.id)).map(tell),
      ].join('\n'),
    ]),
    ...section(
      frames.length > 0 ? 'In no frame:' : 'Shapes and words:',
      inOrder(others.filter(({ inside }) => !inside || !names.has(inside))).map(tell),
    ),
    ...section(
      'Arrows and lines, which are only drawn:',
      arrows.map((arrow) => {
        const { from, to, words = '', note, linkTo, color, more = [], ...place } = arrow;
        const { x = 0, y = 0, width = 0, height = 0 } = place;
        return tellArrow({
          from: from ? nameOf(from) : `(${x}, ${y})`,
          to: to
            ? nameOf(to)
            : from && place.x === undefined
              ? ''
              : `(${x + width}, ${y + height})`,
          sign: signOf(arrow),
          words,
          note,
          more: [
            ...(color ? [color] : []),
            ...more.filter((one) => one !== HEAD_AT_ITS_START && one !== HEADS_AT_BOTH_ENDS),
            ...(linkTo ? [leadsTo(linkTo, titleOf)] : []),
          ],
        });
      }),
    ),
    ...(strokes.length > 0
      ? [
          `${strokes.length === 1 ? '1 stroke is' : `${strokes.length} strokes are`} drawn by hand${strokes.length > 5 ? '' : `: ${strokes.map(placeOf).join('; ')}`}.`,
        ]
      : []),
  ];
}
