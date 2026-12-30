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

/** A heading with everything below it, up to the next one that is as high. */
export function sectionBlocks(blocks: readonly DocBlock[], headingId: Id): readonly DocBlock[] {
  const start = blocks.findIndex(({ id }) => id === headingId);
  if (start < 0) {
    for (const { children } of blocks) {
      const found = sectionBlocks(children, headingId);
      if (found.length > 0) return found;
    }
    return [];
  }
  const level = Number(blocks[start]?.props.level ?? 1);
  const end = blocks.findIndex(
    ({ type, props }, index) =>
      index > start && type === 'heading' && Number(props.level ?? 1) <= level,
  );
  return blocks.slice(start, end < 0 ? undefined : end);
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
