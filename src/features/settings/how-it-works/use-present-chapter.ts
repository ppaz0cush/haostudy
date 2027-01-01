import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useLocation } from 'react-router';

/** How far below the top of the window somebody reads. */
const READING_LINE = 150;

/** The chapter that is being read, for the list beside it. Goes to the one that the address names. */
export function usePresentChapter(ids: readonly string[]): string {
  const { hash, key } = useLocation();
  const chosen = ids.find((id) => `#${id}` === hash) ?? ids[0]!;
  /** Which one he has scrolled to since. A short chapter at the end cannot come up to the line, so a chosen one is the present one until then. */
  const [read, setRead] = useState({ key, id: chosen });
  /** The visit in which he has moved himself. */
  const movedIn = useRef<string | null>(null);

  const goThere = useEffectEvent((visit: string) => {
    if (movedIn.current === visit) return;
    const chapter = document.getElementById(chosen);
    chapter?.scrollIntoView();
    if (hash) chapter?.focus({ preventScroll: true });
  });
  // By the key of the address, because he can choose the same one again after scrolling away.
  useEffect(() => goThere(key), [key]);
  const moved = useEffectEvent(() => {
    movedIn.current = key;
  });

  const look = useEffectEvent((area: HTMLElement) => {
    if (movedIn.current !== key) return;
    const isAtEnd = area.scrollTop + area.clientHeight >= area.scrollHeight - 2;
    const id = isAtEnd
      ? ids.at(-1)
      : ids.findLast(
          (one) => document.getElementById(one)!.getBoundingClientRect().top <= READING_LINE,
        );
    setRead({ key, id: id ?? ids[0]! });
  });
  useEffect(() => {
    let frame = 0;
    const begin = () => moved();
    const scroll = ({ target }: Event) => {
      // The list beside it scrolls as well in a low window.
      const isPage = target instanceof HTMLElement && target.querySelector(`#${ids[0]}`);
      if (!isPage) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => look(target));
    };
    const begins = ['wheel', 'pointerdown', 'keydown'] as const;
    document.addEventListener('scroll', scroll, { capture: true, passive: true });
    for (const type of begins)
      window.addEventListener(type, begin, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('scroll', scroll, { capture: true });
      for (const type of begins) window.removeEventListener(type, begin, { capture: true });
    };
  }, [ids]);

  return read.key === key ? read.id : chosen;
}
