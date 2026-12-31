import { env } from 'cloudflare:workers';
import { expect, it } from 'vitest';
import type { QuestionView } from '@/domain';
import { startProgram } from '../testing/program';
import type { ViewAnswer } from './schema';

it('programs can read what the user looks at often', async () => {
  const program = await startProgram();
  const dates = {
    createdAt: '2026-01-02T03:04:05.678Z',
    updatedAt: '2026-01-02T03:04:05.678Z',
  };
  const filter: QuestionView['filter'] = {
    text: '',
    topicIds: [],
    topicMatch: 'empty',
    conceptIds: [],
    conceptMatch: 'none',
    statuses: [],
    priorities: ['high'],
    confidences: [0, 1],
    notReviewedForDays: 14,
    answer: 'any',
    updated: { type: 'last', days: 7 },
    created: { type: 'between', from: '2026-01-02', to: null },
    archived: false,
    advanced: {
      combinator: 'and',
      rules: [{ field: 'reviewed', operator: 'none', value: [7], muted: false }],
    },
  };
  await program.store([
    {
      table: 'savedViews',
      id: 'viw_1',
      value: {
        id: 'viw_1',
        scope: 'questions',
        name: 'Still weak',
        filter,
        layout: {
          display: 'table',
          sorting: [],
          hiddenColumns: [],
          columnOrder: [],
          columnWidths: {},
          groupBy: null,
        },
        subpageIds: [],
        order: 1,
        ...dates,
      },
    },
  ]);
  expect(await program.ask('GET', '/views')).toEqual({
    items: [
      {
        id: 'viw_1',
        version: expect.any(String),
        name: 'Still weak',
        of: 'questions',
        subpageIds: [],
        filter,
        display: 'table',
        columns: expect.arrayContaining(['title', 'confidence', 'reviewed']),
        sorting: [],
        groupBy: null,
        order: 1,
        ...dates,
      },
    ],
    total: 1,
    next: null,
  });
});

const advanced = (field: string, operator: string, value: unknown[]) => ({
  combinator: 'and',
  rules: [{ field, operator, value, muted: false }],
});

const list = async (program: Awaited<ReturnType<typeof startProgram>>) =>
  (await program.ask<{ items: ViewAnswer[] }>('GET', '/views')).items;

it('one can be saved, changed bit by bit, moved and deleted', async () => {
  const program = await startProgram();
  const topic = await program.create('/topics', { name: 'Kafka' });
  const id = await program.create('/views', {
    name: ' Ôn lại 🔥 ',
    of: 'questions',
    filter: { topicIds: [topic], notReviewedForDays: 30 },
    columns: ['confidence', 'reviewed'],
    sorting: [{ column: 'reviewed', descending: false }],
    groupBy: 'confidence',
  });
  const saved = await program.ask<ViewAnswer>('GET', `/views/${id}`);
  expect(saved).toMatchObject({
    name: 'Ôn lại 🔥',
    filter: { topicIds: [topic], notReviewedForDays: 30, text: '', archived: false },
    columns: ['title', 'confidence', 'reviewed'],
    sorting: [{ column: 'reviewed', descending: false }],
    groupBy: 'confidence',
  });

  const changed = await program.ask<ViewAnswer>('PATCH', `/views/${id}`, {
    filter: { priorities: ['high'] },
    columns: [],
    order: -1,
  });
  expect(changed.filter).toEqual({ ...saved.filter, priorities: ['high'] });
  expect(changed).toMatchObject({ sorting: saved.sorting, groupBy: 'confidence' });
  expect(changed.columns).toContain('topics');
  expect((await list(program)).map(({ name }) => name)).toEqual(['Ôn lại 🔥', 'All']);

  const { deleted } = await program.ask<{ deleted: object[] }>('DELETE', `/views/${id}`);
  expect(deleted).toEqual([{ type: 'view', id }]);
});

it('one from the version before filters by dates lets every date through', async () => {
  const program = await startProgram();
  const id = await program.create('/views', {
    name: 'Lately',
    of: 'boards',
    filter: { updated: { type: 'last', days: 7 } },
  });
  const any = { type: 'any' };
  expect(await program.ask('GET', `/views/${id}`)).toMatchObject({
    filter: { updated: { type: 'last', days: 7 }, created: any },
  });
  await env.DB.exec(
    `UPDATE saved_views SET filter = json_remove(filter, '$.updated', '$.created')`,
  );
  expect(await program.ask('GET', `/views/${id}`)).toMatchObject({
    filter: { updated: any, created: any },
  });
});

