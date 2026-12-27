import type { Id } from '../entities';
import type { DocBlock } from '../entities/document';
import { isEmptyDocument } from '../document/plain-text';
import { allOf, byId, isSameAlone, type TextVersions } from './text-blocks';
import { findWords, passagesOf, takenFrom, wordsOf } from './text-words';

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

/** Those of the blocks into which somebody has put what the change has written somewhere else: a passage, or a whole block. */
export function withWordsOfOthers(versions: TextVersions, result: readonly DocBlock[]): Id[] {
  const { had, left } = versions;
  const own = allOf(result).filter(
    (block) => !isSameAlone(block, left.get(block.id)) && !isSameAlone(block, had.get(block.id)),
  );
  if (own.length === 0) return [];
  const now = byId(allOf(versions.current));
  const sources = [...left.values()].filter(writtenBetween(versions));
  const passages = new Set(sources.flatMap((block) => passagesOf(wordsOf(block)).map(inOneLine)));
  const joined = sources.filter(({ id }) => !now.has(id)).map((block) => inOneLine(wordsOf(block)));
  let old: string[] | undefined;
  const isNew = (part: string) => {
    old ??= [...had.values()].map((block) => inOneLine(wordsOf(block)));
    return !old.some((it) => it.includes(part));
  };
  return own.flatMap((block) => {
    const words = wordsOf(block);
    const hasPassage = passagesOf(words)
      .map(inOneLine)
      .some((part) => passages.has(part) && isNew(part));
    const line = inOneLine(words);
    const was = left.has(block.id) ? inOneLine(wordsOf(left.get(block.id))) : line;
    const hasBlock = joined.some(
      (it) => it.trim() && line.includes(it) && !was.includes(it) && isNew(it),
    );
    return hasPassage || hasBlock ? block.id : [];
  });
}

/**
 * Blocks as they were before, when some of their words are nowhere now: the change has written them anew and somebody has
 * deleted them since, or it has deleted them and somebody has brought them back with less in them.
 */
export function withMissingWords(
  { had, left }: TextVersions,
  result: readonly DocBlock[],
): DocBlock[] {
  const got = byId(allOf(result));
  const candidates = [...had.values()].flatMap((block) => {
    const { id } = block;
    if (got.has(id) === left.has(id)) return [];
    const words = takenFrom(wordsOf(block), wordsOf(left.get(id) ?? got.get(id)));
    return words.length > 0 ? { block, words } : [];
  });
  if (candidates.length === 0) return [];
  const has = findWords(new Set(candidates.flatMap(({ words }) => words)), [...got.values()]);
  return candidates.flatMap(({ block, words }) => (words.every((it) => has.has(it)) ? [] : block));
}
