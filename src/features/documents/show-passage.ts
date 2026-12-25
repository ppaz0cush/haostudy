import { useEffect } from 'react';
import type { DocBlock, Id } from '@/domain';
import type { PassageTarget } from '@/navigation';
import { scrollTo } from '@/shared/lib/scroll-to';

const MARK_TIME = 2600;

const hasBlock = (blocks: readonly DocBlock[], id: Id): boolean =>
  blocks.some((block) => block.id === id || hasBlock(block.children, id));

/** What a block shows itself, without the blocks that are nested below it. A drawing is empty for a moment. */
function contentOf(text: HTMLElement, id: Id): HTMLElement | null {
  const name = CSS.escape(id);
  const block = text.querySelector<HTMLElement>(
    `.bn-block-outer[data-id="${name}"], [data-block="${name}"]`,
  );
  return block?.querySelector<HTMLElement>('.bn-block-content, [data-block] > *') ?? block;
}

/** Whether a toggle is open belongs to the editor, and only its button knows how to open it. */
function openToggles(content: HTMLElement): void {
  const own = content.closest('.bn-block-outer');
  let toggle = own?.parentElement?.closest('.bn-toggle-frame');
  while (toggle) {
    toggle.querySelector<HTMLElement>(':scope > [aria-expanded="false"]')?.click();
    toggle = toggle.parentElement?.closest('.bn-toggle-frame');
  }
}

/** Not with a class: the editor would take a change of its elements for something that was written. */
function mark(content: HTMLElement): void {
  const look = {
    backgroundColor: 'var(--accent-soft)',
    boxShadow: '0 0 0 4px var(--accent-soft)',
    borderRadius: '2px',
  };
  content.animate([look, { ...look, offset: 0.6 }, {}], { duration: MARK_TIME, easing: 'ease-in' });
}

/**
 * Scrolls to a passage as soon as it is there, and marks it for a moment. When the block does not exist any more, the text
 * is shown from its beginning, as always.
 */
export function useShownPassage(
  /** The element around the text. A different one when something else shows the text. */
  text: HTMLElement | null,
  passage: PassageTarget | null | undefined,
  stored: readonly DocBlock[] | null,
): void {
  const { blockId, request } = passage ?? {};
  const isThere = blockId !== undefined && stored !== null && hasBlock(stored, blockId);
  useEffect(() => {
    const content = isThere && request !== undefined && text && contentOf(text, blockId);
    if (!content) return;
    openToggles(content);
    mark(content);
    const isLong = content.offsetHeight > window.innerHeight / 2;
    return scrollTo(text, content, isLong ? 'start' : 'center');
  }, [text, blockId, request, isThere]);
}
