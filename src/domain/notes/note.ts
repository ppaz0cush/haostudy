import { inlineToText } from '../document/inline-text';
import { parseInline, writeNoteLine } from '../document/inline-markdown';
import type { DocBlock, DocInline } from '../entities/document';
import { createId } from '../ids';

/** A line of a note. Its text has nothing but bold, italic, code and links. */
export interface NoteLine {
  kind: 'text' | 'bullet' | 'number';
  /** Only of a line with a number: the one that it shows. */
  number?: number;
  content: readonly DocInline[];
}

const BULLET = /^[-*] (.*)$/;
const NUMBER = /^(\d{1,9})\. (.*)$/;

const inNote = (source: string) => parseInline(source, { isNote: true });

/**
 * A note as it is stored: Markdown with a few things (docs/redesign/model.md, "Notes"). Each line of it is one line here, and what a note cannot have, such as a heading, stays
 * as the signs that somebody has written. So nothing is lost by reading and writing it.
 */
export const readNote = (note: string): NoteLine[] =>
  note.split(/\r\n?|\n/).map((line): NoteLine => {
    const [, point] = BULLET.exec(line) ?? [];
    if (point !== undefined) return { kind: 'bullet', content: inNote(point) };
    const [, number, item] = NUMBER.exec(line) ?? [];
    if (item !== undefined)
      return { kind: 'number', number: Number(number), content: inNote(item) };
    return { kind: 'text', content: inNote(line) };
  });

const hasWords = ({ content }: NoteLine): boolean => inlineToText(content).trim() !== '';

/** Without the empty lines around it. Empty when there is not a single word in it: then there is no note. */
export const writeNote = (lines: readonly NoteLine[]): string =>
  lines
    .slice(Math.max(0, lines.findIndex(hasWords)), lines.findLastIndex(hasWords) + 1)
    .map(({ kind, number = 1, content }) => {
      const line = writeNoteLine(content);
      if (kind === 'bullet') return `- ${line}`;
      if (kind === 'number') return `${number}. ${line}`;
      return line.replace(/^-(?= )/, '\\-').replace(/^(\d{1,9})\.(?= )/, '$1\\.');
    })
    .join('\n');

/** The words of a note without any signs, for the search and wherever there is no room for more. */
export const noteWords = (note: string): string =>
  readNote(note)
    .map(({ content }) => inlineToText(content))
    .join('\n')
    .trim();

/** A note as the beginning of a page, for “Make it a concept”. */
export const noteToBlocks = (note: string): DocBlock[] =>
  readNote(note).map(({ kind, number, content }, index, lines): DocBlock => {
    const isFirst = kind === 'number' && lines[index - 1]?.kind !== 'number';
    return {
      id: createId('blk'),
      type: { text: 'paragraph', bullet: 'bulletListItem', number: 'numberedListItem' }[kind],
      props: isFirst && number !== 1 ? { start: number } : {},
      content: [...content],
      children: [],
    };
  });
