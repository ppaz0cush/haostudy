import type { Id } from '../entities/common';
import type { DocBlock } from '../entities/document';
import { rateLine } from '../queries/hits';
import { DRAWING_BLOCK } from './drawings';
import { readableLinesOf } from './plain-text';

/** The place in a document where somebody finds what was searched for. */
export interface Passage {
  blockId: Id;
  /** One line of the block. */
  text: string;
  /** The words are in the drawing that the block shows. */
  isDrawn: boolean;
  drawingId?: Id | undefined;
  /** They are in a note, and this is what it is on. */
  noteOn?: string | undefined;
}

/**
 * The first of the places that have the most of the words. `words` come from `queryWords`, and `drawn` has the texts of
 * the drawings by their id.
 */
export function findPassage(
  blocks: readonly DocBlock[],
  words: readonly string[],
  drawn: Readonly<Record<Id, string>> = {},
): Passage | null {
  let best: Passage | null = null;
  let bestRating = 0;
  const visit = (block: DocBlock) => {
    const isDrawn = block.type === DRAWING_BLOCK;
    const drawingId = isDrawn ? String(block.props.drawingId) : undefined;
    const lines: { text: string; noteOn?: string }[] = drawingId
      ? (drawn[drawingId]?.split('\n') ?? []).map((text) => ({ text }))
      : readableLinesOf(block);
    for (const { text, noteOn } of lines) {
      const rating = rateLine(text, words);
      if (rating <= bestRating) continue;
      best = { blockId: block.id, text, isDrawn, drawingId, noteOn };
      bestRating = rating;
    }
    block.children.forEach(visit);
  };
  blocks.forEach(visit);
  return best;
}
