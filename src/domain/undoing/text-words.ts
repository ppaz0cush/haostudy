import type { DocBlock } from '../entities/document';
import { inlineToText } from '../document/inline-text';
import { cellContent, isTable, linesOf, noteLinesOf } from '../document/plain-text';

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

/** Words that follow each other. A break is where a mark, a line or a sentence is between them, or nothing. */
export interface Row {
  words: readonly string[];
  breaks: ReadonlySet<number>;
}

export interface Sentence extends Row {
  text: string;
}

/** Nearly all words, and none of them needs a closer look. */
const IS_PLAIN = /^[\p{L}\p{N}]+$/u;

function toSentence(text: string): Sentence {
  const words: string[] = [];
  const breaks = new Set([0]);
  for (const part of text.normalize('NFC').toLowerCase().split(/\s+/)) {
    if (IS_PLAIN.test(part)) {
      words.push(part);
      continue;
    }
    const word = part.replace(AROUND_WORDS, '');
    const isWord = HAS_LETTER.test(word);
    if (part && (!isWord || !part.startsWith(word))) breaks.add(words.length);
    if (!isWord) continue;
    words.push(word);
    if (!part.endsWith(word)) breaks.add(words.length);
  }
  breaks.add(words.length);
  return { text, words, breaks };
}

/** Finding them takes the longest, and each version of a text is searched several times. */
const sentences = new WeakMap<DocBlock, readonly Sentence[]>();
const rows = new WeakMap<DocBlock, Row>();

/** The sentences of a block without those of the blocks inside of it. A file or drawing that it shows counts as one. */
export function sentencesOf(block: DocBlock): readonly Sentence[] {
  const known = sentences.get(block);
  if (known) return known;
  const { content, props } = block;
  const texts = isTable(content)
    ? [
        ...content.rows.flatMap(({ cells }) =>
          cells.map((cell) => inlineToText(cellContent(cell))),
        ),
        ...noteLinesOf(block),
      ]
    : linesOf(block);
  const shown = ['url', 'drawingId'].filter((name) => props[name]);
  const found = [
    ...texts.flatMap(sentencesIn),
    ...shown.map((name) => `${name} ${props[name]}`),
  ].map(toSentence);
  sentences.set(block, found);
  return found;
}

export function rowOf(block: DocBlock): Row {
  const known = rows.get(block);
  if (known) return known;
  const words: string[] = [];
  const breaks = new Set([0]);
  for (const sentence of sentencesOf(block)) {
    for (const at of sentence.breaks) breaks.add(words.length + at);
    for (const word of sentence.words) words.push(word);
  }
  const row = { words, breaks };
  rows.set(block, row);
  return row;
}

export const wordsOf = (block: DocBlock | undefined): readonly string[] =>
  block ? rowOf(block).words : [];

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
