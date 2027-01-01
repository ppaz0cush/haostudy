import { expect, it } from 'vitest';
import type { DocBlock, DocInline } from '../entities/document';
import { COLUMN, COLUMN_LIST, withFittingColumns } from './columns';
import { mergeBlocks } from './merge-blocks';
import { withLinkAt } from './notes-in-text';

/**
 * Two computers that write on the same page without knowing of each other: words, notes on words and on blocks, links, bold words, and blocks that are added, moved, removed, and put beside each other. Everything that
 * either has written has to be there afterwards, and nothing twice that only one of them has touched.
 */

/** The same numbers in every run, so that a failure can be repeated. */
let last = 1;
const below = (limit: number): number => (last = (last * 48_271) % 2_147_483_647) % limit;
const pick = <T>(items: readonly T[]): T => items[below(items.length)]!;

const allOf = (blocks: readonly DocBlock[]): DocBlock[] =>
  blocks.flatMap((block) => [block, ...allOf(block.children)]);
/** A block, and the blocks that it is indented below. */
const placeOf = (blocks: readonly DocBlock[], id: string): string =>
  blocks
    .filter((block) => allOf([block]).some((one) => one.id === id))
    .map((block) => `${block.id}/${placeOf(block.children, id)}`)
    .join('');
const inlineOf = (block: DocBlock) => (block.content ?? []) as DocInline[];
const textOf = (item: DocInline): string =>
  item.type === 'text' ? item.text : item.content.map(textOf).join('');
const wordsOf = (block: DocBlock) =>
  inlineOf(block).map(textOf).join('').split(' ').filter(Boolean);

const paragraph = (id: string, text: string): DocBlock => ({
  id,
  type: 'paragraph',
  props: {},
  content: [{ type: 'text', text, styles: {} }],
  children: [],
});

const isPlace = ({ type }: DocBlock) => type === COLUMN || type === COLUMN_LIST;
const column = (id: string, children: DocBlock[]): DocBlock => ({
  id,
  type: COLUMN,
  props: { width: 1 },
  children,
});

/** One thing that somebody does. Only `word` is new, and nobody else writes it. */
function edit(blocks: readonly DocBlock[], word: string): readonly DocBlock[] {
  const one = pick(allOf(blocks).filter((block) => !isPlace(block)));
  const columns = allOf(blocks).filter(({ type }) => type === COLUMN);
  const change = (
    list: readonly DocBlock[],
    next: (block: DocBlock) => DocBlock[],
    changed = one,
  ): DocBlock[] =>
    list.flatMap((block) =>
      block === changed
        ? next(block)
        : [{ ...block, children: change(block.children, next, changed) }],
    );
  /** Changes one piece of text, or a word of it. */
  const inText = (next: (text: string, styles: object) => DocInline[]) => {
    const at = below(inlineOf(one).length);
    return change(blocks, (block) => [
      {
        ...block,
        content: inlineOf(block).flatMap((item, index): DocInline[] =>
          index === at && item.type === 'text' ? next(item.text, item.styles) : [item],
        ),
      },
    ]);
  };
  const styleWord = (style: object) =>
    inText((text, styles) => {
      const parts = text.split(/(?<= )|(?= )/);
      const at = below(parts.length);
      return parts.map((part, index) => ({
        type: 'text',
        text: part,
        styles: index === at && part !== ' ' ? { ...styles, ...style } : styles,
      }));
    });
  const write = () =>
    inText((text, styles) => {
      const starts = [...text.matchAll(/\S+/g)].map(({ index }) => index);
      const at = starts.length ? pick(starts) : 0;
      const next = starts.length ? `${text.slice(0, at)}${word} ${text.slice(at)}` : text;
      return [{ type: 'text', text: next, styles }];
    });
  const actions: (() => readonly DocBlock[])[] = [
    write,
    write,
    () => styleWord({ note: `ghi chú ${word}` }),
    () => styleWord({ bold: true }),
    () => change(blocks, (block) => [{ ...block, props: { ...block.props, note: word } }]),
    () => {
      const words = [...inlineOf(one).map(textOf).join('').matchAll(/\S+/g)];
      if (!words.length) return blocks;
      const { index: from, 0: text } = pick(words);
      return withLinkAt(blocks, { blockId: one.id, words: { from, text } }, `/to/${word}`);
    },
    () => change(blocks, (block) => [block, paragraph(`new-${word}`, word)]),
    () => (blocks.length > 2 ? change(blocks, () => []) : blocks),
    () => {
      const [first, ...rest] = blocks;
      return [...rest, first!];
    },
    () => {
      const [first, second, ...rest] = blocks;
      if (!second) return blocks;
      if (isPlace(first!)) return blocks;
      return [{ ...first!, children: [...first!.children, second] }, ...rest];
    },
    () => {
      const [first, second, ...rest] = blocks;
      if (!second) return blocks;
      const sides = [column(`left-${word}`, [first!]), column(`right-${word}`, [second])];
      return [{ id: `list-${word}`, type: COLUMN_LIST, props: {}, children: sides }, ...rest];
    },
    ...(columns.length > 0 ? [inColumn, inColumn] : []),
  ];
  return withFittingColumns(pick(actions)());

  function inColumn(): readonly DocBlock[] {
    const given = pick(columns);
    const [first, ...others] = given.children;
    return pick<() => readonly DocBlock[]>([
      () => change(blocks, (block) => [{ ...block, props: { width: 1 + below(9) / 10 } }], given),
      // Out of it, or the last one of it away.
      () => [...change(blocks, (block) => [{ ...block, children: others }], given), first!],
      () => [...change(blocks, () => [], given), ...given.children],
      () =>
        change(
          blocks,
          (block) => [block, column(`next-${word}`, [paragraph(`in-${word}`, word)])],
          given,
        ),
    ])();
  }
}

