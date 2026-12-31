import { beforeEach, expect, it } from 'vitest';
import { startAi } from '../../testing/ai';
import { startProgram, type Program } from '../../testing/program';
import { concept } from '../../testing/records';

type Item = Record<string, unknown>;

const job = 'Views';
let program: Program;
let ai: Awaited<ReturnType<typeof startAi>>;
beforeEach(async () => {
  program = await startProgram();
  ai = await startAi('write');
});

it('saves what list_records finds, and fetch tells it in the same words', async () => {
  const kafka = await program.create('/topics', { name: 'Kafka' });
  const other = await program.create('/topics', { name: 'Đồng bộ 🔄' });
  await program.create('/questions', { title: 'In', topicIds: [kafka] });
  await program.create('/questions', { title: 'Both', topicIds: [kafka, other] });
  await program.create('/questions', { title: 'Out' });
  const filter = {
    topicIds: [kafka],
    notReviewedForDays: 30,
    advanced: JSON.stringify({
      combinator: 'and',
      rules: [{ field: 'topics', operator: 'none', value: [other], muted: false }],
    }),
  };
  const found = await ai.ask('list_records', { kind: 'questions', ...filter });
  const saved = await ai.ask('save_view', { job, name: 'Ôn 🔥', of: 'questions', ...filter });
  expect(saved.url).toBe('http://localhost/main/questions');
  const { metadata } = await ai.ask('fetch', { id: saved.id });
  const { questions, filter: told } = metadata as Item;
  expect(JSON.parse(JSON.stringify(told))).toMatchObject(filter);
  expect((questions as Item[]).map(({ title }) => title)).toEqual(['In']);
  expect((found.items as Item[]).map(({ title }) => title)).toEqual(['In']);
});

it('saves a view of boards by their priority', async () => {
  await program.makeBoard({ name: 'Now', priority: 'high' });
  await program.makeBoard({ name: 'Later' });
  const { id } = await ai.ask('save_view', {
    job,
    name: 'Urgent',
    of: 'boards',
    priority: ['high'],
    groupBy: 'priority',
    display: 'board',
  });
  const { metadata } = await ai.ask('fetch', { id });
  const { boards, filter } = metadata as Item;
  expect(filter).toMatchObject({ priority: ['high'] });
  expect((boards as Item[]).map(({ name }) => name)).toEqual(['Now']);
});

it('saves days as list_records takes them, and an empty text or 0 takes them away', async () => {
  const updatedAt = new Date().toISOString();
  await program.store([
    concept('cpt_new', { createdAt: updatedAt, updatedAt }),
    concept('cpt_old', { updatedAt }),
  ]);
  const dates = { created: '7', updated: '2026-01-02..' };
  const found = await ai.ask('list_records', {
    kind: 'concepts',
    timeZone: 'Asia/Tokyo',
    ...dates,
  });
  expect((found.items as Item[]).map((item) => item['id'])).toEqual(['cpt_new']);
  const view = { job, name: 'New', of: 'concepts' };
  const { id, version } = await ai.ask('save_view', { ...view, ...dates });
  const { filter } = await program.ask<{ filter: object }>('GET', `/views/${id as string}`);
  expect(filter).toMatchObject({
    created: { type: 'last', days: 7 },
    updated: { type: 'between', from: '2026-01-02', to: null },
  });
  const { metadata } = await ai.ask('fetch', { id });
  const { concepts, filter: told } = metadata as Item;
  expect(told).toEqual(dates);
  expect((concepts as Item[]).map((item) => item['id'])).toEqual(['cpt_new']);
  const changed = await ai.ask('save_view', { job, id, version, created: '', updated: '0' });
  expect(changed.filter).toEqual({});
});

it('changes only what is sent, and nothing takes a filter away', async () => {
  const { id, version } = await ai.ask('save_view', {
    job,
    name: 'Hard',
    of: 'concepts',
    text: 'kafka',
    priority: ['high'],
    document: 'without',
    isolated: true,
    archived: 'yes',
  });
  const changed = await ai.ask('save_view', {
    job,
    id,
    version,
    text: '',
    priority: [],
    isolated: false,
    advanced: '',
    notReviewedForDays: 0,
    columns: ['title', 'status'],
  });
  expect(changed).toMatchObject({
    name: 'Hard',
    filter: { document: 'without', archived: 'yes' },
    columns: ['title', 'status'],
  });
  expect(changed.filter).not.toHaveProperty('text');
  await expect(ai.ask('save_view', { job, id, version, name: 'Again' })).rejects.toThrow(
    'changed since',
  );
});

it('says in its own words what is wrong', async () => {
  const wrong: [object, string][] = [
    [{ of: 'questions' }, 'name: '],
    [{ name: 'x' }, 'of: '],
    [{ name: 'x', of: 'concepts', notReviewedForDays: 30 }, 'only for questions'],
    [{ name: 'x', of: 'questions', notReviewedForDays: 999_999_999 }, 'notReviewedForDays'],
    [{ name: 'x', of: 'concepts', updated: 'last week' }, 'updated: has to be a number of days'],
    [{ name: 'x', of: 'concepts', columns: ['confidence'] }, 'columns: "confidence" is not'],
    [{ name: 'x', of: 'concepts', topicIds: ['Kafka'] }, 'filter: '],
    [{ name: 'x', of: 'concepts', advanced: 'topics = Kafka' }, 'advanced: has to be JSON'],
    [{ name: 'x', of: 'concepts', advanced: '{"rules":[]}' }, 'filter.advanced'],
    [{ id: 'viw_gone', name: 'x' }, 'viw_gone'],
  ];
  for (const [input, why] of wrong)
    await expect(ai.ask('save_view', { job, ...input })).rejects.toThrow(why);
  const { id } = await ai.ask('save_view', { job, name: 'x', of: 'concepts' });
  await expect(ai.ask('save_view', { job, id, of: 'questions' })).rejects.toThrow(
    'of: only for a new one',
  );
});

it('delete_records deletes one, but not the last of a page', async () => {
  const { id } = await ai.ask('save_view', { job, name: 'Mine', of: 'boards' });
  const { items } = await ai.ask('list_records', { kind: 'views' });
  const remove = (ids: unknown[]) =>
    ai.ask('delete_records', { job, records: ids.map((one) => ({ type: 'view', id: one })) });
  await expect(remove((items as Item[]).map((view) => view.id))).rejects.toThrow('last view');
  expect(await remove([id])).toMatchObject({ deleted: { view: 1 } });
});

it('"Undo all" takes back what is new and what was changed', async () => {
  const mine = await program.create('/views', { name: 'Mine', of: 'boards' });
  const before = await program.ask<{ items: Item[]; total: number }>('GET', '/views');
  const { items } = await ai.ask('list_records', { kind: 'views' });
  const { version } = items.find((view: Item) => view['id'] === mine);
  const change = { id: mine, version, name: 'Theirs', columns: [] };
  const { job: id } = await ai.ask('save_view', { job, ...change });
  await ai.ask('save_view', { job: id, name: 'New', of: 'questions', confidence: [0] });
  await ai.ask('undo_ai_job', { job: id });
  const after = await program.ask<{ items: Item[] }>('GET', '/views');
  expect(after).toMatchObject({
    items: before.items.map(({ name, columns }: Item) => ({ name, columns })),
    total: before.total,
  });
});
