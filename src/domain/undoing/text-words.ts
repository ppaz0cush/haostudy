import type { Id } from '../entities';
import type { DocBlock } from '../entities/document';
import { withUniqueIds } from '../document/merge-blocks';
import { linesOf } from '../document/plain-text';
import { allOf, byId, isSameAlone, type TextVersions } from './text-blocks';

const HAS_LETTER = /[\p{L}\p{N}\p{Extended_Pictographic}]/u;
/** Whoever makes two sentences of one also changes a comma, and the size of a letter. "C++" and "C#" are not "C". */
const BETWEEN = /[.,;:!?…"'“”‘’()[\]]*(?:\s+|^|$)[.,;:!?…"'“”‘’()[\]]*/u;

/** The words of a block without those of the blocks inside of it. A file or drawing that it shows counts as one. */
export const wordsOf = (block: DocBlock | undefined): string[] =>
  block
    ? [...linesOf(block), block.props.url, block.props.drawingId]
        .flatMap((part) =>
          typeof part === 'string' ? part.normalize('NFC').toLowerCase().split(BETWEEN) : [],
        )
        .filter((word) => HAS_LETTER.test(word))
    : [];

/** Those of the words that are somewhere in the text. */
export function findWords(wanted: ReadonlySet<string>, blocks: readonly DocBlock[]): Set<string> {
  const found = new Set<string>();
  for (const block of blocks) {
    if (found.size === wanted.size) break;
    for (const word of wordsOf(block)) if (wanted.has(word)) found.add(word);
  }
  return found;
}

/** So many words in a row are not the same by chance. */
const PASSAGE = 5;

/** All that a text can have in common with another one: each part of this length, or all of it when it is shorter. */
export function passagesOf(words: readonly string[]): string[][] {
  if (words.length === 0) return [];
  if (words.length <= PASSAGE) return [[...words]];
  return words.slice(PASSAGE - 1).map((_, index) => words.slice(index, index + PASSAGE));
}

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

/** The words that are in the second version of a block, "<id>-2", when both versions were kept (`mergeBlocks`). */
function wordsOfCopies(blocks: readonly DocBlock[]): Map<Id, Set<string>> {
  const copies = new Map<Id, Set<string>>();
  for (const block of blocks) {
    const id = block.id.replace(/-\d+$/, '');
    if (id !== block.id) copies.set(id, new Set([...(copies.get(id) ?? []), ...wordsOf(block)]));
  }
  return copies;
}

/**
 * The words that `result` lacks although it must not: what somebody else has written since, and what was there before and is
 * still there now, wherever the change has put it. A word that the change has only used somewhere else as well does not
 * count, because then nobody could delete a sentence of his own. That is different when it has copied a whole passage.
 */
function findLost(
  { current, had, left }: TextVersions,
  pressed: readonly DocBlock[],
  result: readonly DocBlock[],
): Set<string> {
  const lost = new Set<string>();
  const there = allOf(result);
  const got = byId(there);
  // The words of all others are there.
  const isGone = (block: DocBlock) => !isSameAlone(block, got.get(block.id));
  const gone = [...had.values()].filter(isGone);
  const now = allOf(current).filter(isGone);
  const written = now.filter((block) => !isSameAlone(block, left.get(block.id)));
  const wanted = new Set([...gone, ...written].flatMap(wordsOf));
  const found = findWords(wanted, there);
  const missing = new Set([...wanted].filter((word) => !found.has(word)));
  if (missing.size === 0) return lost;

  const atFirst = pressed === current ? now : allOf(pressed).filter(isGone);
  const stillThere = findWords(missing, atFirst);
  const copies = wordsOfCopies(atFirst === now ? now : [...atFirst, ...now]);
  const passages = new Set(
    atFirst.flatMap((block) => {
      const words = wordsOf(block);
      return words.some((word) => missing.has(word))
        ? passagesOf(words).map((passage) => passage.join(' '))
        : [];
    }),
  );
  for (const block of gone) {
    const words = wordsOf(block);
    const copy = copies.get(block.id);
    for (const word of [
      ...takenFrom(words, wordsOf(left.get(block.id))),
      ...words.filter((it) => copy?.has(it)),
      ...passagesOf(words)
        .filter((passage) => passages.has(passage.join(' ')))
        .flat(),
    ]) {
      if (stillThere.has(word)) lost.add(word);
    }
  }
  const since = new Set(written.flatMap(wordsOf).filter((word) => missing.has(word)));
  const known = findWords(since, [...left.values()]);
  for (const word of since) if (!known.has(word)) lost.add(word);
  return lost;
}

/**
 * The last word on taking back a text: nobody loses what he has written, in no case that nobody has thought of. Returns what
 * has to be in it as well, each after the outermost block with this id: a block that would go although all of it is
 * his, as when a paragraph was divided, or else the earlier version beside what there is now.
 */
export function rescueWords(
  versions: TextVersions,
  pressed: readonly DocBlock[],
  result: readonly DocBlock[],
): Map<Id, DocBlock[]> {
  const rescued = new Map<Id, DocBlock[]>();
  const lost = findLost(versions, pressed, result);
  if (lost.size === 0) return rescued;
  const { before, current, had, left } = versions;
  const [earlier, later] = [had, left].map((all) => new Set([...all.values()].flatMap(wordsOf)));

  const pick = (blocks: readonly DocBlock[], isMeant: (words: string[]) => boolean): DocBlock[] =>
    blocks.flatMap((block) => {
      const words = wordsOf(block);
      const isPicked = words.some((word) => lost.has(word)) && isMeant(words);
      if (isPicked) for (const word of words) lost.delete(word);
      const children = pick(block.children, isMeant);
      return isPicked ? [{ ...block, children }] : children;
    });
  const isHis = (words: string[]) =>
    words.every((word) => earlier!.has(word) || !later!.has(word)) ||
    words.some((word) => lost.has(word) && !later!.has(word));
  const found = [
    ...current.map((block) => [block.id, pick([block], isHis)] as const),
    ...before.map((block) => [block.id, pick([block], () => true)] as const),
  ];
  // What is there keeps its ids.
  const blocks = withUniqueIds(
    [...result, ...found.flatMap(([, some]) => some)],
    [...had.keys(), ...left.keys(), ...allOf(current).map(({ id }) => id)],
  ).slice(result.length);
  for (const [place, some] of found) {
    if (some.length === 0) continue;
    rescued.set(place, [...(rescued.get(place) ?? []), ...blocks.splice(0, some.length)]);
  }
  return rescued;
}
