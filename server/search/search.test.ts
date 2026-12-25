import { env } from 'cloudflare:workers';
import { beforeAll, describe, expect, it } from 'vitest';
import { normalizeText } from '@/domain';
import { startProgram, type Program } from '../testing/program';
import { foldText } from './folding';
import type { SearchResult } from './schema';

describe('letters that count as the same', () => {
  it.each([
    ['Vietnamese', 'Đồng bộ hoá dữ liệu: ẤẦẨẪẬ ắằẳẵặ ƠỚỜỞỠỢ ứừửữự Ỵỷ đĐ'],
    ['Vietnamese in single marks', 'Đồng bộ hoá dữ liệu, Tiếng Việt'.normalize('NFD')],
    ['French and German', 'Çà et là, œuvre, Œ, ÿ, Größe ÄÖÜ ß, naïve'],
    ['Polish, Czech and Turkish', 'Zażółć gęślą jaźń, Příliš žluťoučký kůň, İstanbul ığş'],
    ['Greek', 'Ελληνικά Άλφα ὕδωρ ᾳ'],
    ['Cyrillic', 'Ёлка Йод Привет їжак'],
    ['code', 'a^b `GET` ~x <T> 100% _id "x" \'y\''],
    ['others', '缓存 キャッシュ 🚀 cache'],
  ])('%s', async (_, text) => {
    const words = [normalizeText(text).replace(/\s+/g, '')];
    const { parts, result } = foldText('source', ['id'], words);
    const row = await env.DB.prepare(
      `WITH source AS MATERIALIZED (SELECT 1 AS id, ? AS text), ${parts.join(', ')}
       SELECT text FROM ${result}`,
    )
      .bind(text)
      .first<{ text: string }>();
    expect(row!.text).toBe(normalizeText(text));
  });
});

describe('a search', () => {
  let program: Program;
  beforeAll(async () => {
    program = await startProgram();
    const add = (title: string, more: object = {}) =>
      program.create('/concepts', { title, ...more });
    await add('Event sourcing');
    await add('Kafka event log');
    await add('Event');
    await add('Log of an event', { description: 'Uses `append` only' });
    await add('Redis', {
      description: 'With `code` and ^ marks',
      document: { markdown: `${'word '.repeat(100)}then the event happens ${'more '.repeat(100)}` },
    });
    const old = await add('Old event');
    await program.ask('PATCH', `/concepts/${old}`, { archived: true });
    await add('Đồng bộ dữ liệu');
    await program.create('/questions', {
      title: 'What is 100% consistency?',
      answer: { markdown: 'All see the same event at once' },
    });
    await program.create('/topics', { name: 'Events' });
    await program.create('/boards', { name: 'Overview', description: 'Every event' });
  });

  const found = async (query: string) => {
    const page = await program.ask<{ items: SearchResult[]; total: number }>(
      'GET',
      `/search?${query}`,
    );
    if (page.error) throw new Error(page.error.message);
    return page.items;
  };
  const titles = async (query: string) => (await found(query)).map(({ title }) => title);

  it('works with as many words as it allows, and shows the first of them in the text', async () => {
    const words = 'one two three four five six seven eight nine ten';
    const text = `${'Something else. '.repeat(30)}And here it is: ${words}.`;
    const id = await program.create('/concepts', {
      title: 'Numbers',
      document: { markdown: text },
    });
    const search = (query: string) =>
      program.ask<{ items: SearchResult[] }>('GET', `/search?query=${encodeURIComponent(query)}`);
    const { items } = await search(words);
    expect(items).toMatchObject([{ id, excerpt: expect.stringContaining('here it is: one') }]);
    expect((await search(`${words} eleven`)).error?.message).toContain('10 words at most');
  });

  it('begins with what fits best', async () => {
    expect(await titles('query=EVENT')).toEqual([
      'Event',
      'Event sourcing',
      'Events',
      'Kafka event log',
      'Log of an event',
      'Old event',
      'Overview',
      'Redis',
      'What is 100% consistency?',
    ]);
    expect(await titles('query=event+log')).toEqual(['Kafka event log', 'Log of an event']);
  });

  it('can leave out types and what is archived', async () => {
    expect(await titles('query=event&types=topic,board')).toEqual(['Events', 'Overview']);
    expect(await titles('query=event&archived=yes')).toEqual(['Old event']);
    expect(await titles('query=old&archived=no')).toEqual([]);
  });

  it('shows the place in the text', async () => {
    const [{ excerpt }] = (await found('query=happens')) as [SearchResult];
    expect(excerpt).toMatch(/^….*word then the event happens more .*…$/);
    expect((await found('query=sourcing'))[0]!.excerpt).toBeNull();
    const [answer] = await found('query=same&types=question');
    expect(answer!.excerpt).toBe('All see the same event at once');
  });

  it('ignores accents, and takes every other sign literally', async () => {
    expect(await titles('query=dong+bo')).toEqual(['Đồng bộ dữ liệu']);
    expect(await titles(`query=${encodeURIComponent('ĐỒNG')}`)).toEqual(['Đồng bộ dữ liệu']);
    expect(await titles('query=100%25')).toEqual(['What is 100% consistency?']);
    expect(await titles('query=e%25t')).toEqual([]);
    expect(await titles(`query=${encodeURIComponent(`' OR "1`)}`)).toEqual([]);
  });

  it('has pages', async () => {
    const answer = await program.ask('GET', '/search?query=event&limit=2&offset=2');
    expect(answer).toMatchObject({
      items: [{ title: 'Events' }, { title: 'Kafka event log' }],
      total: 9,
      next: 4,
    });
  });

  it('needs words, but not too many', async () => {
    await expect(found('query=%20')).rejects.toThrow(/at least one word/);
    await expect(found(`query=${'a+'.repeat(11)}`)).rejects.toThrow(/10 words at most/);
  });
});
