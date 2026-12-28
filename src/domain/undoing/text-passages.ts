import type { DocBlock } from '../entities/document';
import { rowOf, type Row } from './text-words';

/** So many words in a row are not the same by chance. */
export const PASSAGE = 5;

/**
 * Words that follow each other: "ttl ngắn". With a full stop, "ttl ngắn.", they are all that there is between two breaks, so
 * that a short sentence is not found in a longer one.
 */
export type Run = string;

/** All that a text can have in common with another one: each part of this length, or all of it when it is shorter. */
export function passagesOf(words: readonly string[]): Run[] {
  if (words.length === 0) return [];
  if (words.length <= PASSAGE) return [words.join(' ')];
  return words.slice(PASSAGE - 1).map((_, index) => words.slice(index, index + PASSAGE).join(' '));
}

/**
 * The same for a sentence. A short one has to be a sentence or a part between two marks elsewhere as well. A long one counts
 * as a whole too: each of its parts can be in others.
 */
export function passagesOfSentence(words: readonly string[]): Run[] {
  const all = words.join(' ');
  if (words.length > PASSAGE) return [...passagesOf(words), all];
  return words.length > 0 && words.length < PASSAGE ? [`${all}.`] : passagesOf(words);
}

/** The words that a block has in common with others only by chance, and what stands alone in it, up to five words. */
export function piecesOf({ words, breaks }: Row): Run[] {
  const alone = [...breaks].flatMap((from) =>
    words
      .slice(from, from + PASSAGE)
      .flatMap((_, index) =>
        breaks.has(from + index + 1) ? words.slice(from, from + index + 1).join(' ') : [],
      ),
  );
  return [...words, ...alone];
}

const wordsIn = (run: Run): string[] => run.replace(/\.$/, '').split(' ');

/** What is looked for: single words, how long the others are, and what is longer than a passage by its first five words. */
interface Wanted {
  words: ReadonlySet<string>;
  /** By the first two words, which rule out nearly every place in a text. */
  lengths: ReadonlyMap<string, ReadonlyMap<string, ReadonlySet<number>>>;
  longer: ReadonlyMap<Run, readonly Run[]>;
}

export function lookFor(runs: Iterable<Run>): Wanted {
  const single = new Set<string>();
  const lengths = new Map<string, Map<string, Set<number>>>();
  const longer = new Map<Run, Run[]>();
  for (const run of new Set(runs)) {
    const words = wordsIn(run);
    const [first, second] = words;
    if (second === undefined) {
      single.add(first!);
      continue;
    }
    const following = lengths.get(first!) ?? new Map<string, Set<number>>();
    lengths.set(first!, following);
    const own = following.get(second) ?? new Set();
    following.set(second, own.add(Math.min(words.length, PASSAGE)));
    if (words.length <= PASSAGE) continue;
    const start = words.slice(0, PASSAGE).join(' ');
    longer.set(start, [...(longer.get(start) ?? []), run]);
  }
  return { words: single, lengths, longer };
}

/** Calls `see` for everything in a row that is looked for, and for some that is not. */
export function eachRun({ words, breaks }: Row, wanted: Wanted, see: (run: Run) => void): void {
  const seeRun = (run: Run, from: number, to: number) => {
    see(run);
    if (breaks.has(from) && breaks.has(to)) see(`${run}.`);
  };
  for (const [from, word] of words.entries()) {
    if (wanted.words.has(word)) seeRun(word, from, from + 1);
    for (const length of wanted.lengths.get(word)?.get(words[from + 1]!) ?? []) {
      if (from + length > words.length) continue;
      const run = words.slice(from, from + length).join(' ');
      seeRun(run, from, from + length);
      if (length < PASSAGE) continue;
      for (const long of wanted.longer.get(run) ?? []) {
        if (words.slice(from, from + wordsIn(long).length).join(' ') === long) see(long);
      }
    }
  }
}

/** How often each of these is in the blocks, or in as many of them as are needed to find all. */
export function countRuns(
  blocks: Iterable<DocBlock>,
  runs: Iterable<Run>,
  isOnceEnough = false,
): Map<Run, number> {
  const counts = new Map(Array.from(runs, (run) => [run, 0]));
  const wanted = lookFor(counts.keys());
  let open = counts.size;
  for (const block of blocks) {
    if (open === 0 && (isOnceEnough || counts.size === 0)) break;
    eachRun(rowOf(block), wanted, (run) => {
      const count = counts.get(run);
      if (count === undefined) return;
      if (count === 0) open -= 1;
      counts.set(run, count + 1);
    });
  }
  return counts;
}
