import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import { searchTemplateSetting } from '@/contract';
import { readSettings } from '../../settings/settings';
import { startWriter, type Writer } from '../../testing/ai-writer';
import { startAi } from '../../testing/ai';
import { startProgram, type Program } from '../../testing/program';
import { board, removal, topic } from '../../testing/records';

type Saved = { id: string } & Record<string, unknown>;
const NOTHING = { types: [], boardIds: [], topicIds: [], subpageIds: [], titles: 'yes' };

let program: Program;
let ai: Writer;
const save = (input: object) => ai.use<Saved>('save_search_template', input);
const read = async (tool: string, input: object = {}) => (await startAi()).ask(tool, input);
const list = async (): Promise<Saved[]> => (await read('get_settings')).searchTemplates;

beforeEach(async () => {
  program = await startProgram();
  await program.startDraft();
  await program.store([topic('top_kafka'), topic('top_redis'), board('brd_1', 'Đồng bộ 🚀')]);
  ai = await startWriter();
});

describe('save_search_template', () => {
  it('creates one that the search of the app understands', async () => {
    const saved = await save({ name: 'Kafka 🚀', types: ['question'], topicIds: ['top_kafka'] });
    expect(saved).toMatchObject({
      ...NOTHING,
      name: 'Kafka 🚀',
      workspace: 'main',
      types: ['question'],
      topicIds: ['top_kafka'],
      order: 1,
      isDefault: false,
    });
    expect(await readSettings(env.DB)).toEqual({
      [searchTemplateSetting(saved.id)]: {
        name: 'Kafka 🚀',
        workspace: 'main',
        order: 1,
        filters: {
          types: ['question'],
          boardIds: [],
          topicIds: ['top_kafka'],
          subpageIds: [],
          titlesOnly: false,
        },
      },
    });
    expect(await list()).toMatchObject([{ id: saved.id, name: 'Kafka 🚀' }]);
  });
  it('changes only what was sent, and an empty list takes a filter away', async () => {
    const { id } = await save({ name: 'Kafka', types: ['board'], topicIds: ['top_kafka'] });
    const other = await save({ name: 'Titles', titles: 'only' });
    await save({ id, name: 'Kafka and Redis', topicIds: ['top_kafka', 'top_redis'] });
    await save({ id, types: [], boardIds: ['brd_1'], order: 3 });
    expect(await list()).toMatchObject([
      { ...NOTHING, id: other.id, name: 'Titles', titles: 'only', order: 2 },
      {
        ...NOTHING,
        id,
        name: 'Kafka and Redis',
        topicIds: ['top_kafka', 'top_redis'],
        boardIds: ['brd_1'],
        order: 3,
      },
    ]);
  });

  it('chooses the one that the search begins with, of which there is only one', async () => {
    const first = await save({ name: 'Boards', types: ['board'], isDefault: true });
    const second = await save({ name: 'Topics', types: ['topic'], isDefault: true });
    const defaults = async () => (await list()).map(({ isDefault }) => isDefault);
    expect(await defaults()).toEqual([false, true]);
    await save({ id: first.id, isDefault: false });
    expect(await defaults()).toEqual([false, true]);
    await save({ id: second.id, isDefault: false });
    expect(await defaults()).toEqual([false, false]);
  });

  it('makes nothing twice when it is asked once more', async () => {
    const wanted = { name: 'Boards', types: ['board'] };
    const { id } = await save(wanted);
    expect((await save(wanted)).id).toBe(id);
    expect(await list()).toHaveLength(1);
  });

  it('says what is wrong, and then saves nothing', async () => {
    const wrong: [input: object, says: string][] = [
      [{ types: ['board'] }, 'name'],
      [{ name: '  ', types: ['board'] }, 'name'],
      [{ name: 'Everything' }, 'at least one filter'],
      [{ name: 'Everything', topicIds: [], titles: 'yes' }, 'at least one filter'],
      [{ name: 'Kafka', topicIds: ['top_gone'] }, 'top_gone'],
      [{ name: 'Kafka', types: ['video'] }, 'types'],
      [{ id: 'sea_gone', name: 'Kafka' }, 'get_settings'],
      [{ delete: true }, 'id'],
      [{ name: 'x'.repeat(10_000), types: ['board'] }, 'too much'],
      [{ name: 'Kafka', types: ['question'], workspace: 'draft' }, 'Draft has no questions'],
      [{ name: 'Kafka', topicIds: ['top_kafka'], workspace: 'draft' }, 'top_kafka'],
    ];
    for (const [input, says] of wrong) {
      expect((await save(input)).error, JSON.stringify(input).slice(0, 100)).toContain(says);
    }
    const reader = await startWriter('read');
    const refused = await reader.use('save_search_template', { name: 'A', types: ['board'] });
    expect(refused.error).toBeTruthy();
    expect(await readSettings(env.DB)).toEqual({});
  });

  it('keeps what was deleted since, because without it the template would find something else', async () => {
    const { id } = await save({ name: 'Kafka', topicIds: ['top_kafka'] });
    await program.store([removal('topics', 'top_kafka')]);
    expect(await save({ id, topicIds: ['top_kafka', 'top_redis'] })).toMatchObject({
      topicIds: ['top_kafka', 'top_redis'],
    });
  });

  it.each(['main', 'draft'])(
    'can be undone in %s, and the activity says it in words',
    async (workspace) => {
      const { id } = await save({ workspace, name: 'Boards', types: ['board'], isDefault: true });
      const before = await readSettings(env.DB);
      const { job } = await save({ job: 'Other', workspace, id, name: 'Titles', titles: 'only' });
      const gone = await save({ job: 'Third', workspace, id, delete: true });
      expect(await list()).toEqual([]);

      const about = (one: string) => read('list_ai_activity', { workspace, job: one });
      expect((await about(gone.job)).items).toMatchObject([
        { type: 'setting', id: searchTemplateSetting(id), exists: false },
      ]);
      await ai.use('undo_ai_job', { workspace, job: gone.job });
      expect(await list()).toMatchObject([{ id, workspace, name: 'Titles', isDefault: true }]);
      expect((await about(job)).items).toMatchObject([
        {
          title: 'Titles',
          fields: [
            { name: 'name', from: 'Boards', to: 'Titles' },
            { name: 'titlesOnly', from: 'no', to: 'yes' },
          ],
        },
      ]);
      await ai.use('undo_ai_job', { workspace, job });
      expect(await readSettings(env.DB)).toEqual(before);
    },
  );

  it('names what a template filters by, and what the search begins with', async () => {
    const { job } = await save({ name: 'Kafka', topicIds: ['top_kafka'], isDefault: true });
    const { items } = await read('list_ai_activity', { job });
    const fields = Object.fromEntries(items.map((item: Saved) => [item.title, item.fields]));
    expect(fields).toEqual({
      'search-default.main': [{ name: 'template', from: '', to: 'Kafka', isList: false }],
      Kafka: [
        { name: 'name', from: '', to: 'Kafka', isList: false },
        { name: 'topicIds', from: '', to: 'top_kafka', isList: true },
      ],
    });
  });
});

it('search has the same filters', async () => {
  const page = await program.create('/subpages', { of: 'concepts', name: 'Later' });
  await program.create('/concepts', { title: 'Kafka A', topicIds: ['top_kafka'] });
  await program.create('/concepts', {
    title: 'Kafka B',
    subpageIds: [page],
    document: { markdown: 'Đồng bộ' },
  });
  const found = async (input: object): Promise<string[]> =>
    (await read('search', input)).results.map(({ title }: { title: string }) => title).toSorted();
  // An AI often sends every input, with nothing in it.
  const empty = { types: [], topicIds: [], boardIds: [], subpageIds: [] };
  expect(await found({ query: 'kafka', ...empty })).toEqual(['Kafka A', 'Kafka B', 'top_kafka']);
  expect(await found({ query: 'kafka', topicIds: ['top_kafka'] })).toEqual([
    'Kafka A',
    'top_kafka',
  ]);
  expect(await found({ query: 'kafka', subpageIds: [page] })).toEqual(['Kafka B']);
  expect(await found({ query: 'dong bo' })).toContain('Kafka B');
  expect(await found({ query: 'dong bo', types: ['concept'], titles: 'only' })).toEqual([]);
});
