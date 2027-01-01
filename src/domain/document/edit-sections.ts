import type { Id } from '../entities/common';
import type { DocBlock } from '../entities/document';
import { inlineToText } from './inline-text';
import { bothNotes } from './notes-in-text';
import { inlineContent, notesOf } from './plain-text';

/**
 * Changes to the headings of a text, each with everything below it. What is not possible, such as moving the first one up,
 * returns the same blocks.
 */
type Blocks = readonly DocBlock[];

const HIGHEST = 6;
const levelOf = ({ type, props }: DocBlock): number =>
  type === 'heading' ? Number(props.level ?? 1) : Infinity;

const block = (type: string, rest: Partial<DocBlock> = {}): DocBlock => ({
  id: crypto.randomUUID(),
  type,
  props: {},
  content: [],
  children: [],
  ...rest,
});
const words = (text: string): DocBlock['content'] => [{ type: 'text', text, styles: {} }];

/** Changes the list that a heading is in, which can be within another block. */
function around(
  blocks: Blocks,
  headingId: Id,
  edit: (list: Blocks, start: number) => Blocks,
): Blocks {
  const start = blocks.findIndex(({ id }) => id === headingId);
  if (start >= 0) return edit(blocks, start);
  let isChanged = false;
  const next = blocks.map((one) => {
    const children = around(one.children, headingId, edit);
    if (children === one.children) return one;
    isChanged = true;
    return { ...one, children: [...children] };
  });
  return isChanged ? next : blocks;
}

/** Where the next heading comes that is at least as high as this level. */
function endOf(list: Blocks, start: number, level: number): number {
  const end = list.findIndex((one, index) => index > start && levelOf(one) <= level);
  return end < 0 ? list.length : end;
}

/** The section before this one below the same heading. */
function previousOf(list: Blocks, start: number): number {
  const level = levelOf(list[start]!);
  const index = list.findLastIndex((one, at) => at < start && levelOf(one) <= level);
  return index >= 0 && levelOf(list[index]!) === level ? index : -1;
}

export const renameHeading = (blocks: Blocks, id: Id, text: string): Blocks =>
  around(blocks, id, (list, start) => {
    const heading = list[start]!;
    if (inlineToText(inlineContent(heading)).trim() === text) return list;
    // Notes on its words are on all of it then, because the words can be others.
    const note = notesOf(heading).reduce(bothNotes, '');
    const props = note ? { ...heading.props, note } : heading.props;
    return list.with(start, { ...heading, props, content: words(text) });
  });

/** A heading with an empty line, behind another section and as high as that, or at the end. */
export function addSection(
  blocks: Blocks,
  behindId: Id | null,
  text: string,
): { blocks: Blocks; headingId: Id } {
  const create = (level: number) => [
    block('heading', { props: { level }, content: words(text) }),
    block('paragraph'),
  ];
  let added = create(2);
  const next =
    behindId === null
      ? [...blocks, ...added]
      : around(blocks, behindId, (list, start) => {
          const level = levelOf(list[start]!);
          added = create(level);
          return list.toSpliced(endOf(list, start, level), 0, ...added);
        });
  return { blocks: next, headingId: added[0]!.id };
}

export const removeSection = (blocks: Blocks, id: Id): Blocks =>
  around(blocks, id, (list, start) =>
    list.toSpliced(start, endOf(list, start, levelOf(list[start]!)) - start),
  );

/** Changes places with the section before or after it. */
export const moveSection = (blocks: Blocks, id: Id, by: -1 | 1): Blocks =>
  around(blocks, id, (list, start) => {
    const level = levelOf(list[start]!);
    const first = by < 0 ? previousOf(list, start) : start;
    const second = by < 0 ? start : endOf(list, start, level);
    const other = by < 0 ? first : second;
    if (other < 0 || other >= list.length || levelOf(list[other]!) !== level) return list;
    const end = endOf(list, second, level);
    return [
      ...list.slice(0, first),
      ...list.slice(second, end),
      ...list.slice(first, second),
      ...list.slice(end),
    ];
  });

/** Makes it a part of the section before it, or takes it out of the one that it is in. */
export const nestSection = (blocks: Blocks, id: Id, by: -1 | 1): Blocks =>
  around(blocks, id, (list, start) => {
    const level = levelOf(list[start]!);
    const end = endOf(list, start, level);
    const above = list.findLast((one, index) => index < start && levelOf(one) < level);
    if (by > 0 ? previousOf(list, start) < 0 : !above) return list;
    const step = by > 0 ? 1 : levelOf(above!) - level;
    const deepest = Math.max(
      ...list.slice(start, end).map((one) => (one.type === 'heading' ? levelOf(one) : 0)),
    );
    if (deepest + step > HIGHEST) return list;
    return list.map((one, index) =>
      index >= start && index < end && one.type === 'heading'
        ? { ...one, props: { ...one.props, level: levelOf(one) + step } }
        : one,
    );
  });

/** Behind the words of the section, and before the headings in it. */
export const addToSection = (blocks: Blocks, headingId: Id, added: DocBlock): Blocks =>
  around(blocks, headingId, (list, start) => list.toSpliced(endOf(list, start, HIGHEST), 0, added));
