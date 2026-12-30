import { useEffect, useEffectEvent, type RefObject } from 'react';
import type { Section } from '@/domain';

/** How far below the upper edge somebody reads. */
const READING_LINE = 120;

/** Tells which section the user has scrolled to. Not what the app has scrolled to for him. */
export function useReadSection(
  area: RefObject<HTMLElement | null>,
  sections: readonly Section[],
  isOn: boolean,
  onRead: (section: Section) => void,
): void {
  const tell = useEffectEvent(() => {
    const element = area.current;
    if (!element) return;
    const line = element.getBoundingClientRect().top + READING_LINE;
    let present: Section | undefined;
    for (const section of sections) {
      const name = CSS.escape(section.blockId);
      const heading = element.querySelector(`[data-id="${name}"], [data-block="${name}"]`);
      if (!heading || heading.getBoundingClientRect().top > line) continue;
      present = section;
    }
    if (present) onRead(present);
  });
  useEffect(() => {
    const element = area.current;
    if (!element || !isOn) return;
    let frame = 0;
    let isByUser = false;
    const begin = () => {
      isByUser = true;
    };
    const scroll = () => {
      if (!isByUser) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => tell());
    };
    const end = () => {
      isByUser = false;
    };
    element.addEventListener('wheel', begin, { passive: true });
    element.addEventListener('pointerdown', begin);
    element.addEventListener('scroll', scroll, { passive: true });
    element.addEventListener('scrollend', end);
    return () => {
      cancelAnimationFrame(frame);
      element.removeEventListener('wheel', begin);
      element.removeEventListener('pointerdown', begin);
      element.removeEventListener('scroll', scroll);
      element.removeEventListener('scrollend', end);
    };
  }, [area, isOn]);
}
