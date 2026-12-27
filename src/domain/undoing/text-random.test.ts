import { expect, it } from 'vitest';
import type { DocBlock } from '../entities/document';
import { isSameContent } from '../document/same-content';
import { takeBackText } from './text';

/** Every word of these texts says who has written it. */
const paragraph = (id: string, words: string): DocBlock => ({
  id,
  type: 'paragraph',
  props: {},
  content: [{ type: 'text', text: words, styles: {} }],
  children: [],
});
const wordsOf = (block?: DocBlock) => (block?.content as { text: string }[] | undefined)?.[0]?.text;
const allOf = (blocks: readonly DocBlock[]): DocBlock[] =>
  blocks.flatMap((block) => [block, ...allOf(block.children)]);
const byId = (blocks: readonly DocBlock[]) =>
  new Map(allOf(blocks).map((block) => [block.id, block]));
const show = (blocks: readonly DocBlock[]): string =>
  blocks.map((block) => `${wordsOf(block)}[${show(block.children)}]`).join(' ');

/** The same numbers in every run, so that a failure can be repeated. */
function startChanging(seed: number) {
  let [state, count] = [seed * 7919 + 1, 0];
  const below = (limit: number) => {
    state = (state * 48271) % 2147483647;
    return state % limit;
  };
  const listsIn = (blocks: DocBlock[]): DocBlock[][] => [
    blocks,
    ...blocks.flatMap(({ children }) => listsIn(children)),
  ];
  const anyIn = (blocks: DocBlock[]) => {
    const lists = listsIn(blocks);
    return lists[below(lists.length)]!;
  };
  return {
    below,
    /** Somebody adds, deletes, rewrites and moves blocks. */
    change(blocks: DocBlock[], who: string, times: number): DocBlock[] {
      const result = structuredClone(blocks);
      for (let time = 0; time < times; time += 1) {
        const list = anyIn(result);
        const action = list.length === 0 ? 0 : below(5);
        const words = `${who} ${(count += 1)}`;
        const index = below(list.length + 1);
        if (action === 0) list.splice(index, 0, paragraph(words, words));
        else {
          const [block] = list.splice(index % list.length, 1);
          if (action === 1) continue;
          if (action === 2)
            list.splice(index, 0, { ...block!, content: paragraph('', words).content });
          else {
            const target = anyIn(result);
            target.splice(below(target.length + 1), 0, block!);
          }
        }
      }
      return result;
    },
  };
}

it('never loses, repeats or hides a word, whatever both have done', () => {
  for (let seed = 0; seed < 5000; seed += 1) {
    const { below, change } = startChanging(seed);
    const before = change([], 'old', 1 + below(8));
    const after = change(before, 'AI', 1 + below(4));
    const current = change(after, 'he', below(4));
    const { blocks, stayed } = takeBackText(before, after, current);
    const [left, has, result] = [byId(after), byId(current), byId(blocks)];
    const where = [seed, show(before), show(after), show(current), show(blocks), stayed].join('\n');

    expect(allOf(blocks).length, where).toBe(result.size);
    if (isSameContent(after, current)) expect(blocks, where).toEqual(before);
    for (const [id, block] of has) {
      const isHis = wordsOf(block) !== wordsOf(left.get(id));
      if (isHis) expect(wordsOf(result.get(id)), where).toBe(wordsOf(block));
    }
    for (const { id } of allOf(before)) if (has.has(id)) expect(result.has(id), where).toBe(true);
    for (const block of blocks) {
      const isOfAi = allOf([block]).some((one) => wordsOf(one)?.startsWith('AI'));
      if (isOfAi) expect(stayed, where).toContain(block.id);
    }
  }
});
