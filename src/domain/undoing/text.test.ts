import { describe, expect, it } from 'vitest';
import { markdownToBlocks } from '../document/markdown-parser';
import { blocksToMarkdown } from '../document/markdown-writer';
import type { DocBlock } from '../entities/document';
import { takeBackText } from './text';

/** "a:some_text" is a paragraph with the id "a"; "a[b c]" has two others inside of it. */
const text = (source: string): DocBlock[] => {
  const items = source.match(/[^\s[\]]+(?:\[[^[\]]*(?:\[[^[\]]*\][^[\]]*)*\])?/g) ?? [];
  return items.map((item) => {
    const [, own = '', inside = ''] = /^([^[]+)(?:\[(.*)\])?$/.exec(item)!;
    const [id = '', words = id] = own.split(':');
    return {
      id,
      type: 'paragraph',
      props: {},
      content: words ? [{ type: 'text', text: words.replaceAll('_', ' '), styles: {} }] : [],
      children: text(inside),
    };
  });
};
const show = (blocks: readonly DocBlock[]): string =>
  blocks
    .map(({ id, content, children }) => {
      const [first] = content as { text: string }[];
      const own = first?.text === id ? id : `${id}:${first?.text.replaceAll(' ', '_') ?? ''}`;
      return children.length > 0 ? `${own}[${show(children)}]` : own;
    })
    .join(' ');

/** What the text looks like afterwards, which blocks stay as they are, and which were deleted since. */
function takeBack(
  before: string,
  after: string,
  current: string,
  options?: Parameters<typeof takeBackText>[3],
): string {
  const { blocks, stayed, deleted } = takeBackText(
    text(before),
    text(after),
    text(current),
    options,
  );
  return [
    show(blocks),
    ...(stayed.length > 0 ? [`stayed: ${stayed.join(' ')}`] : []),
    ...(deleted.length > 0 ? [`deleted: ${deleted.map(({ id }) => id).join(' ')}`] : []),
  ].join(' | ');
}

describe('taking back a text', () => {
  it('gives back everything when nobody has touched it since', () => {
    for (const [before, after] of [
      ['a b c', 'a:new x c'],
      ['a b c', ''],
      ['a b c', 'c a b'],
      ['a[b c] d', 'a[c] b d'],
      ['a b', 'x[a b]'],
      ['', 'a b'],
      [':', 'a'],
      ['a b', ':'],
    ] as const) {
      expect(takeBack(before, after, after)).toBe(show(text(before)));
    }
  });

  it('keeps every word that was written since, at its place', () => {
    expect(takeBack('', 'a b', 'a b mine more')).toBe('mine more');
    expect(takeBack('a b', 'a x b', 'a x mine b end')).toBe('a mine b end');
    expect(takeBack('a b c', 'a c', 'top a mine c')).toBe('top a b mine c');
    expect(takeBack('a b c', 'x y', 'top x y end')).toBe('top a b c end');
    expect(takeBack('a b', 't[a b]', 'top t[a b] end')).toBe('top a b end');
    expect(takeBack('a b c', 'c b a', 'c mine b a')).toBe('a b c mine');
    // What was moved since stays where it is.
    expect(takeBack('a b c', 'a:new b c', 'c a:new b')).toBe('c a b');
    expect(takeBack('a b', 'a x b', 'b x a')).toBe('b a');
  });

  it('leaves blocks that both have changed as they are, and names them', () => {
    expect(takeBack('a b', 'a:new b:new', 'a:mine b:new')).toBe('a:mine b | stayed: a');
    expect(takeBack('a', 'a x', 'a x:mine')).toBe('a x:mine | stayed: x');
    // Somebody has taken it back already, or has deleted it.
    expect(takeBack('a b', 'a:new b:new', 'a b:new')).toBe('a b');
    expect(takeBack('a b', 'a:new b x', 'b')).toBe('b | deleted: a');
    // Only the one who has written since has changed this one.
    expect(takeBack('a b', 'a b:new', 'a:mine b:new')).toBe('a:mine b');
    // Nothing is left of an empty line in which somebody has written.
    expect(takeBack('a', 'a x:', 'a x:mine')).toBe('a x:mine');
  });

  it('treats a block as one piece with everything inside of it', () => {
    expect(takeBack('a', 'a t[x y]', 'a t[x mine y]')).toBe('a t[x mine y] | stayed: t');
    // Moved into something else that was written since, and out of what is taken back.
    expect(takeBack('a', 'a x', 'a mine[x]')).toBe('a mine[x] | stayed: x');
    expect(takeBack('a b', 'a:new b', 'mine[a:new] b')).toBe('mine[a:new] b | stayed: a');
    expect(takeBack('a b', 'a b x', 'mine[a b] x')).toBe('mine[a b]');
    expect(takeBack('a', 'a[x]', 'a x')).toBe('a x | stayed: x');
  });

  it('neither loses nor repeats what the change has moved into or out of other blocks', () => {
    // "b" was put into a new block, which then was changed or deleted.
    expect(takeBack('a b', 'a t[b]', 'a t[b mine]')).toBe('a t[b mine] | stayed: t');
    expect(takeBack('a b', 'a t[b]', 'a')).toBe('a');
    // "b" was taken out of "a", which was changed or deleted since.
    expect(takeBack('a[b]', 'a b', 'a:mine b')).toBe('a:mine b | stayed: a');
    expect(takeBack('a[b]', 'a b', 'b')).toBe('b');
    expect(takeBack('a[b]', 'a b', 'a b:mine')).toBe('a b:mine | stayed: b');
    expect(takeBack('a[b]', 'a t[b]', 'a:mine t[b]')).toBe('a:mine b | stayed: a');
    expect(takeBack('a[b[c]]', 'b c[x]', 'b:mine c[x]')).toBe('b:mine a c | stayed: b');
  });

  it('knows the second version that the app makes when a tab had unsaved changes', () => {
    expect(takeBack('a b', 'a:new b', 'a:mine a-2:new b')).toBe('a:mine b');
    expect(takeBack('a b', 'a:new b', 'a:new a-2:mine b')).toBe('a a-2:mine b');
    // A block with such an id that was there before is none.
    expect(takeBack('a a-2:new', 'a:new a-2:new', 'a:new a-2:new')).toBe('a a-2:new');
    // Two blocks with the same id are two blocks.
    expect(takeBack('a a:other', 'a a:other x', 'a a:other x')).toBe('a a-2:other');
  });

  it('keeps a block with a drawing that somebody else has changed', () => {
    const drawing = (id: string): DocBlock => ({
      id,
      type: 'drawing',
      props: { drawingId: `drw_${id}` },
      children: [],
    });
    const result = takeBackText(
      [],
      [drawing('one'), drawing('two')],
      [drawing('one'), drawing('two')],
      { touchedDrawings: new Set(['drw_two']) },
    );
    expect(result.blocks.map(({ id }) => id)).toEqual(['two']);
    expect(result.stayed).toEqual(['two']);
  });

  it('keeps his words when a paragraph was divided or joined, and he has changed or deleted a part', () => {
    const [before, divided] = ['p:Bộ_nhớ_đệm_🧠_nhanh', 'p:Bộ_nhớ q:đệm_🧠_nhanh'];
    expect(takeBack(before, divided, divided)).toBe(before);
    expect(takeBack(before, divided, 'p:mine q:đệm_🧠_nhanh')).toBe(
      'p:mine q:đệm_🧠_nhanh | stayed: p q',
    );
    expect(takeBack(before, divided, 'q:đệm_🧠_nhanh')).toBe('q:đệm_🧠_nhanh | stayed: q');
    // The second part also has words of the change: then the earlier version returns beside his.
    expect(takeBack(before, 'p:Bộ_nhớ q:đệm_🧠_rất_nhanh', 'p:mine q:đệm_🧠_rất_nhanh')).toBe(
      `p:mine p-2:${before.slice(2)} | stayed: p p-2`,
    );
    expect(takeBack('a:one b:two', 'a:one_two', 'a:one_two_mine')).toBe(
      'a:one_two_mine b:two | stayed: a',
    );
    // "Two" was only moved. "One" is what he has deleted.
    expect(takeBack('a:one b:two', 'a:one_two', 'mine')).toBe('mine b:two | deleted: a');
  });

  it('loses no sentence of his of which all words are also somewhere else', () => {
    const rest = ' r:TTL_dài_và_ngắn,_mà_đọc_chậm_thì_sao_🧠?';
    const undo = (before: string, after: string, current: string) =>
      takeBack(before + rest, after + rest, current + rest).replace(rest, '');
    for (const his of ['TTL_ngắn_thì_đọc_chậm_🧠.', 'TTL_ngắn.']) {
      // The change has divided a paragraph, and he has changed or deleted the first part.
      const divided = [`a:One._${his}`, `a:One. b:${his}`] as const;
      expect(undo(...divided, `a:Mine. b:${his}`)).toBe(`a:Mine. b:${his} | stayed: a b`);
      expect(undo(...divided, `b:${his}`)).toBe(`b:${his} | stayed: b`);
      // It has put it into another paragraph.
      const moved = [`a:One._${his} b:Two.`, `a:One. b:Two._${his}`] as const;
      expect(undo(...moved, `a:Mine. b:Two._${his}`)).toBe(
        `a:Mine. a-2:${his} b:Two. | stayed: a a-2`,
      );
      expect(undo(...moved, `b:Two._${his}`)).toBe(`a:${his} b:Two. | stayed: a`);
      expect(undo(`a:One. b:${his}`, `a:One._${his}`, `a:One._${his} b:Mine.`)).toBe(
        `a:One. b:Mine. b-2:${his} | stayed: b-2`,
      );
      expect(undo(`t[a:${his}]`, `t b:${his}`, `t[mine] b:${his}`)).toBe(
        `t[mine] a:${his} | stayed: t`,
      );
      // The app has kept what he has written in a tab that was behind.
      expect(undo(`a:${his}`, `a:New._${his}`, `a:Mine. a-2:New._${his}`)).toBe(
        `a:Mine. a-3:${his} | stayed: a-3`,
      );
      // He had it twice.
      expect(
        undo(`a:One._${his} b:${his}`, `a:One. c:${his} b:${his}`, `a:Mine. c:${his} b:${his}`),
      ).toBe(`a:Mine. c:${his} b:${his} | stayed: a c`);
    }
    // Each part of it is also in other sentences.
    const parts = 'x:one_two_three_four_five y:two_three_four_five_six';
    const his = 'one_two_three_four_five_six';
    expect(takeBack(`a:${his} ${parts}`, `b:${his} ${parts}`, `a:mine b:${his} ${parts}`)).toBe(
      `a:mine b:${his} ${parts} | stayed: b`,
    );
  });

  it('does not take what the change has made of a sentence for his, nor bring back what he has deleted', () => {
    const [his, made] = ['TTL_ngắn_thì_đọc_chậm.', 'TTL_ngắn_thì_viết_chậm.'];
    expect(takeBack(`a:${his} b`, `a:${made} b`, `a:${made} b mine`)).toBe(`a:${his} b mine`);
    // He has deleted it: then nobody but this list still knows how it was.
    expect(takeBack(`a:${his} b`, `a:${made} b`, 'b')).toBe('b | deleted: a');
    expect(takeBack('a:TTL_ngắn. b', 'a:TTL_ngắn_lắm. b', 'b')).toBe('b | deleted: a');
    // The change has only touched the paragraph out of which he has deleted it.
    expect(takeBack(`a:One._${his}`, `a:New._One._${his}`, 'a:New._One.')).toBe(
      'a:New._One. | stayed: a',
    );
    expect(takeBack(`a:One._${his} b`, `a:New._One._${his} b`, 'b')).toBe('b');
  });

  it('gives back a sentence as it looked, and a table, code or picture as a whole', () => {
    const block = (id: string, markdown: string) => ({ ...markdownToBlocks(markdown)[0]!, id });
    const rest = block('r', 'TTL dài và ngắn, mà đọc chậm thì sao?');
    const undo = (one: DocBlock, mine: DocBlock) => {
      const moved = block('b', 'Của AI. TTL ngắn thì đọc chậm.');
      return takeBackText([one, rest], [moved, rest], [mine, moved, rest]);
    };
    const bold = undo(
      block('a', 'Một. TTL **ngắn** thì [đọc](https://example.com) chậm. Hai.'),
      block('a', 'Của tôi.'),
    );
    expect(blocksToMarkdown(bold.blocks)).toBe(
      blocksToMarkdown([
        block('a', 'Của tôi.'),
        block('a-2', 'TTL **ngắn** thì [đọc](https://example.com) chậm.'),
        rest,
      ]),
    );
    for (const markdown of [
      '| Một | Hai |\n| --- | --- |\n| TTL ngắn thì đọc chậm. | 🧠 |',
      '```ts\nconst a = 1;\nTTL ngắn thì đọc chậm.\n```',
      '![TTL ngắn thì đọc chậm.](https://example.com/cache.png)',
    ]) {
      const [one, mine] = [block('a', markdown), block('a', 'Của tôi.')];
      const { blocks, stayed } = undo(one, mine);
      expect(blocks).toEqual([mine, { ...one, id: 'a-2' }, rest]);
      expect(stayed).toEqual(['a-2']);
    }
  });

  it('gives back the earlier version when he has decided for the one that is taken back', () => {
    expect(takeBack('p:old', 'p:old_new', 'p-2:old_new')).toBe('p:old');
    expect(takeBack('t[p:old]', 't[p:old_new]', 't-2:t[p-2:old_new]')).toBe('t[p:old]');
  });

  it('gives back what was taken out of a block that he has deleted since', () => {
    expect(takeBack('t[x:his]', 't y:his', 'y:his')).toBe('x:his');
    expect(takeBack('t[x:his]', 't y:his', 't:mine y:his')).toBe('t:mine x:his | stayed: t');
  });

  it('does not hold on to a text because of single words that everybody uses', () => {
    const his = 'a:TCP_is_reliable';
    expect(takeBack(his, `${his} x:UDP_is_fast`, 'x:UDP_is_fast')).toBe('');
    // All of it, said again.
    expect(takeBack(his, `${his} x:TCP_is_reliable`, 'x:TCP_is_reliable')).toBe(
      'x:TCP_is_reliable | stayed: x',
    );
  });

  it('names exactly what is not as it was before', () => {
    // A point that both have changed, in a list that was moved since.
    expect(takeBack('t[n:old] z', 't[n:new] z', 'z t[n:new_mine]')).toBe(
      'z t[n:new_mine] | stayed: n',
    );
    // He has put a paragraph of the change into one of his.
    expect(takeBack('a', 'a x:new', 'a:a_new')).toBe('a:a_new | stayed: a');
    // A word that is gone with the paragraph that he has deleted.
    expect(takeBack('a:one_two b', 'a:one b', 'b')).toBe('b | deleted: a');
    expect(takeBack('a:one_two b', 'a:one b', 'b', { only: new Set(['b']) })).toBe('b');
    // A paragraph that the change has deleted, and that came back with less or more in it.
    expect(takeBack('a:one_two b', 'b', 'a:one b')).toBe('a:one b | stayed: a');
    expect(takeBack('a:one b', 'b', 'a:one_mine b')).toBe('a:one_mine b');
  });

  it('looks a second time only at what has stayed', () => {
    const only = new Set(['a']);
    // "b" and "c" are done. Since then they were written again in the same way, or deleted.
    expect(takeBack('a b c', 'a:new b:new', 'a:new b:new', { only })).toBe('a b:new');
    expect(takeBack('a b', 'a:new b:new', 'a:mine b:new', { only })).toBe(
      'a:mine b:new | stayed: a',
    );
    expect(takeBack('a b', 't[a b]', 't[a b] c', { only: new Set(['t']) })).toBe('a b c');
    // He has put a sentence of the change into another paragraph since.
    const said = 'TTL_ngắn_thì_đọc_chậm.';
    expect(takeBack('a b', `a:${said} b`, `a:mine b:${said}`, { only })).toBe(
      `a:mine b:${said} | stayed: a b`,
    );
    expect(takeBack('a b', `a:new b:${said}`, `a:mine b:${said}`, { only })).toBe(
      `a:mine b:${said} | stayed: a b`,
    );
    expect(takeBack('a b', 'a:TTL_ngắn. b', 'a:mine b:TTL_ngắn.', { only })).toBe(
      'a:mine b:TTL_ngắn. | stayed: a',
    );
  });

  it('works with real texts, however long they are', () => {
    const paragraphs = Array.from({ length: 3000 }, (_, index) => `Đoạn ${index} 🧠 về bộ nhớ đệm`);
    const before = markdownToBlocks(paragraphs.join('\n\n'));
    const block = (id: string, markdown: string) => ({ ...markdownToBlocks(markdown)[0]!, id });
    const code = block('code', '```ts\nconst cache = new Map<string, "🧠">();\n```');
    const after = [code, ...before.filter((_, index) => index % 3 !== 0), ...text('x y')];
    const mine = block('mine', 'Ghi chú của tôi: *đọc lại* `Cache-Aside` 📌');
    const current = [...after.slice(0, 1000), mine, ...after.slice(1000)];
    const start = performance.now();
    const { blocks, stayed } = takeBackText(before, after, current);
    expect(performance.now() - start).toBeLessThan(200);
    expect(stayed).toEqual([]);
    expect(blocks.filter((one) => one.id !== mine.id)).toEqual(before);
    expect(blocks).toContainEqual(mine);
  });
});
