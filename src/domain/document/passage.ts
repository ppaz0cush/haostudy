import type { Id } from '../entities/common';
import type { DocBlock } from '../entities/document';
import { rateLine } from '../queries/hits';
import { DRAWING_BLOCK } from './drawings';
import { linesOf } from './plain-text';

/** The place in a document where somebody finds what was searched for. */
export interface Passage {
  blockId: Id;
  /** One line of the block. */
  text: string;
  /** The words are in the drawing that the block shows. */
  isDrawn: boolean;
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
    const lines = isDrawn
      ? (drawn[String(block.props.drawingId)]?.split('\n') ?? [])
      : linesOf(block);
    for (const text of lines) {
      const rating = rateLine(text, words);
      if (rating <= bestRating) continue;
      best = { blockId: block.id, text, isDrawn };
      bestRating = rating;
    }
    block.children.forEach(visit);
  };
  blocks.forEach(visit);
  return best;
}
