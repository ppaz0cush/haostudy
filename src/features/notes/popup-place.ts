import { useEffect, useEffectEvent, useLayoutEffect, useState, type RefObject } from 'react';
import { closeNote, type OpenNote } from './open-note';

const WIDTH = 320;
const TALLEST = 420;
/** With less room than this below, it opens above when there is more. */
const ENOUGH = 260;
const GAP = 6;
/** The mouse needs a moment from the anchor into the note. */
const LEAVING = 260;

/** Calls `onLeave` when neither the mouse nor the keyboard is at the note or at what it is on any more, unless somebody writes in it. */
export function useLeaving(
  popup: RefObject<HTMLDivElement | null>,
  { place, isWriting, isLeaving }: OpenNote,
  onLeave: () => void,
): void {
  const leave = useEffectEvent(onLeave);
  useEffect(() => {
    if (isWriting || isLeaving) return;
    let timer = 0;
    const stop = () => {
      clearTimeout(timer);
      timer = 0;
    };
    const move = (event: PointerEvent) => {
      const isHere =
        place.isAt(event) || place.hasFocus() || popup.current?.contains(event.target as Node);
      if (isHere) stop();
      else if (timer === 0) timer = window.setTimeout(leave, LEAVING);
    };
    const blur = () => {
      if (place.hasFocus() && timer === 0) timer = window.setTimeout(leave, LEAVING);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('focusout', blur);
    return () => {
      stop();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('focusout', blur);
    };
  }, [popup, isWriting, isLeaving, place]);
}

/** Where the mouse is, or the first line. */
function lineOf({ place }: OpenNote): DOMRect {
  const rects = place.rects();
  const hovered = rects.find(
    ({ top, bottom, left, right }) =>
      pointer.y >= top && pointer.y <= bottom && pointer.x >= left && pointer.x <= right,
  );
  return hovered ?? rects[0]!;
}

const pointer = { x: -1, y: -1 };
window.addEventListener(
  'pointermove',
  ({ clientX, clientY }) => Object.assign(pointer, { x: clientX, y: clientY }),
  { capture: true, passive: true },
);

export function opensAbove(note: OpenNote): boolean {
  const { top, bottom } = lineOf(note);
  const below = window.innerHeight - bottom;
  return below < ENOUGH && top > below;
}

/** Beside its anchor, and never outside of the window. What is written moves nothing that was there before. */
export function usePosition(
  popupRef: RefObject<HTMLDivElement | null>,
  note: OpenNote,
  isAbove: boolean,
  isInDialog: boolean,
): void {
  const [line] = useState(() => note.place.rects().indexOf(lineOf(note)));
  const { place, isWriting, key } = note;
  const close = useEffectEvent(() => {
    if (!isWriting) closeNote(key);
  });
  useLayoutEffect(() => {
    const element = popupRef.current!;
    if (isInDialog) element.showPopover?.();
    const put = () => {
      const rects = place.rects();
      const { left, top, bottom } = rects[Math.max(0, line)] ?? rects[0]!;
      const { innerWidth, innerHeight } = window;
      const room = (isAbove ? top : innerHeight - bottom) - 2 * GAP;
      const height = Math.min(TALLEST, Math.max(room, 120));
      const x = Math.max(GAP, Math.min(left, innerWidth - WIDTH - GAP));
      const tall = Math.min(element.offsetHeight, height);
      const y = isAbove ? innerHeight - top + GAP : bottom + GAP;
      const edge = Math.max(GAP, Math.min(y, innerHeight - tall - GAP));
      element.style.maxHeight = `${height}px`;
      element.style.left = `${x}px`;
      element.style.top = isAbove ? 'auto' : `${edge}px`;
      element.style.bottom = isAbove ? `${edge}px` : 'auto';
    };
    put();
    const sizes = new ResizeObserver(put);
    sizes.observe(element);
    const scroll = ({ target }: Event) => {
      if (target instanceof Node && element.contains(target)) return;
      put();
      close();
    };
    window.addEventListener('resize', put);
    window.addEventListener('scroll', scroll, true);
    return () => {
      sizes.disconnect();
      window.removeEventListener('resize', put);
      window.removeEventListener('scroll', scroll, true);
    };
  }, [popupRef, place, line, isAbove, isInDialog]);
}
