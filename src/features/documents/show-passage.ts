import { useEffect, useEffectEvent } from 'react';
import { placeInDiagram, visibleDiagrams, type DocBlock, type Id } from '@/domain';
import type { PassageTarget } from '@/navigation';
import { scrollTo } from '@/shared/lib/scroll-to';
import { openDiagram, type TextPlace } from './open-diagram';

const MARK_TIME = 2600;

/** The diagram that is in the text itself, for one that is in a note of another. */
const outermost = (blocks: readonly DocBlock[], id: Id): Id =>
  visibleDiagrams(blocks).find(
    (diagram) => diagram.id === id || diagram.notes.some((note) => hasBlock(note.blocks, id)),
  )?.id ?? id;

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
  place: TextPlace,
): void {
  const { blockId: wanted, request } = passage ?? {};
  const found = (wanted && stored && placeInDiagram(stored, wanted)) || null;
  const blockId = found && stored ? outermost(stored, found.diagram.id) : wanted;
  const isThere = blockId !== undefined && stored !== null && hasBlock(stored, blockId);
  useEffect(() => {
    const content = isThere && request !== undefined && text && contentOf(text, blockId);
    if (!content) return;
    openFolded(content);
    mark(content);
    const isLong = content.offsetHeight > window.innerHeight / 2;
    return scrollTo(text, content, isLong ? 'start' : 'center');
  }, [text, blockId, request, isThere]);

  // Beside the text, the page has opened it already.
  const isInside = found !== null && wanted !== found.diagram.id && !place.open;
  const openInside = useEffectEvent((id: Id) => {
    if (found) openDiagram(place, found.diagram, id);
  });
  useEffect(() => {
    if (isInside && wanted !== undefined && request !== undefined) openInside(wanted);
  }, [isInside, wanted, request]);
}
