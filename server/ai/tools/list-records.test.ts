import { beforeEach, describe, expect, it } from 'vitest';
import { startAi } from '../../testing/ai';
import { startProgram, type Program } from '../../testing/program';
import { LIST_KINDS } from '../lists';
import { MAX_ANSWER } from '../size';

let program: Program;
let ai: Awaited<ReturnType<typeof startAi>>;
beforeEach(async () => {
  program = await startProgram();
  ai = await startAi();
});

const list = (kind: string, filter: object = {}) => ai.ask('list_records', { kind, ...filter });
const titles = async (kind: string, filter: object = {}) =>
  (await list(kind, filter)).items.map(
    (item: { title?: string; name?: string }) => item.title ?? item.name,
  );

describe('list_records', () => {
  it('finds what fits all filters', async () => {
    const caching = await program.create('/topics', { name: 'Caching' });
    const topicIds = [caching];
    const create = (title: string, more: object = {}) =>
      program.create('/concepts', { title, priority: 'high', ...more });
    await create('Cache-aside', { topicIds });
    await create('Kafka');
    await create('TTL', { topicIds, priority: 'low' });
    await create('Design', { topicIds, type: 'template' });

    const filter = { topicIds, priority: ['high', 'medium'] };
    expect(await titles('concepts', filter)).toEqual(['Cache-aside']);
    expect(await titles('concepts', { ...filter, type: ['template'] })).toEqual(['Design']);
    // Some AIs send every input that there is.
    const empty = { text: '', conceptIds: [], due: false, folderId: '' };
    expect(await titles('concepts', { ...filter, ...empty })).toEqual(['Cache-aside']);
    expect(await titles('topics')).toEqual(['Caching']);
  });

  it('knows what to practice', async () => {
    const [weak, good, fresh] = await Promise.all(
      ['weak', 'good', 'fresh'].map((title) => program.create('/concepts', { title })),
    );
    await program.create(`/concepts/${weak}/results`, { rating: 'no' });
    await program.create(`/concepts/${good}/results`, { rating: 'good' });
    const { items } = await list('concepts', { due: true, sort: 'practice' });
    // What he did not know comes again tomorrow.
    expect(items.map(({ id }: { id: string }) => id)).toEqual([fresh]);
    expect(items[0].url).toMatch(/^http:\/\/localhost\/tech\/concepts\/cpt_/);
    expect(await list('results', { conceptId: weak })).toMatchObject({
      items: [{ rating: 'no' }],
      total: 1,
    });
  });

  it('has every kind, and says which filters it has when one is wrong', async () => {
    const id = await program.create('/concepts', { title: 'Concept' });
    const needed: Record<string, object> = { results: { conceptId: id }, mentions: { of: id } };
    for (const kind of LIST_KINDS) {
      expect(await list(kind, needed[kind])).toMatchObject({ total: expect.any(Number) });
    }
    await expect(list('results')).rejects.toThrow('conceptId: is needed for this `kind`');
    await expect(list('topics', { status: ['new'] })).rejects.toThrow(
      'status: not for this `kind`. It has these filters: limit, offset',
    );
    await expect(list('concepts', { status: ['done'] })).rejects.toThrow(/^status/);
  });

  it('gives as many as there is room for, and goes on where it has stopped', async () => {
    const words = ' "dài" 🧠'.repeat(50);
    for (let index = 0; index < 60; index += 1) {
      await program.create('/concepts', {
        title: `C ${String(index).padStart(2, '0')}${words}`,
      });
    }
    const found: string[] = [];
    let offset = 0;
    for (let count = 0; count < 20; count += 1) {
      const input = { kind: 'concepts', sort: 'title', limit: 50, offset };
      const [sent] = (await ai.call('list_records', input)) as { text: string }[];
      expect(sent!.text.length).toBeLessThanOrEqual(MAX_ANSWER);
      const { items, next, total } = JSON.parse(sent!.text);
      expect(total).toBe(60);
      found.push(...items.map(({ title }: { title: string }) => title));
      if (next === null) break;
      offset = next;
    }
    expect(found).toEqual(found.toSorted());
    expect(new Set(found).size).toBe(60);
    const short = await list('concepts', { onlyTitles: true, limit: 100 });
    expect(short.items).toHaveLength(60);
    expect(short.items[0]).toEqual({
      id: expect.any(String),
      title: expect.any(String),
      type: 'idea',
    });
  });

  it('shows what a table view shows', async () => {
    const topicIds = [await program.create('/topics', { name: 'Caching' })];
    await program.create('/concepts', { title: 'In', topicIds });
    await program.create('/concepts', { title: 'Out' });
    const folderId = await program.create('/folders', { name: 'Để ôn' });
    const view = { name: 'Caching', folderId, topicIds };
    const tableViewId = await program.create('/table-views', view);
    expect(await titles('concepts', { tableViewId })).toEqual(['In']);
    expect(await ai.ask('fetch', { id: tableViewId })).toMatchObject({
      title: 'Caching',
      url: `http://localhost/tech/folders/${folderId}?view=${tableViewId}`,
      metadata: { type: 'table view', concepts: [{ title: 'In' }] },
    });
  });
});
