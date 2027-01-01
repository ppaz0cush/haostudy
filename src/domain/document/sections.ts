import type { Id } from '../entities/common';
import type { DocBlock } from '../entities/document';
import { DIAGRAM_BLOCK } from './diagrams';
import { inlineToText } from './inline-text';
import { inlineContent } from './plain-text';

/** A heading of a text with what is below it, for the outline in which it can be changed. */
export interface Section {
  blockId: Id;
  text: string;
  depth: number;
  /** The blocks of the diagrams between this heading and the next one. */
  diagramIds: readonly Id[];
}

export function sectionsOf(blocks: readonly DocBlock[]): Section[] {
  const found: { blockId: Id; text: string; level: number; diagramIds: Id[] }[] = [];
  const visit = (block: DocBlock) => {
    if (block.type === DIAGRAM_BLOCK) {
      found.at(-1)?.diagramIds.push(block.id);
      return;
    }
    if (block.type === 'heading') {
      const text = inlineToText(inlineContent(block)).replace(/\s+/g, ' ').trim();
      if (text) {
        const level = Number(block.props.level ?? 1);
        found.push({ blockId: block.id, text, level, diagramIds: [] });
      }
    }
    block.children.forEach(visit);
  };
  blocks.forEach(visit);
  const levels = [...new Set(found.map(({ level }) => level))].toSorted((a, b) => a - b);
  let above = -1;
  return found.map(({ level, ...section }) => {
    // A heading can be two levels below the one before. It is only one step deeper then.
    const depth = Math.min(levels.indexOf(level), above + 1);
    above = depth;
    return { ...section, depth };
  });
}

/** The section that a block is in, or the first one. */
export function sectionWith(
  blocks: readonly DocBlock[],
  sections: readonly Section[],
  blockId: Id | null,
): Section | undefined {
  const byHeading = new Map(sections.map((section) => [section.blockId, section]));
  let present: Section | undefined;
  const find = (all: readonly DocBlock[]): boolean =>
    all.some((block) => {
      present = byHeading.get(block.id) ?? present;
      return block.id === blockId || find(block.children);
    });
  return (find(blocks) ? present : undefined) ?? sections[0];
}
