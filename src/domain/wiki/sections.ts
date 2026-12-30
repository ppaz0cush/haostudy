import type { Id } from '../entities/common';
import type { DocBlock } from '../entities/document';
import { inlineContent, inlineToText } from '../document/plain-text';
import { diagramIdsIn } from './links';

/** A heading of an article with what is below it, for the outline. */
export interface Section {
  blockId: Id;
  text: string;
  /** “2.1”, counted from the highest level that the text uses. */
  number: string;
  depth: number;
  /** The diagrams between this heading and the next one. */
  diagramIds: readonly Id[];
}

export function sectionsOf(blocks: readonly DocBlock[]): Section[] {
  const found: { blockId: Id; text: string; level: number; diagramIds: Id[] }[] = [];
  const visit = (block: DocBlock) => {
    if (block.type === 'heading') {
      const text = inlineToText(inlineContent(block)).replace(/\s+/g, ' ').trim();
      if (text) {
        const level = Number(block.props.level ?? 1);
        found.push({ blockId: block.id, text, level, diagramIds: [] });
      }
    }
    found.at(-1)?.diagramIds.push(...diagramIdsIn([{ ...block, children: [] }]));
    block.children.forEach(visit);
  };
  blocks.forEach(visit);
  const levels = [...new Set(found.map(({ level }) => level))].toSorted((a, b) => a - b);
  const counts: number[] = [];
  return found.map(({ level, ...section }) => {
    // A heading can be two levels below the one before. It is only one step deeper then.
    const depth = Math.min(levels.indexOf(level), counts.length);
    counts.length = depth + 1;
    counts[depth] = (counts[depth] ?? 0) + 1;
    return { ...section, depth, number: counts.join('.') };
  });
}
