import type { DocBlock } from '../entities/document';
import { cellContent, inlineToText, isTable, linesOf } from '../document/plain-text';

const HAS_LETTER = /[\p{L}\p{N}\p{Extended_Pictographic}]/u;
/** Whoever makes two sentences of one also changes a comma, and the size of a letter. "C++" and "C#" are not "C". */
const AROUND_WORDS = /^[.,;:!?…"'“”‘’()[\]]+|[.,;:!?…"'“”‘’()[\]]+$/g;
const AFTER_SENTENCE = /(?<=[.!?…]["'”’)\]]*\s|\n)/;

/** The sentences and lines of a text. Together they are the text. */
function sentencesIn(text: string): string[] {
  const sentences: string[] = [];
  for (const part of text.split(AFTER_SENTENCE)) {
    // A bracket on a line of its own belongs to the code above it.
    if (sentences.length > 0 && !HAS_LETTER.test(part)) sentences.push(sentences.pop()! + part);
    else sentences.push(part);
  }
  return sentences;
}

/** The sentences of a block without those of the blocks inside of it. A file or drawing that it shows counts as one. */
export function sentencesOf({ content, props, ...block }: DocBlock): string[] {
  const texts = isTable(content)
    ? content.rows.flatMap(({ cells }) => cells.map((cell) => inlineToText(cellContent(cell))))
    : linesOf({ content, props, ...block });
  const shown = ['url', 'drawingId'].filter((name) => props[name]);
  return [...texts.flatMap(sentencesIn), ...shown.map((name) => `${name} ${props[name]}`)];
}

/** Words that follow each other. A break is where a mark, a line or a sentence is between them, or nothing. */
export interface Row {
  words: string[];
  breaks: Set<number>;
}

export function rowOf(sentences: readonly string[]): Row {
  const words: string[] = [];
  const breaks = new Set([0]);
  for (const sentence of sentences) {
    for (const part of sentence.normalize('NFC').toLowerCase().split(/\s+/)) {
      const word = part.replace(AROUND_WORDS, '');
      const isWord = HAS_LETTER.test(word);
      if (part && (!isWord || !part.startsWith(word))) breaks.add(words.length);
      if (!isWord) continue;
      words.push(word);
      if (!part.endsWith(word)) breaks.add(words.length);
    }
    breaks.add(words.length);
  }
  return { words, breaks };
}

const rows = new WeakMap<DocBlock, Row>();

/** The words of a block. Finding them takes the longest, and each version of a text is searched several times. */
export function rowOfBlock(block: DocBlock): Row {
  const row = rows.get(block) ?? rowOf(sentencesOf(block));
  rows.set(block, row);
  return row;
}

export const wordsOf = (block: DocBlock | undefined): string[] =>
  block ? rowOfBlock(block).words : [];

/** The words of `had` that are not in `has`, or not as often. */
export function takenFrom(had: readonly string[], has: readonly string[]): string[] {
  const left = new Map<string, number>();
  for (const word of has) left.set(word, (left.get(word) ?? 0) + 1);
  return had.filter((word) => {
    const times = left.get(word) ?? 0;
    left.set(word, times - 1);
    return times <= 0;
  });
}
