import { newNonce, type Element } from './scene';
import { NUNITO } from './words';

/** What programs can draw, and what Excalidraw calls it. A line is an arrow without heads, so that it can connect too. */
export const KINDS = {
  box: 'rectangle',
  ellipse: 'ellipse',
  diamond: 'diamond',
  text: 'text',
  arrow: 'arrow',
  line: 'arrow',
  frame: 'frame',
} as const;
export type Kind = keyof typeof KINDS;

/**
 * The shades of the palette in the drawing program: a dark one for lines, and a pale one that black words stand on. Its
 * gray is too pale to be read.
 */
export const COLORS = {
  black: ['#1e1e1e', 'transparent'],
  gray: ['#6c757d', '#e9ecef'],
  red: ['#e03131', '#ffc9c9'],
  orange: ['#e8590c', '#ffd8a8'],
  yellow: ['#f08c00', '#ffec99'],
  green: ['#2f9e44', '#b2f2bb'],
  blue: ['#1971c2', '#a5d8ff'],
  purple: ['#6741d9', '#d0bfff'],
} as const;
export type Color = keyof typeof COLORS;

const isIn =
  (types: readonly string[]) =>
  (element: Pick<Element, 'type'> | undefined): boolean =>
    element !== undefined && types.includes(element.type);
/** They can have words in them. */
export const isShape = isIn(['rectangle', 'ellipse', 'diamond']);
export const isLinear = isIn(['arrow', 'line']);
export const isFrame = isIn(['frame', 'magicframe']);
/** Words that stand for themselves. All others belong to a shape or an arrow. */
export const isFreeText = (element: Element | undefined): boolean =>
  element?.type === 'text' && !element.containerId;
/** What an arrow can hold on to. */
export const isBindable = (element: Element | undefined): boolean =>
  isShape(element) || isFrame(element) || isFreeText(element) || element?.type === 'image';

const ROUNDNESS: Partial<Record<string, number>> = { rectangle: 3, diamond: 2, arrow: 2 };
export const roundnessOf = (type: string): Element['roundness'] => {
  const how = ROUNDNESS[type];
  return how === undefined ? null : { type: how };
};

/** With everything that Excalidraw expects, in the style of the app: clean lines, no sketch. */
export function newElement(id: string, type: string, own: Partial<Element>): Element {
  const isWords = type === 'text';
  return {
    id,
    type,
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    angle: 0,
    strokeColor: COLORS.black[0],
    backgroundColor: COLORS.black[1],
    fillStyle: 'solid',
    strokeWidth: 1,
    strokeStyle: 'solid',
    roughness: 0,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: roundnessOf(type),
    seed: newNonce(),
    version: 1,
    versionNonce: newNonce(),
    updated: Date.now(),
    isDeleted: false,
    boundElements: [],
    link: null,
    locked: false,
    ...(isWords && {
      text: '',
      originalText: '',
      fontSize: 20,
      fontFamily: NUNITO,
      lineHeight: 1.35,
      textAlign: 'left',
      verticalAlign: 'top',
      containerId: null,
      autoResize: true,
    }),
    ...(type === 'arrow' && {
      points: [
        [0, 0],
        [0, 0],
      ],
      lastCommittedPoint: null,
      startBinding: null,
      endBinding: null,
      startArrowhead: null,
      endArrowhead: 'arrow',
      elbowed: false,
    }),
    ...(type === 'frame' && { name: null }),
    ...own,
  };
}
