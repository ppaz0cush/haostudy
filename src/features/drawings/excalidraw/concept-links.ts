import {
  conceptOfLink,
  isInElement,
  isSceneArrow,
  noteOfElement,
  wordsOfElement,
  type SceneElement,
} from '@/domain';
import { SPACE } from '@/shared/config/space';
import type { PlacedSigns } from '../engine';

/** Where the address of a concept is while the drawing is open. */
const POINTER = 'concept';
/** While it is open: the workspace of this concept. What is copied takes it along. */
const FROM = 'space';
/** Where the address of a website is stored, for something that also points to a concept: an element has only one link. */
const WEBSITE = 'website';
/** While it is open: the user has chosen himself where it leads, or that it leads nowhere. Undo and redo carry it along with that. */
const CHOSEN = 'isChosen';

type Linked = Pick<SceneElement, 'link' | 'customData'>;

/** The address of the concept that an element points to, on the canvas as well as in what is stored. */
export const pointerOf = ({ link, customData }: Linked): string | null => {
  const pointer = customData?.[POINTER];
  return typeof pointer === 'string' ? pointer : link && conceptOfLink(link) ? link : null;
};

export const isChosen = ({ customData }: Linked): boolean => customData?.[CHOSEN] === true;

/** Null takes it off. */
export function pointElement<T extends Linked>(
  element: T,
  pointer: string | null,
  byUser = false,
): T {
  const { [POINTER]: _old, [FROM]: _from, [CHOSEN]: _before, ...others } = element.customData ?? {};
  const link = element.link && conceptOfLink(element.link) ? null : element.link;
  const customData = {
    ...others,
    ...(pointer && { [POINTER]: pointer, [FROM]: SPACE }),
    ...(byUser && { [CHOSEN]: true }),
  };
  return { ...element, link, customData };
}

/**
 * What is stored is the `link` of the element, as everywhere. On the canvas it is beside it, because Excalidraw draws a sign of its own on everything with a link, and there is
 * no setting for that.
 */
export const asOnCanvas = <T extends Linked>(elements: readonly T[]): T[] =>
  elements.map((element) => {
    const pointer = pointerOf(element);
    if (!pointer || pointer !== element.link) return element;
    const { [WEBSITE]: website, ...others } = element.customData ?? {};
    const pointed = pointElement({ ...element, customData: others }, pointer);
    return typeof website === 'string' ? { ...pointed, link: website } : pointed;
  });

/** What was copied from a drawing. Tech and Life have no concept in common, so what is one there is only its words here. */
export const asPasted = <T extends Linked>(elements: readonly T[]): T[] =>
  asOnCanvas(elements).map((element) => {
    const from = element.customData?.[FROM];
    return !from || from === SPACE ? element : pointElement(element, null);
  });

export function asStored<T extends Linked>(element: T): T {
  if (!element.customData) return element;
  const { [POINTER]: pointer, [FROM]: _from, [CHOSEN]: _chosen, ...own } = element.customData;
  const website = typeof pointer === 'string' && element.link ? { [WEBSITE]: element.link } : {};
  const others = { ...own, ...website };
  const { customData: _all, ...rest } = element;
  return {
    ...rest,
    ...(typeof pointer === 'string' && { link: pointer }),
    ...(Object.keys(others).length > 0 && { customData: others }),
  } as unknown as T;
}

/** The upper right corner, also of something that was turned, and the middle of an arrow. */
function cornerOf(element: SceneElement): { x: number; y: number } {
  const { x, y, width, height, angle, points } = element;
  if (isSceneArrow(element) && points && points.length > 0) {
    const [before, after] = [
      points[Math.floor((points.length - 1) / 2)]!,
      points[Math.ceil((points.length - 1) / 2)]!,
    ];
    return { x: x + (before[0] + after[0]) / 2 + 8, y: y + (before[1] + after[1]) / 2 - 14 };
  }
  const [right, up] = [width / 2, -height / 2];
  return {
    x: x + width / 2 + right * Math.cos(angle) - up * Math.sin(angle) + 4,
    y: y + height / 2 + right * Math.sin(angle) + up * Math.cos(angle),
  };
}

/** Where the signs of a drawing belong. `exists` says whether a concept is still there. */
export const placeSigns = (
  elements: ReadonlyMap<string, SceneElement>,
  exists: (conceptId: string) => boolean,
): PlacedSigns[] =>
  [...elements.values()].flatMap((element) => {
    const note = noteOfElement(element);
    const pointer = pointerOf(element);
    const found = pointer && conceptOfLink(pointer);
    const conceptId = found && exists(found) ? found : null;
    if ((!note && !conceptId) || isInElement(element, elements)) return [];
    const name = wordsOfElement(element, elements);
    return [{ id: element.id, ...cornerOf(element), name, note, conceptId }];
  });
