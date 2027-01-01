import type { PopupAnchor } from '@/shared/ui/menu-types';

/**
 * What a note is on. It opens beside it. A rectangle on the screen, where that is no element, as for a line that was clicked. A function, where the elements can be others at any
 * time, as in an editor.
 */
export type NoteAnchor = PopupAnchor | DOMRect | (() => readonly Element[]);

/** Where a note belongs on the screen. */
export interface NotePlace {
  /** One for each line of the words, as long as they are somewhere. Otherwise where they were last. */
  rects: () => readonly DOMRect[];
  isAt: (event: Pick<PointerEvent, 'clientX' | 'clientY' | 'target'>) => boolean;
  isSame: (other: NotePlace) => boolean;
  element: () => Element | null;
  /** The keyboard is on it. */
  hasFocus: () => boolean;
}

/** Shapes are small, and a hand trembles. */
const AROUND = 2;

const isInside = (rect: DOMRect, x: number, y: number): boolean =>
  x >= rect.left - AROUND &&
  x <= rect.right + AROUND &&
  y >= rect.top - AROUND &&
  y <= rect.bottom + AROUND;

export function placeOfNote(anchor: NoteAnchor): NotePlace {
  if (typeof anchor !== 'function' && !(anchor instanceof Element)) {
    const rect = anchor instanceof DOMRect ? anchor : new DOMRect(anchor.x, anchor.y, 0, 0);
    return {
      rects: () => [rect],
      isAt: ({ clientX, clientY }) => isInside(rect, clientX, clientY),
      isSame: (other) => {
        const [there] = other.element() ? [] : other.rects();
        return there !== undefined && JSON.stringify(there) === JSON.stringify(rect);
      },
      element: () => null,
      hasFocus: () => false,
    };
  }
  const all = typeof anchor === 'function' ? anchor : () => [anchor];
  const elements = () => all().filter((element) => element.isConnected);
  let last: readonly DOMRect[] = [new DOMRect()];
  const place: NotePlace = {
    rects: () => {
      const now = elements()
        .flatMap((element) => [...element.getClientRects()])
        .filter(({ width, height }) => width + height > 0);
      if (now.length > 0) last = now;
      return last;
    },
    isAt: ({ target }) =>
      target instanceof Node && elements().some((element) => element.contains(target)),
    isSame: (other) => {
      const [own] = elements();
      return own !== undefined && own === other.element();
    },
    element: () => elements()[0] ?? null,
    hasFocus: () =>
      elements().some(
        (element) => element === document.activeElement && element.matches(':focus-visible'),
      ),
  };
  place.rects();
  return place;
}
