import type { Id } from '../entities';
import type { DocBlock } from '../entities/document';
import { isEmptyDocument } from '../document/plain-text';
import { allOf, byId, isSameAlone, type TextVersions } from './text-blocks';
import { countRuns, PASSAGE, passagesOf, passagesOfSentence } from './text-passages';
import { sentencesOf, takenFrom, wordsOf } from './text-words';

/** Tells of a block whether the change has written it, and it is not again as it was before. */
export function writtenBetween({ had, left }: TextVersions) {
  const written = new Set<Id>();
  for (const [id, block] of left) {
    const original = had.get(id);
    const isBlank = !original && isEmptyDocument([{ ...block, children: [] }]);
    if (!isBlank && !isSameAlone(original, block)) written.add(id);
  }
  return (block: DocBlock): boolean =>
    written.has(block.id) && !isSameAlone(block, had.get(block.id));
}

/** The outermost of these blocks for which this is true. */
export const outermost = (
  blocks: readonly DocBlock[],
  isMeant: (block: DocBlock) => boolean,
): DocBlock[] =>
  blocks.flatMap((block) => (isMeant(block) ? [block] : outermost(block.children, isMeant)));

const inOneLine = (words: readonly string[]) => ` ${words.join(' ')} `;

/**
 * Those of the blocks into which somebody has put what the change has written somewhere else: a passage, or a whole block. In
 * those that are not open any more only five words in a row count, because anybody can write a few words again.
 */
export function withWordsOfOthers(
  versions: TextVersions,
  result: readonly DocBlock[],
  isOpen: (block: DocBlock) => boolean,
): Id[] {
  const { had, left } = versions;
  const open = new Set(allOf(result.filter(isOpen)));
  const own = allOf(result).filter(
    (block) =>
      !isSameAlone(block, had.get(block.id)) &&
      (open.has(block)
        ? !isSameAlone(block, left.get(block.id))
        : wordsOf(block).length >= PASSAGE),
  );
  if (own.length === 0) return [];
  const now = byId(allOf(versions.current));
  const sources = [...left.values()].filter(writtenBetween(versions));
  const passages = new Set(sources.flatMap((block) => passagesOf(wordsOf(block))));
  const taken = own.map((block) => passagesOf(wordsOf(block)).filter((run) => passages.has(run)));
  const known = countRuns(had.values(), taken.flat(), true);
  const joined = sources.filter(({ id }) => !now.has(id)).map((block) => inOneLine(wordsOf(block)));
  let lines: string[] | undefined;
  const isNew = (part: string) => {
    lines ??= [...had.values()].map((block) => inOneLine(wordsOf(block)));
    return !lines.some((line) => line.includes(part));
  };
  return own.flatMap((block, index) => {
    const line = inOneLine(wordsOf(block));
    const was = left.has(block.id) ? inOneLine(wordsOf(left.get(block.id))) : line;
    const hasPassage = taken[index]!.some((run) => known.get(run) === 0);
    const hasBlock = joined.some(
      (it) => it.trim() && line.includes(it) && !was.includes(it) && isNew(it),
    );
    return hasPassage || (hasBlock && open.has(block)) ? block.id : [];
  });
}

/**
 * Blocks as they were before, when a sentence of them is nowhere now: the change has written it anew and somebody has
 * deleted it since, or it has deleted the block and somebody has brought it back with less in it.
 */
export function withMissingWords(
  { had, left }: TextVersions,
  result: readonly DocBlock[],
): DocBlock[] {
  const got = byId(allOf(result));
  /** Of each sentence that the change has removed: all of it, or those of its words that are not in the block. */
  const removed = [...had.values()].flatMap((block) => {
    const { id } = block;
    if (got.has(id) === left.has(id) || isSameAlone(block, got.get(id))) return [];
    const [written, version = got.get(id)!] = [left.get(id), left.get(id)];
    const own = new Set(sentencesOf(version).map(({ words }) => words.join(' ')));
    const isIn = (words: readonly string[]) =>
      written
        ? own.has(words.join(' '))
        : [...countRuns([version], passagesOf(words)).values()].every(Boolean);
    return sentencesOf(block).flatMap(({ words }) => {
      if (isIn(words)) return [];
      const rest = takenFrom(words, wordsOf(version));
      return { block, whole: passagesOfSentence(words), rest: passagesOfSentence(rest) };
    });
  });
  if (removed.length === 0) return [];
  const has = countRuns(
    got.values(),
    removed.flatMap(({ whole, rest }) => [...whole, ...rest]),
    true,
  );
  const isThere = (runs: readonly string[]) => runs.length > 0 && runs.every((run) => has.get(run));
  return [
    ...new Set(
      removed.flatMap(({ block, whole, rest }) => (isThere(whole) || isThere(rest) ? [] : block)),
    ),
  ];
}