/** Every word, and every note and link with the words that it is on. */
const everythingIn = (blocks: readonly DocBlock[]): string[] =>
  allOf(blocks).flatMap((block) => [
    ...wordsOf(block),
    ...String(block.props.note ?? '').split('\n'),
    ...inlineOf(block).flatMap((item) => [
      ...(item.type === 'link' ? [`${textOf(item)} → ${item.href}`] : []),
      ...(item.type === 'link' ? item.content : [item]).flatMap(
        ({ text, styles }) =>
          styles.note
            ?.split('\n')
            .flatMap((note) => [...text.matchAll(/\S+/g)].map(([word]) => `${word}: ${note}`)) ??
          [],
      ),
    ]),
  ]);

/** What `who` has written and still has. */
const writtenBy = (who: string, blocks: readonly DocBlock[]): string[] =>
  everythingIn(blocks).filter((text) => new RegExp(`\\b${who}\\d+$`).test(text));

const countOf = (blocks: readonly DocBlock[], word: string) =>
  allOf(blocks)
    .flatMap(wordsOf)
    .filter((one) => one === word).length;

it('keeps every word, note and link of both, and repeats nothing that only one has touched', () => {
  const rounds = Number(process.env.ROUNDS ?? 5000);
  for (let seed = 1; seed <= rounds; seed++) {
    last = seed * 7919 + 1;
    const go = (from: readonly DocBlock[], who: string, steps: number) => {
      let blocks = from;
      for (let step = 0; step < steps; step++) blocks = edit(blocks, `${who}${step}`);
      return blocks;
    };
    const start = ['Bộ nhớ đệm giữ bản sao', 'TTL bốn năm sáu', 'một hai ba'].map((text, index) =>
      paragraph(`p${index}`, text),
    );
    const base = go(start, 'base', 4);
    const [a, b] = [go(base, 'a', 1 + below(3)), go(base, 'b', 1 + below(3))];
    const merged = mergeBlocks(base, a, b);
    const where = `\n${JSON.stringify({ seed, base, a, b, merged }, null, 1)}`;

    const found = new Set(everythingIn(merged));
    for (const written of [...writtenBy('a', a), ...writtenBy('b', b)]) {
      expect(found.has(written), written + where).toBe(true);
    }
    const ids = allOf(merged).map(({ id }) => id);
    expect(new Set(ids).size, where).toBe(ids.length);
    expect(withFittingColumns(merged), where).toBe(merged);

    // A word of a block that only one of them has changed is there as often as he has it. A block that one has indented while the other one has changed it is there twice.
    const before = new Map(allOf(base).map((block) => [block.id, JSON.stringify(block.content)]));
    for (const { id, content } of allOf(base)) {
      const versions = [a, b].map((blocks) => allOf(blocks).find((block) => block.id === id));
      const isMoved = new Set([base, a, b].map((blocks) => placeOf(blocks, id))).size > 1;
      if (isMoved || versions.every((one) => JSON.stringify(one?.content) !== before.get(id))) {
        continue;
      }
      for (const word of wordsOf({ content } as DocBlock)) {
        const most = Math.max(countOf(a, word), countOf(b, word));
        expect(countOf(merged, word), word + where).toBeLessThanOrEqual(most);
      }
    }
    // Each of them gets the result of the other one, and has nothing to add.
    expect(mergeBlocks(a, merged, a), where).toEqual(merged);
  }
});
