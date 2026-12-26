import { createContext, use, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { documentOutline, type DocBlock, type Id, type OutlineEntry } from '@/domain';
import { cn } from '@/shared/lib/cn';
import { DetailSection } from '@/shared/ui/DetailPage';
import { contentOf, goToBlock } from './show-passage';

/** How far below the top of the window somebody reads. A heading above that has begun. */
const READING_LINE = 150;

const Place = createContext<{
  element: HTMLElement | null;
  setElement: (element: HTMLElement | null) => void;
} | null>(null);

/** Around a page that has an `OutlinePlace` next to its text. */
export function OutlineProvider({ children }: { children: ReactNode }) {
  const [element, setElement] = useState<HTMLElement | null>(null);
  return <Place value={{ element, setElement }}>{children}</Place>;
}

/**
 * Where the headings of the text appear, and stay while the user scrolls. The text itself puts them there, so they
 * cannot tell anything about an answer that is still hidden.
 */
export function OutlinePlace() {
  const place = use(Place);
  return (
    <div
      ref={place?.setElement}
      className="sticky top-0 z-10 bg-bg pb-2 empty:hidden @max-4xl:hidden"
    />
  );
}

/** The headings of a long text at the side of its page. Nothing for a short one, or where there is no place. */
export function DocumentOutline({
  text,
  blocks,
}: {
  /** The element around the text. */
  text: HTMLElement | null;
  blocks: readonly DocBlock[];
}) {
  const element = use(Place)?.element;
  if (!element || !text) return null;
  const entries = documentOutline(blocks);
  if (entries.length === 0) return null;
  return createPortal(<Entries text={text} entries={entries} />, element);
}

function Entries({ text, entries }: { text: HTMLElement; entries: readonly OutlineEntry[] }) {
  const { present, jump } = usePresentEntry(text, entries);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    // Not with `scrollIntoView`, which would move the page as well.
    const index = entries.findIndex(({ blockId }) => blockId === present);
    const item = list.current?.children[index];
    if (!list.current || !(item instanceof HTMLElement)) return;
    const { scrollTop, clientHeight } = list.current;
    const isVisible =
      item.offsetTop >= scrollTop && item.offsetTop + item.offsetHeight <= scrollTop + clientHeight;
    if (!isVisible) list.current.scrollTop = item.offsetTop - clientHeight / 2;
  }, [entries, present]);

  return (
    <DetailSection title="On this page">
      <ul ref={list} className="relative max-h-[50vh] overflow-y-auto">
        {entries.map(({ blockId, text: label, depth }) => (
          <li key={blockId}>
            <button
              type="button"
              aria-current={blockId === present ? 'location' : undefined}
              onClick={() => jump(blockId)}
              className={cn(
                'block w-full border-l-2 py-0.5 pr-1 text-left leading-5 wrap-anywhere',
                ['pl-3', 'pl-6', 'pl-9'][depth],
                blockId === present
                  ? 'border-accent text-fg'
                  : 'border-line text-fg-muted hover:border-line-strong hover:text-fg',
              )}
            >
              {label}
            </button>
          </li>
        ))}
      </ul>
    </DetailSection>
  );
}

/** The section that is being read, and how to go to another one. */
function usePresentEntry(text: HTMLElement, entries: readonly OutlineEntry[]) {
  const [present, setPresent] = useState<Id | null>(null);
  /** The last sections cannot come up to the reading line. The one that was chosen is the present one nevertheless. */
  const hasJumped = useRef(false);

  useEffect(() => {
    let frame = 0;
    const update = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        if (!hasJumped.current) setPresent(findPresent(text, entries));
      });
    };
    const readOn = () => {
      hasJumped.current = false;
    };
    update();
    document.addEventListener('scroll', update, { capture: true, passive: true });
    for (const type of ['wheel', 'pointerdown', 'keydown'])
      window.addEventListener(type, readOn, { capture: true, passive: true });
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('scroll', update, { capture: true });
      for (const type of ['wheel', 'pointerdown', 'keydown'])
        window.removeEventListener(type, readOn, { capture: true });
    };
  }, [text, entries]);

  const jump = (blockId: Id) => {
    hasJumped.current = true;
    setPresent(blockId);
    goToBlock(text, blockId);
  };
  return { present, jump };
}

function findPresent(text: HTMLElement, entries: readonly OutlineEntry[]): Id | null {
  let present: Id | null = null;
  for (const { blockId } of entries) {
    const heading = contentOf(text, blockId);
    // Within a part that is closed.
    if (!heading?.checkVisibility()) continue;
    if (heading.getBoundingClientRect().top > READING_LINE) break;
    present = blockId;
  }
  return present;
}
