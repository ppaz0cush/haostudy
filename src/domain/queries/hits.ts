import { foldLetters, normalizeText } from './text';

/** Where one of the words is in a text, as positions in the text as it was written. */
interface Hit {
  word: string;
  start: number;
  end: number;
}

const isLetter = (letter: string | undefined): boolean =>
  letter !== undefined && /[\p{L}\p{N}]/u.test(letter);

/**
 * Words are found where a word begins, as people type them. Only one that nowhere begins a word is also found inside of
 * others, so that "an" does not light up half of a Vietnamese sentence. `words` come from `queryWords`.
 */
function findHits(text: string, words: readonly string[]): Hit[] {
  const { folded, positions } = foldLetters(text);
  return words
    .flatMap((word) => {
      const hits: (Hit & { isBeginning: boolean })[] = [];
      for (let at = folded.indexOf(word); at >= 0; at = folded.indexOf(word, at + word.length)) {
        hits.push({
          word,
          start: positions[at]!,
          end: positions[at + word.length]!,
          isBeginning: !isLetter(folded[at - 1]),
        });
      }
      const beginnings = hits.filter(({ isBeginning }) => isBeginning);
      return beginnings.length > 0 ? beginnings : hits;
    })
    .toSorted((a, b) => a.start - b.start || b.end - a.end);
}

/** How well a line fits to words that somebody searches for. 0 means that it has none of them. */
export function rateLine(line: string, words: readonly string[]): number {
  // Not letter by letter: a search rates every line of the texts that it found, and Cloudflare allows it 10 ms.
  const folded = normalizeText(line);
  const found = words.filter((word) => folded.includes(word));
  if (found.length === 0) return 0;
  const beginnings = found.filter((word) => beginsWord(folded, word)).length;
  // More words always count more than better ones, and those more than words that stand together.
  const quality = (found.length * (words.length + 1) + beginnings) * 2;
  return quality + Number(folded.includes(words.join(' ')));
}

function beginsWord(folded: string, word: string): boolean {
  for (let at = folded.indexOf(word); at >= 0; at = folded.indexOf(word, at + 1)) {
    if (!isLetter(folded[at - 1])) return true;
  }
  return false;
}

export interface TextPart {
  text: string;
  isHit: boolean;
}

/** Takes a text apart, so that the words that somebody searched for can be emphasized. */
export function markHits(text: string, words: readonly string[]): TextPart[] {
  const parts: TextPart[] = [];
  let done = 0;
  for (const { start, end } of findHits(text, words)) {
    if (end <= done) continue;
    const from = Math.max(start, done);
    if (from > done) parts.push({ text: text.slice(done, from), isHit: false });
    parts.push({ text: text.slice(from, end), isHit: true });
    done = end;
  }
  if (done < text.length) parts.push({ text: text.slice(done), isHit: false });
  return parts;
}

/**
 * The part of a long text that has the most of the words. `before` is how much of it to show in front of the first
 * one, and `length` how much altogether.
 */
export function excerptOf(
  text: string,
  words: readonly string[],
  { before, length }: { before: number; length: number },
): string {
  if (text.length <= length) return text;
  const hits = findHits(text, words);
  const wordsAfter = (start: number) =>
    new Set(
      hits
        .filter((hit) => hit.start >= start && hit.end <= start + length - before)
        .map(({ word }) => word),
    ).size;
  const first = hits.reduce<Hit | undefined>(
    (best, hit) => (best && wordsAfter(hit.start) <= wordsAfter(best.start) ? best : hit),
    undefined,
  ) ?? { start: 0, end: 0 };
  let start = Math.max(0, Math.min(first.start - before, text.length - length));
  let end = Math.min(text.length, start + length);
  // Whole words look better. Not every language has spaces.
  if (start > 0) {
    const nextWord = text.indexOf(' ', start - 1) + 1;
    if (nextWord > 0 && nextWord <= first.start) start = nextWord;
  }
  if (end < text.length) {
    const lastWord = text.lastIndexOf(' ', end);
    if (lastWord >= first.end) end = lastWord;
  }
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`;
}