it.each([
  { type: 'last', days: 0 },
  { type: 'last' },
  { type: 'between', from: '2027-02-30', to: null },
  { type: 'between', from: 'yesterday', to: null },
])('refuses %j as a filter by date', async (updated) => {
  const program = await startProgram();
  expect(
    await program.ask('POST', '/views', { name: 'x', of: 'boards', filter: { updated } }),
  ).toMatchObject({ error: { code: 'bad_request', message: expect.stringContaining('updated') } });
});

it('one can be a board of cards, and stays one when something else is changed', async () => {
  const program = await startProgram();
  const id = await program.create('/views', { name: 'Kanban', of: 'concepts', display: 'board' });
  const changed = await program.ask('PATCH', `/views/${id}`, { groupBy: 'topic' });
  expect(changed).toMatchObject({ display: 'board', groupBy: 'topic' });
  expect(await program.ask('PATCH', `/views/${id}`, { display: 'table' })).toMatchObject({
    display: 'table',
    groupBy: 'topic',
  });
});

it('"All", which every page has, stays beside the first one that is saved, and can be changed itself', async () => {
  const program = await startProgram();
  const subpageId = await program.create('/subpages', { name: 'Kafka', of: 'concepts' });
  await program.create('/views', {
    name: 'Hard',
    of: 'concepts',
    filter: { priorities: ['high'] },
  });
  await program.create('/views', {
    name: 'All',
    of: 'concepts',
    subpageId,
    filter: { archived: true },
  });
  expect(await list(program)).toMatchObject([
    { name: 'All', subpageIds: [], filter: { archived: false } },
    { name: 'Hard', subpageIds: [] },
    { name: 'All', subpageIds: [subpageId], filter: { archived: true } },
  ]);
});

it('the last view of a page stays', async () => {
  const program = await startProgram();
  const id = await program.create('/views', { name: 'Hard', of: 'concepts' });
  await program.create('/views', { name: 'Mine', of: 'boards' });
  const [all] = (await list(program)).filter((view) => view.of === 'concepts');
  await program.ask('DELETE', `/views/${all!.id}`);
  expect(await program.ask('DELETE', `/views/${id}`)).toMatchObject({
    error: { code: 'inconsistent', message: expect.stringContaining('"Hard" is the last view') },
  });
  expect((await list(program)).map(({ name }) => name)).toEqual(expect.arrayContaining(['Hard']));
});

it('what the app could not show is refused, and says what is possible', async () => {
  const program = await startProgram();
  const subpageId = await program.create('/subpages', { name: 'Questions', of: 'questions' });
  const wrong: [object, string][] = [
    [{ of: 'answers' }, 'of'],
    [{ name: ' ' }, 'name'],
    [{ columns: ['title', 'confidence'] }, '"confidence" is not possible for concepts'],
    [{ sorting: [{ column: 'description', descending: true }] }, 'Possible are title'],
    [{ sorting: ['title'] }, 'sorting'],
    [{ groupBy: 'updated' }, '"updated" is not possible for concepts'],
    [{ filter: { notReviewedForDays: 30 } }, 'filter.notReviewedForDays: only for questions'],
    [{ of: 'boards', filter: { statuses: ['new'] } }, 'only for concepts and questions'],
    [{ filter: { reviewed: 30 } }, 'reviewed'],
    [{ filter: { topicIds: ['top_gone'] } }, 'top_gone'],
    [{ filter: { advanced: advanced('topics', 'any', ['top_gone']) } }, 'top_gone'],
    [{ filter: { advanced: advanced('confidence', 'any', [1]) } }, '"confidence" is not possible'],
    [{ filter: { advanced: advanced('status', 'any', ['good']) } }, 'good'],
    [{ subpageId: 'sub_gone' }, 'sub_gone'],
    [{ subpageId }, 'subpageId'],
    [{ layout: {} }, 'layout'],
  ];
  for (const [part, why] of wrong)
    expect(
      await program.ask('POST', '/views', { name: 'Wrong', of: 'concepts', ...part }),
    ).toMatchObject({ error: { message: expect.stringContaining(why) } });
  expect(await list(program)).toEqual([]);
});

it('filters of another kind that say nothing do no harm', async () => {
  const program = await startProgram();
  const id = await program.create('/views', {
    name: 'Boards',
    of: 'boards',
    filter: { text: 'sơ đồ', statuses: [], confidences: [], notReviewedForDays: null },
  });
  const { filter } = await program.ask<ViewAnswer>('GET', `/views/${id}`);
  expect(filter.text).toBe('sơ đồ');
  expect(filter).not.toHaveProperty('statuses');
});
