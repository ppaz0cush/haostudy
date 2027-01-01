import type { Id } from '../entities/common';
import type { DocBlock } from '../entities/document';
import { DIAGRAM_BLOCK } from './diagrams';
import { inlineToText } from './inline-text';
import { inlineContent, textLinesOf } from './plain-text';

export interface OutlineEntry {
  blockId: Id;
  text: string;
  /** 0 for the highest level that the text uses, whichever that is. */
  depth: number;
}

/** From here on, a text is longer than what fits on a screen or two. */
const LONG_TEXT = 1800;
const FEWEST_ENTRIES = 3;
/** Deeper headings belong to the details of a section and would hide its neighbors. */
const LEVELS = 3;

/** The headings of a long text, also those in folded parts and boxes. Empty for a text that needs no overview. */
export function documentOutline(blocks: readonly DocBlock[]): OutlineEntry[] {
  const headings: { blockId: Id; text: string; level: number }[] = [];
  let length = 0;
  const visit = (block: DocBlock) => {
    if (block.type === DIAGRAM_BLOCK) return;
    for (const line of textLinesOf(block)) length += line.length;
    if (block.type === 'heading') {
      const text = inlineToText(inlineContent(block)).replace(/\s+/g, ' ').trim();
      if (text) headings.push({ blockId: block.id, text, level: Number(block.props.level ?? 1) });
    }
    block.children.forEach(visit);
  };
  blocks.forEach(visit);
  if (length < LONG_TEXT) return [];
  const levels = [...new Set(headings.map(({ level }) => level))].toSorted((a, b) => a - b);
  const entries = headings
    .map(({ level, ...heading }) => ({ ...heading, depth: levels.indexOf(level) }))
    .filter(({ depth }) => depth < LEVELS);
  return entries.length < FEWEST_ENTRIES ? [] : entries;
}
