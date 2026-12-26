import { useEffect } from 'react';
import type { DocBlock, Id } from '@/domain';
import type { PassageTarget } from '@/navigation';
import { scrollTo } from '@/shared/lib/scroll-to';

const MARK_TIME = 2600;

const hasBlock = (blocks: readonly DocBlock[], id: Id): boolean =>
  blocks.some((block) => block.id === id || hasBlock(block.children, id));

/** What a block shows itself, without the blocks that are nested below it. A drawing is empty for a moment. */
export function contentOf(text: HTMLElement, id: Id): HTMLElement | null {
  const name = CSS.escape(id);
  const block = text.querySelector<HTMLElement>(
    `.bn-block-outer[data-id="${name}"], [data-block="${name}"]`,
  );
  return block?.querySelector<HTMLElement>('.bn-block-content, [data-block] > *') ?? block;
}

/** Opens the folded parts around it. In the editor, only the button of a part knows how to do that. */
export function openFolded(content: HTMLElement): void {
  let part = content.closest('[data-block]')?.parentElement?.closest('details');
  while (part) {
    part.open = true;
    part = part.parentElement?.closest('details');
  }
  const own = content.closest('.bn-block-outer');
  let toggle = own?.parentElement?.closest('.bn-toggle-frame');
  while (toggle) {
    toggle.querySelector<HTMLElement>(':scope > [aria-expanded="false"]')?.click();
    toggle = toggle.parentElement?.closest('.bn-toggle-frame');
  }
}

/** Goes to the beginning of a block, wherever it is. */
export function goToBlock(text: HTMLElement, id: Id): void {
  const content = contentOf(text, id);
  if (!content) return;
  openFolded(content);
  scrollTo(text, content);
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
    openFolded(content);
    mark(content);
    const isLong = content.offsetHeight > window.innerHeight / 2;
    return scrollTo(text, content, isLong ? 'start' : 'center');
  }, [text, blockId, request, isThere]);
}
