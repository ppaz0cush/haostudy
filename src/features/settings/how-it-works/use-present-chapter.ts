import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useLocation } from 'react-router';

/** How far below the top of the window somebody reads. */
const READING_LINE = 150;

interface Addressed {
  id: string;
  formerly?: readonly string[];
}

/** The chapter that is being read, for the list beside it. Goes to the one that the address names. */
export function usePresentChapter(chapters: readonly Addressed[]): string {
  const { hash, key } = useLocation();
  const named = chapters.find(({ id, formerly = [] }) => [id, ...formerly].includes(hash.slice(1)));
  const chosen = (named ?? chapters[0]!).id;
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
    const present = isAtEnd
      ? chapters.at(-1)
      : chapters.findLast(
          ({ id }) => document.getElementById(id)!.getBoundingClientRect().top <= READING_LINE,
        );
    setRead({ key, id: (present ?? chapters[0]!).id });
  });
  useEffect(() => {
    let frame = 0;
    const begin = () => moved();
    const scroll = ({ target }: Event) => {
      // The list beside it scrolls as well in a low window.
      const isPage = target instanceof HTMLElement && target.querySelector(`#${chapters[0]!.id}`);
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
  }, [chapters]);

  return read.key === key ? read.id : chosen;
}
