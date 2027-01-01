import { useLayoutEffect, useRef, useState } from 'react';
import { fitTabs, type TabSizes } from './fit-tabs';

const widthOf = (element: Element | null | undefined) =>
  element?.getBoundingClientRect().width ?? 0;

/**
 * Finds out which tabs fit into the row. Attach the refs to:
 * - `room`: the part of the row that tabs may use;
 * - `tail`: what always follows them there;
 * - `ruler`: a hidden copy of every tab in its natural width, and of the button for the others.
 */
export function useFittingTabs(names: readonly string[], current: number) {
  const room = useRef<HTMLDivElement>(null);
  const tail = useRef<HTMLDivElement>(null);
  const ruler = useRef<HTMLDivElement>(null);
  const [sizes, setSizes] = useState<TabSizes>({ room: 0, more: 0, tabs: [] });
  const namesAsText = JSON.stringify(names);

  useLayoutEffect(() => {
    // Rounded to the safe side: a tab that lacks a fraction of a pixel would lose its last letter.
    const measure = () =>
      setSizes({
        room: Math.floor(widthOf(room.current) - widthOf(tail.current)),
        more: Math.ceil(widthOf(ruler.current?.lastElementChild)),
        tabs: (JSON.parse(namesAsText) as string[]).map((_, index) =>
          Math.ceil(widthOf(ruler.current?.children[index])),
        ),
      });
    // The window, the side panel, the font and the interface scale all change what fits.
    const observer = new ResizeObserver(measure);
    for (const ref of [room, tail, ruler]) if (ref.current) observer.observe(ref.current);
    measure();
    return () => observer.disconnect();
  }, [namesAsText]);

  return { room, tail, ruler, shown: fitTabs(sizes, current) };
}
