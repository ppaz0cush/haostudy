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
    const old = await program.create('/concepts', { title: 'Cũ', topicIds, status: 'solid' });
    await program.create('/concepts', { title: 'Cache-aside', topicIds, status: 'solid' });
    await program.create('/concepts', { title: 'Kafka', status: 'solid' });
    await program.create('/concepts', { title: 'TTL', topicIds, status: 'new' });
    await program.ask('PATCH', `/concepts/${old}`, { archived: true });

    const filter = { topicIds, status: ['solid', 'learning'] };
    expect(await titles('concepts', filter)).toEqual(['Cache-aside']);
    expect(await titles('concepts', { ...filter, archived: 'yes' })).toEqual(['Cũ']);
    // Some AIs send every input that there is.
    const empty = { text: '', conceptIds: [], isolated: false, boardId: '' };
    expect(await titles('concepts', { ...filter, ...empty })).toEqual(['Cache-aside']);
    expect(await titles('topics')).toEqual(['Caching']);
  });

  it('knows what to practice', async () => {
    const [weak, good, fresh] = await Promise.all(
      ['weak', 'good', 'fresh'].map((title) => program.create('/questions', { title })),
    );
    await program.ask('POST', `/questions/${weak}/reviews`, { confidence: 2 });
    await program.ask('POST', `/questions/${good}/reviews`, { confidence: 5 });
    const { items } = await list('questions', { needsPractice: true, sort: 'practice' });
    expect(new Set(items.map(({ id }: { id: string }) => id))).toEqual(new Set([weak, fresh]));
    expect(items[0].url).toMatch(/^http:\/\/localhost\/main\/questions\/qst_/);
    expect(await list('reviews', { questionId: weak })).toMatchObject({
      items: [{ confidence: 2 }],
      total: 1,
    });
  });

  it('has every kind, and says which filters it has when one is wrong', async () => {
    const boardId = await program.makeBoard({ name: 'Board' });
    const questionId = await program.create('/questions', { title: 'Question' });
    const needed: Record<string, object> = {
      board_nodes: { boardId },
      board_frames: { boardId },
      reviews: { questionId },
      attempts: { questionId },
      mentions: { of: questionId },
    };
    for (const kind of LIST_KINDS) {
      expect(await list(kind, needed[kind])).toMatchObject({ total: expect.any(Number) });
    }
    await expect(list('reviews')).rejects.toThrow('questionId: is needed for this `kind`');
    await expect(list('topics', { status: ['new'] })).rejects.toThrow(
      'status: not for this `kind`. It has these filters: limit, offset',
    );
    await expect(list('concepts', { status: ['done'] })).rejects.toThrow(/^status/);
  });

  it('gives as many as there is room for, and goes on where it has stopped', async () => {
    const description = 'Mô tả "dài" 🧠\n'.repeat(120);
    for (let index = 0; index < 60; index += 1) {
      await program.create('/concepts', {
        title: `C ${String(index).padStart(2, '0')}`,
        description,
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
    expect(short.items[0]).toEqual({ id: expect.any(String), title: expect.any(String) });
  });

  it('shows what a saved view shows', async () => {
    const topicIds = [await program.create('/topics', { name: 'Caching' })];
    await program.create('/questions', { title: 'In', topicIds });
    await program.create('/questions', { title: 'Out' });
    await program.store([
      {
        table: 'savedViews',
        id: 'viw_1',
        value: {
          id: 'viw_1',
          scope: 'questions',
          name: 'Để ôn',
          filter: {
            text: '',
            topicIds,
            topicMatch: 'any',
            conceptIds: [],
            conceptMatch: 'any',
            statuses: ['new'],
            priorities: [],
            confidences: [0],
            needsPractice: true,
            notReviewedForDays: null,
            answer: 'any',
            connections: 'any',
            archived: false,
            advanced: { combinator: 'and', rules: [] },
          } as never,
          layout: {
            display: 'table',
            sorting: [],
            hiddenColumns: [],
            columnOrder: [],
            columnWidths: {},
            groupBy: null,
          },
          subpageIds: [],
          order: 0,
          createdAt: '2026-01-02T03:04:05.678Z',
          updatedAt: '2026-01-02T03:04:05.678Z',
        },
      },
    ]);
    expect(await ai.ask('fetch', { id: 'viw_1' })).toMatchObject({
      title: 'Để ôn',
      url: 'http://localhost/main/questions',
      metadata: { type: 'view', questions: [{ title: 'In' }] },
    });
  });
});
