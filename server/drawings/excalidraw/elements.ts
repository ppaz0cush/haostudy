import type { Element } from './scene';

/** What programs read, and what Excalidraw calls it. A line is an arrow without heads. */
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

/** The shades of the palette in the drawing program: a dark one for lines, and a pale one that black words stand on. */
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
  ({ type }: Pick<Element, 'type'>): boolean =>
    types.includes(type);
/** They can have words in them. */
export const isShape = isIn(['rectangle', 'ellipse', 'diamond']);
export const isLinear = isIn(['arrow', 'line']);
export const isFrame = isIn(['frame', 'magicframe']);
