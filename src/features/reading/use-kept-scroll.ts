import { useEffect, useRef, useState } from 'react';
import { NavigationType, useLocation, useNavigationType } from 'react-router';

/** Where each place in the history of this tab was scrolled to. */
const kept = new Map<string, number>();
const PATIENCE = 3_000;

/** Whoever goes back or forward finds the text where he left it, and not at the heading that he once came to. */
export function useKeptScroll<T extends HTMLElement>(name: string) {
  const ref = useRef<T>(null);
  const { key } = useLocation();
  const type = useNavigationType();
  const place = `${name} ${key}`;
  // Only once for each visit: as soon as it is shown, there is something to remember for the next one.
  const arrive = () => ({ place, isReturning: type === NavigationType.Pop && kept.has(place) });
  const [visited, setVisited] = useState(arrive);
  if (visited.place !== place) setVisited(arrive());
  const { isReturning } = visited;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let frame = 0;
    const target = isReturning ? kept.get(place) : undefined;
    const remember = () => kept.set(place, element.scrollTop);
    const start = () => {
      remember();
      element.addEventListener('scroll', remember, { passive: true });
    };
    if (target === undefined) start();
    else {
      // The text may need a moment until it is long enough.
      const until = performance.now() + PATIENCE;
      const restore = () => {
        element.scrollTop = target;
        if (Math.abs(element.scrollTop - target) < 2 || performance.now() > until) start();
        else frame = requestAnimationFrame(restore);
      };
      const stop = () => {
        cancelAnimationFrame(frame);
        start();
      };
      restore();
      element.addEventListener('wheel', stop, { once: true, passive: true });
      return () => {
        cancelAnimationFrame(frame);
        element.removeEventListener('wheel', stop);
        element.removeEventListener('scroll', remember);
      };
    }
    return () => element.removeEventListener('scroll', remember);
  }, [place, isReturning]);

  return { ref, isReturning };
}
