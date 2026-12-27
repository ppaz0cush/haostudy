import type { Id } from '../entities';
import type { DocBlock } from '../entities/document';
import { withUniqueIds } from '../document/merge-blocks';
import { allOf, byId, isSameAlone, type TextVersions } from './text-blocks';
import { cutOut } from './text-cut';
import {
  countRuns,
  eachRun,
  lookFor,
  passagesOf,
  passagesOfSentence,
  piecesOf,
  type Run,
} from './text-passages';
import { rowOf, rowOfBlock, sentencesOf, type Row } from './text-words';

const isWord = (run: Run): boolean => !run.includes(' ') && !run.endsWith('.');

/**
 * What some sentences have in common with a text, and whether it is a passage: a sentence, or five words of it. The rest is
 * less certain: a few words of a sentence that are a sentence there, because it was divided, and single words.
 */
function sharedBy(sentences: readonly string[], blocks: readonly DocBlock[]): Map<Run, boolean> {
  const rows = sentences.map((sentence) => rowOf([sentence]));
  const pieces = new Set(blocks.flatMap((block) => piecesOf(rowOfBlock(block))));
  const wanted = lookFor(pieces);
  const shared = new Map<Run, boolean>();
  for (const row of rows) {
    eachRun(row, wanted, (run) => {
      if (pieces.has(run)) shared.set(run, false);
    });
  }
  const passages = rows.map(({ words }) => passagesOfSentence(words));
  const found = countRuns(blocks, passages.flat(), true);
  for (const [index, { words }] of rows.entries()) {
    for (const run of passages[index]!) if (found.get(run)! > 0) shared.set(run, words.length > 1);
  }
  return shared;
}

/**
 * What `result` lacks although it must not, and how often: what was there before and is still there now, wherever the change
 * has put it. It is there as often as before, but for what somebody has deleted, and a passage at least once. A single word
 * that the change has only used somewhere else as well does not count: then nobody could delete a sentence of his own.
 */
function findMissing(
  { current, had, left }: TextVersions,
  pressed: readonly DocBlock[],
  result: readonly DocBlock[],
): Map<Run, number> {
  const missing = new Map<Run, number>();
  const [there, now] = [allOf(result), allOf(current)];
  const notIn = (blocks: readonly DocBlock[]) => {
    const others = byId(blocks);
    return (block: DocBlock) => !isSameAlone(block, others.get(block.id));
  };
  const isGone = notIn(there);
  const sentences = [...had.values()].filter(isGone).flatMap(sentencesOf);
  const going = now.filter(isGone);
  const atFirst = pressed === current ? going : [...going, ...allOf(pressed).filter(isGone)];
  if (sentences.length === 0 || atFirst.length === 0) return missing;

  // Nearly always, as much comes as goes. Then the rest of a long text need not be read.
  const shared = sharedBy(sentences, atFirst);
  const goes = countRuns(going, shared.keys());
  const comes = countRuns(there.filter(notIn(now)), shared.keys());
  const open = [...shared.keys()].filter((run) => comes.get(run)! < Math.max(1, goes.get(run)!));
  const words = countRuns(there, open.filter(isWord), true);
  const runs = open.filter((run) => !words.get(run));
  // The same goes for blocks that are the same in all versions. It only matters whether a passage is in one of them.
  const versions = [[...had.values()], [...left.values()], now, there];
  const others = versions.map(byId);
  const isSame = (block: DocBlock) =>
    others.every((version) => isSameAlone(block, version.get(block.id)));
  const same = new Set(now.filter(isSame).map(({ id }) => id));
  const [before, after, today, has] = versions.map((blocks) =>
    countRuns(
      blocks.filter(({ id }) => !same.has(id)),
      runs,
    ),
  );
  const lacks = (run: Run, isElsewhere = false): number => {
    const [was, became] = [before!.get(run)!, after!.get(run)!];
    const least = !isElsewhere && (shared.get(run) || became < was) ? 1 : 0;
    const his = Math.max(least, today!.get(run)! - Math.max(0, became - was));
    return Math.min(his, isWord(run) ? 1 : was) - has!.get(run)!;
  };
  const lacking = runs.filter((run) => lacks(run) > 0);
  const elsewhere = countRuns(
    now.filter(({ id }) => same.has(id)),
    lacking,
    true,
  );
  for (const run of lacking) {
    const count = lacks(run, elsewhere.get(run)! > 0);
    if (count > 0) missing.set(run, count);
  }
  return missing;
}

/**
 * The last word on taking back a text: nobody loses what he has written, in no case that nobody has thought of. Returns what
 * has to be in it as well, each after the outermost block with this id: a block that would go although all of it is
 * his, as when a paragraph was divided, or else the sentences as they were, beside what there is now.
 */
export function rescueWords(
  versions: TextVersions,
  pressed: readonly DocBlock[],
  result: readonly DocBlock[],
): Map<Id, DocBlock[]> {
  const rescued = new Map<Id, DocBlock[]>();
  const missing = findMissing(versions, pressed, result);
  if (missing.size === 0) return rescued;
  const { before, current, had, left } = versions;
  const wanted = lookFor(missing.keys());
  const isMissing = (row: Row): boolean => {
    let is = false;
    eachRun(row, wanted, (run) => {
      is ||= (missing.get(run) ?? 0) > 0;
    });
    return is;
  };
  const take = (row: Row): void =>
    eachRun(row, wanted, (run) => {
      const count = missing.get(run);
      if (count !== undefined) missing.set(run, count - 1);
    });
  const pick = (
    blocks: readonly DocBlock[],
    choose: (block: DocBlock) => DocBlock | null,
  ): DocBlock[] =>
    blocks.flatMap((block) => {
      const picked = choose(block);
      const children = pick(block.children, choose);
      return picked ? [{ ...picked, children }] : children;
    });

  const got = byId(allOf(result));
  const partsOf = (block: DocBlock) =>
    sentencesOf(block).flatMap((sentence) => passagesOf(rowOf([sentence]).words));
  const going = allOf(current).filter(
    (block) => !got.has(block.id) && isMissing(rowOfBlock(block)),
  );
  const own = countRuns(had.values(), going.flatMap(partsOf), true);
  const his = new Set(going.filter((block) => partsOf(block).every((run) => own.get(run)! > 0)));
  const takeBlock = (block: DocBlock): DocBlock | null => {
    const row = rowOfBlock(block);
    if (!his.has(block) || !isMissing(row)) return null;
    take(row);
    return block;
  };
  const takeSentences = (block: DocBlock): DocBlock | null => {
    if (!isMissing(rowOfBlock(block))) return null;
    return cutOut(block, (sentence) => {
      const row = rowOf([sentence]);
      const isWanted = isMissing(row);
      if (isWanted) take(row);
      return isWanted;
    });
  };
  const found = [
    ...current.map((block) => [block.id, pick([block], takeBlock)] as const),
    ...before.map((block) => [block.id, pick([block], takeSentences)] as const),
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
