import { beforeAll, describe, expect, it } from 'vitest';
import { startProgram, type Program } from '../testing/program';
import type { SearchResult } from './schema';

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

  it('says where the words are, and which block leads there', async () => {
    const markdown =
      '## Seats\n\nA hold avoids overselling.\n\n## Payment\n\nThe hold expires, so no overselling after a payment.';
    const id = await program.create('/questions', {
      title: 'Design Ticketmaster',
      note: 'Forgot the waiting room',
      answer: { markdown },
    });
    const { parts } = await program.ask<{ parts: { id: string; markdown: string }[] }>(
      'GET',
      `/documents/${id}?format=parts`,
    );
    const blockWith = (text: string) => parts.find((part) => part.markdown.includes(text))!.id;
    expect(await found('query=payment+oversell')).toMatchObject([
      { id, foundIn: 'text', blockId: blockWith('expires') },
    ]);
    // What the title says already does not have to be in the passage.
    expect(await found('query=ticketmaster+seats')).toMatchObject([
      { id, foundIn: 'text', excerpt: 'Seats', blockId: blockWith('Seats') },
    ]);
    expect(await found('query=waiting')).toMatchObject([
      { id, foundIn: 'description', excerpt: null, blockId: null },
    ]);
    expect(await found('query=design+ticketmaster')).toMatchObject([{ id, foundIn: 'title' }]);
  });

  it('puts texts that are about the words before those that only contain them', async () => {
    const add = (title: string, description: string) =>
      program.create('/concepts', { title, description });
    await add('A', 'Precaching');
    await add('B', 'One lease');
    await add('C', 'A lease ends before the next lease. What releases it?');
    await add('D', 'Releases');
    expect(await titles('query=lease')).toEqual(['C', 'B', 'D']);
    expect(await titles('query=lease+next')).toEqual(['C']);
  });

  it('can leave out what somebody finds by its title already', async () => {
    expect(await titles('query=event&titles=no')).toEqual([
      'Overview',
      'Redis',
      'What is 100% consistency?',
    ]);
    expect(await titles('query=event+redis&titles=no')).toEqual(['Redis']);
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
