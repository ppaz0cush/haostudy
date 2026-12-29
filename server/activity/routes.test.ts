import { env, exports } from 'cloudflare:workers';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AiJob, AiJobChanges, AiJobPage, UndoProgress } from '@/contract';
import { createBoard, createRelationship, updateRelationship, type Id } from '@/domain';
import { createSession } from '../auth/sessions';
import { edit } from '../shared/edit';
import type { WorkingCopy } from '../shared/working-copy';
import { createClient, signedInClient } from '../testing/client';
import { changeAs } from '../testing/jobs';
import { concept, drawing, question, removal, text } from '../testing/records';
import { startProgram, type Program } from '../testing/program';
import { openJob } from './jobs';

let program: Program;
beforeEach(async () => {
  program = await startProgram();
  await program.store([
    concept('cpt_a', { title: 'Kafka', documentId: 'doc_a' }),
    text('doc_a', 'Chữ của tôi 🙂'),
    concept('cpt_b', { title: 'Redis' }),
  ]);
});

async function ai<T = { id: string }>(
  method: string,
  path: string,
  content?: unknown,
  job = 'Work',
): Promise<T> {
  const answer = await program.ask<object>(method, path, content, {
    'X-HaoStudy-Job': encodeURIComponent(job),
  });
  if ('error' in answer) throw new Error(JSON.stringify(answer.error));
  return answer as T;
}
/** Until December 2026, AIs could connect concepts and make boards. What they did then is still listed, and can be undone. */
const draw = async <T>(action: (copy: WorkingCopy) => T, job = 'Work'): Promise<T> =>
  changeAs({ session: program.session, job }, action);
const connect = (sourceId: Id, targetId: Id, job?: string) =>
  draw((copy) => createRelationship(copy, { sourceId, targetId, typeId: 'rlt_related' })!.id, job);
const list = (query = '') => program.ask<AiJobPage>('GET', `/ai-activity${query}`);
const find = async (title = 'Work'): Promise<AiJob> =>
  (await list()).items.find((job) => job.title === title)!;
const detail = async (title?: string, query = '') =>
  program.ask<AiJobChanges>('GET', `/ai-activity/${(await find(title)).id}${query}`);
const undo = async (title?: string) =>
  program.ask<UndoProgress>('POST', `/ai-activity/${(await find(title)).id}/undo`);
const bringBack = async (title?: string) =>
  program.ask<UndoProgress>('POST', `/ai-activity/${(await find(title)).id}/bring-back`);
/** The user presses a button on the page. */
const press = async (what: 'undo' | 'bring-back', title?: string) => {
  const { id } = await find(title);
  return (await signedInClient()).ask<UndoProgress>('POST', `/ai-activity/${id}/${what}`);
};

describe('the list of jobs', () => {
  it('says who has done what, the latest first, and names what matters most', async () => {
    await ai('PATCH', '/concepts/cpt_b', { status: 'learning' }, 'Trạng thái 🙂');
    const board = await draw((copy) => createBoard(copy, { name: 'Đồ thị' }));
    const { id } = await ai('POST', '/concepts', {
      title: 'Consumer',
      document: { markdown: '`poll()`' },
    });
    await connect(id, 'cpt_a');
    await ai('PATCH', '/concepts/cpt_a', { title: 'Kafka 4' });
    await ai('DELETE', '/concepts/cpt_b');
    const gone = await ai('POST', '/concepts', { title: 'Only for a moment' });
    await ai('DELETE', `/concepts/${gone.id}`);

    const { items, total, next } = await list();
    expect([total, next]).toEqual([2, null]);
    expect(items.map(({ title }) => title)).toEqual(['Work', 'Trạng thái 🙂']);
    expect(items[0]).toMatchObject({
      actor: 'key: Copilot',
      state: 'done',
      canUndo: true,
      canBringBack: false,
      undoneAt: null,
      created: { board: 1, concept: 1, document: 1, connection: 1 },
      changed: { concept: 1 },
      deleted: { concept: 1 },
      stayCount: 0,
      // Its text and its connection are not named as well.
      things: [
        { type: 'board', id: board.id, title: 'Đồ thị', exists: true, of: null },
        { type: 'concept', id, title: 'Consumer', exists: true },
        { type: 'concept', id: 'cpt_a', title: 'Kafka 4', exists: true },
        { type: 'concept', id: 'cpt_b', title: 'Redis', exists: false },
      ],
    });
    expect(await list('?limit=1&offset=1')).toMatchObject({
      items: [{ title: 'Trạng thái 🙂' }],
      total: 2,
      next: null,
    });
  });

  it('leaves out a request that has changed nothing, and keeps an old one of which nothing can be undone', async () => {
    await ai('PATCH', '/concepts/cpt_a', { title: 'Kafka 4' }, 'Old');
    await ai('PATCH', '/concepts/cpt_a', { title: 'Kafka 4' }, 'Nothing');
    await env.DB.batch([
      env.DB.prepare("UPDATE ai_jobs SET changed_at = '2020-01-01' WHERE title = 'Old'"),
      env.DB.prepare('DELETE FROM ai_changes'),
    ]);
    const { items, total } = await list();
    expect(total).toBe(1);
    expect(items[0]).toMatchObject({ title: 'Old', state: 'done', canUndo: false, things: [] });
    expect(await undo('Old')).toMatchObject({ left: 0, changed: 0, stays: [] });
  });
});

describe('the filters of the list', () => {
  const titles = async (query: string) => {
    const { items, total } = await list(query);
    expect(total).toBe(items.length);
    return items.map(({ title }) => title);
  };

  it('find what one AI has done', async () => {
    const { token } = await createSession(env.DB, 'key', 'Trợ lý 🙂 & "bạn"', 'write');
    const headers = { 'X-HaoStudy-Job': 'Other' };
    const other = createClient({ key: token });
    await ai('PATCH', '/concepts/cpt_a', { title: 'Kafka 4' });
    await other.send('PATCH', '/concepts/cpt_a', { title: 'Kafka 5' }, headers);
    expect(await titles('')).toEqual(['Other', 'Work']);
    expect(await titles('?actor=key%3A%20Copilot')).toEqual(['Work']);
    const name = encodeURIComponent('key: Trợ lý 🙂 & "bạn"');
    expect(await titles(`?actor=${name}`)).toEqual(['Other']);
    expect(await titles(`?actor=${name}&record=cpt_b`)).toEqual([]);
    expect(await titles('?actor=Copilot')).toEqual([]);
    // Who has undone it has to do with it as well.
    await undo('Other');
    expect(await titles('?actor=key%3A%20Copilot')).toEqual(['Other', 'Work']);
  });

  it('find what has changed a concept, its text, or a drawing in its text', async () => {
    await program.store([
      ...['drw_a', 'drw_other'].map((id) => drawing(id)),
      text('doc_a', 'Có hình', ['drw_a']),
    ]);
    const { session } = await createSession(env.DB, 'key', 'Claude');
    const redraw = async (id: string) =>
      edit(
        {
          db: env.DB,
          actor: 'key: Claude',
          job: await openJob(env.DB, session, `Draw ${id}`),
          expected: null,
          repeatable: null,
        },
        {
          load: [],
          change: (copy) => {
            copy.put('drawings', drawing(id, '{"elements":[1]}').value as never);
            return {};
          },
        },
      );
    await ai('PATCH', '/concepts/cpt_a', { status: 'solid' }, 'Status');
    await ai('POST', '/documents/doc_a/blocks', { markdown: 'Thêm `code` 👍' }, 'Write');
    await redraw('drw_a');
    await redraw('drw_other');
    await connect('cpt_a', 'cpt_b', 'Connect');
    await ai('PATCH', '/concepts/cpt_b', { title: 'Redis 8' }, 'Redis');

    // In any order: what is drawn has its time from this test, and the clock of the server can differ.
    const about = async (id: string) => (await titles(`?record=${id}`)).toSorted();
    expect(await about('cpt_a')).toEqual(['Draw drw_a', 'Status', 'Write']);
    expect(await titles('?record=doc_a')).toEqual(['Write']);
    expect(await titles('?record=cpt_b')).toEqual(['Redis']);
    expect(await titles('?record=cpt_none')).toEqual([]);
    // Undoing is no job of its own. In the trash, a concept still has its text.
    await undo('Write');
    await ai('DELETE', '/concepts/cpt_a', undefined, 'Delete');
    expect(await about('cpt_a')).toEqual(['Delete', 'Draw drw_a', 'Status', 'Write']);
  });
});

describe('the details of a job', () => {
  it('says which fields were changed, with names instead of ids', async () => {
    const topic = await ai('POST', '/topics', { name: 'Hệ thống' }, 'Before');
    await program.store([
      concept('cpt_a', {
        title: 'Kafka',
      }),
    ]);
    await ai('PATCH', '/concepts/cpt_a', {
      title: 'Kafka 4',
    });
    await ai('PATCH', '/concepts/cpt_a', { title: 'Kafka 5', topicIds: [topic.id] });
    await ai('PATCH', '/concepts/cpt_a', { description: 'x'.repeat(5000) });
    await ai('POST', '/settings', { settings: { 'preferences.theme': 'dark' } });

    const { items, total } = await detail();
    expect(total).toBe(2);
    expect(items[0]).toMatchObject({
      type: 'concept',
      id: 'cpt_a',
      did: 'changed',
      versions: null,
      isUndone: false,
      stays: null,
    });
    const fields = Object.fromEntries(items[0]!.fields.map(({ name, ...rest }) => [name, rest]));
    expect(fields).toEqual({
      title: { from: 'Kafka', to: 'Kafka 5', isList: false },
      topicIds: { from: '', to: 'Hệ thống', isList: true },
      description: { from: '', to: `${'x'.repeat(79)}…`, isList: false },
    });
    expect(items[1]).toMatchObject({
      type: 'setting',
      id: 'preferences.theme',
      did: 'changed',
      fields: [{ name: 'value', from: '', to: 'dark' }],
    });
  });

  it('finds things at what they belong to, also when all of it is gone', async () => {
    const made = await ai('POST', '/concepts', {
      title: 'Người đọc',
      document: { markdown: 'Reads' },
    });
    await connect(made.id, 'cpt_a');
    await undo();
    const { items } = await detail();
    expect(items.every(({ isUndone, exists }) => isUndone && !exists)).toBe(true);
    const at = { type: 'concept', id: made.id, title: 'Người đọc', exists: false };
    expect(items.map(({ type, title, of }) => [type, title, of])).toEqual([
      ['concept', 'Người đọc', null],
      ['document', 'Người đọc', at],
      ['connection', 'Người đọc – Kafka', at],
    ]);
    expect(items[1]!.versions).toEqual({ from: null, to: expect.any(Number) });
  });

  it('leaves out what has only got a new date because of its text or its practice', async () => {
    await program.store([concept('cpt_c'), question('qst_1', { confidence: 3 })]);
    await ai('POST', '/documents/cpt_c/blocks', { markdown: 'Phần đầu' });
    await ai('POST', '/documents/doc_a/blocks', { markdown: 'Thêm `code` 👍' });
    await ai('POST', '/questions/qst_1/reviews', { confidence: 3 });
    const { items } = await detail();
    expect(items.map(({ did, type, of }) => [did, type, of?.id])).toEqual([
      ['created', 'document', 'cpt_c'],
      ['changed', 'document', 'cpt_a'],
      ['created', 'review', 'qst_1'],
    ]);
    expect(await find()).toMatchObject({
      created: { document: 1, review: 1 },
      changed: { document: 1 },
    });
    expect(await press('undo')).toMatchObject({ left: 0, stays: [], job: { state: 'undone' } });
  });

  it('comes in pages', async () => {
    for (const title of ['One', 'Two', 'Three']) await ai('POST', '/concepts', { title });
    const first = await detail('Work', '?limit=2');
    expect(first).toMatchObject({ total: 3, next: 2 });
    const second = await detail('Work', '?limit=2&offset=2');
    expect(second.next).toBeNull();
    expect([...first.items, ...second.items].map(({ title }) => title)).toEqual([
      'One',
      'Two',
      'Three',
    ]);
  });
});

describe('undoing with the API', () => {
  it('says what stays and why, and which job has to be undone first', async () => {
    const { id } = await ai('POST', '/concepts', { title: 'Consumer' });
    await ai('PATCH', '/concepts/cpt_a', { title: 'Kafka 4' });
    await ai('PATCH', '/concepts/cpt_b', { status: 'learning', title: 'Redis 8' });
    await connect(id, 'cpt_a', 'More');
    await program.store([concept('cpt_a', { title: 'Của tôi', documentId: 'doc_a' })]);

    const progress = await undo();
    expect(progress).toMatchObject({ left: 0, stayCount: 2, job: { state: 'partly_undone' } });
    const stays = Object.fromEntries(progress.stays.map((stay) => [stay.id, stay.stays]));
    const more = await find('More');
    expect(stays).toEqual({
      cpt_a: {
        because: 'changed',
        fields: ['title'],
        blockIds: [],
        excerpts: [],
        neededBy: null,
        job: null,
      },
      [id]: {
        because: 'needed',
        fields: [],
        blockIds: [],
        excerpts: [],
        neededBy: expect.objectContaining({ type: 'connection', title: 'Consumer – Của tôi' }),
        job: { id: more.id, actor: 'key: Copilot', title: 'More' },
      },
    });
    expect(await find()).toMatchObject({ canUndo: true, canBringBack: true, stayCount: 2 });
    // What has stayed comes first.
    const { items } = await detail();
    expect(items.map((item) => item.stays?.because)).toEqual(['needed', 'changed', undefined]);

    await undo('More');
    expect((await undo()).stays.map((stay) => stay.id)).toEqual(['cpt_a']);
    expect(await program.ask('GET', `/concepts/${id}`)).toHaveProperty('error');
  });

  it('can be brought back, and says who has done what last', async () => {
    await ai('POST', '/concepts', { title: 'Consumer' });
    await ai('PATCH', '/concepts/cpt_b', { title: 'Redis 8' }, 'Later');
    const copilot = 'key: Copilot';
    const undone = { state: 'undone', canUndo: false, canBringBack: true, broughtBackAt: null };
    const nobody = { undoneAt: null, undoneBy: null };
    expect(await find()).toMatchObject({ ...nobody, broughtBackAt: null, broughtBackBy: null });
    expect(await undo()).toMatchObject({ changed: 1, job: { ...undone, undoneBy: copilot } });
    expect((await list()).items.map(({ title }) => title)).toEqual(['Work', 'Later']);

    expect(await press('bring-back')).toMatchObject({
      changed: 1,
      job: { state: 'done', canUndo: true, canBringBack: false, undoneBy: copilot },
    });
    const { broughtBackAt, broughtBackBy } = await find();
    expect([typeof broughtBackAt, broughtBackBy]).toEqual(['string', 'Edge on Windows']);
    // Whoever asks once more has done nothing.
    expect((await bringBack()).job).toMatchObject({ broughtBackAt, broughtBackBy });

    expect((await press('undo')).job).toMatchObject({ ...undone, undoneBy: 'Edge on Windows' });
    expect(await undo()).toMatchObject({
      changed: 0,
      stays: [],
      job: { undoneBy: 'Edge on Windows' },
    });
  });

  it('is not brought back by a program when the user has undone it, although it may undo the rest', async () => {
    await ai('PATCH', '/concepts/cpt_a', { title: 'Kafka 4', status: 'learning' });
    await ai('PATCH', '/concepts/cpt_a', { title: 'Kafka 5' }, 'Other');
    expect((await press('undo')).job).toMatchObject({ state: 'partly_undone' });
    await undo('Other');
    expect((await undo()).job).toMatchObject({ state: 'undone', undoneBy: 'key: Copilot' });
    const forbidden = { error: { code: 'forbidden', message: expect.stringMatching(/himself/) } };
    expect(await bringBack()).toMatchObject(forbidden);
    expect(await program.ask('GET', '/concepts/cpt_a')).toMatchObject({ title: 'Kafka' });
    await press('bring-back');
    await undo();
    expect((await bringBack()).job).toMatchObject({ state: 'done', broughtBackBy: 'key: Copilot' });
  });

  it('is only for the user when practice was recorded, but not when it was deleted with its question', async () => {
    await program.store([question('qst_a', { title: 'Vì sao?' })]);
    await ai('POST', '/questions/qst_a/reviews', { confidence: 5 });
    await ai('DELETE', '/questions/qst_a', undefined, 'Clean up');
    const reviews = () =>
      env.DB.prepare('SELECT count(*) AS number FROM question_reviews').first('number');
    expect(await undo('Clean up')).toMatchObject({ job: { state: 'undone' } });
    expect(await undo()).toMatchObject({
      error: { code: 'forbidden', message: expect.stringMatching(/practice/) },
    });
    expect(await find()).toMatchObject({ state: 'done', undoneAt: null });
    expect(await reviews()).toBe(1);
    expect(await press('undo')).toMatchObject({ job: { state: 'undone' } });
    expect(await reviews()).toBe(0);
  });

  it('refuses what is not there, and whoever may only read', async () => {
    await ai('POST', '/concepts', { title: 'Consumer' });
    const { id } = await find();
    for (const path of ['', '/undo', '/bring-back']) {
      const method = path ? 'POST' : 'GET';
      expect(await program.ask(method, `/ai-activity/job_no${path}`)).toMatchObject({
        error: { code: 'not_found' },
      });
    }
    const { token } = await createSession(env.DB, 'key', 'Reader', 'read');
    const reader = createClient({ key: token });
    expect(await reader.ask<AiJobChanges>('GET', `/ai-activity/${id}`)).toHaveProperty('items');
    expect(await reader.ask('POST', `/ai-activity/${id}/undo`)).toHaveProperty('error');
    expect(await find()).toMatchObject({ state: 'done' });
  });

  it('says that something is gone, also what was deleted for good', async () => {
    const { id } = await ai('POST', '/concepts', { title: 'Consumer' });
    await ai('PATCH', '/concepts/cpt_b', { title: 'Redis 8' });
    await program.store([removal('concepts', id), removal('concepts', 'cpt_b')]);
    expect((await undo()).stays).toMatchObject([
      { id: 'cpt_b', title: 'Redis 8', exists: false, stays: { because: 'deleted' } },
    ]);
  });
});

describe('the tools for AIs', () => {
  async function connectAi(permission?: 'read') {
    const { token } = await createSession(env.DB, 'key', 'Claude', permission ?? 'write');
    const client = new Client({ name: 'test', version: '1' });
    await client.connect(
      new StreamableHTTPClientTransport(new URL('http://localhost/mcp'), {
        fetch: (input, init) => exports.default.fetch(new Request(input, init)),
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
      }),
    );
    return async (name: string, input: Record<string, unknown>) => {
      const answer = await client.callTool({ name, arguments: input });
      const [first] = answer.content as { text: string }[];
      return answer.isError ? { error: first!.text } : (JSON.parse(first!.text) as unknown);
    };
  }

  it('list what was done, undo it and bring it back, without a job of their own', async () => {
    await ai('PATCH', '/concepts/cpt_a', { title: 'Kafka 4' });
    const call = await connectAi();
    const { items } = (await call('list_ai_activity', {})) as AiJobPage;
    const job = items[0]!.id;
    expect(await call('list_ai_activity', { job })).toMatchObject({
      items: [{ fields: [{ name: 'title', from: 'Kafka', to: 'Kafka 4' }] }],
    });
    expect(await call('list_ai_activity', { record: 'cpt_a' })).toMatchObject({ total: 1 });
    expect(await call('list_ai_activity', { actor: 'AI: Grok' })).toMatchObject({ total: 0 });
    expect(await call('undo_ai_job', { job })).toMatchObject({ left: 0, changed: 1 });
    expect(await program.ask('GET', '/concepts/cpt_a')).toMatchObject({ title: 'Kafka' });
    expect(await call('undo_ai_job', { job, bringBack: true })).toMatchObject({ changed: 1 });
    expect(await program.ask('GET', '/concepts/cpt_a')).toMatchObject({ title: 'Kafka 4' });
    expect((await list()).total).toBe(1);
  });

  it('call the fields as all other tools do', async () => {
    const kindId = await program.create('/connection-kinds', { name: 'causes' });
    const id = await program.connect('cpt_a', 'cpt_b', kindId);
    await draw((copy) => updateRelationship(copy, id, { typeId: 'rlt_related' }));
    const call = await connectAi();
    const { id: job } = await find();
    expect(await call('list_ai_activity', { job })).toMatchObject({
      items: [{ fields: expect.arrayContaining([expect.objectContaining({ name: 'kindId' })]) }],
    });
    const typeId = await program.create('/connection-kinds', { name: 'prevents' });
    await changeAs(null, (copy) => updateRelationship(copy, id, { typeId }));
    const stays = { because: 'changed', fields: expect.arrayContaining(['kindId']) };
    expect(await call('undo_ai_job', { job })).toMatchObject({ stays: [{ stays }] });
    expect(await call('list_ai_activity', { job })).toMatchObject({ items: [{ stays }] });
  });

  it('say what is wrong', async () => {
    const call = await connectAi();
    expect(await call('undo_ai_job', { job: 'job_no' })).toMatchObject({
      error: expect.stringContaining('There is no job "job_no". list_ai_activity'),
    });
    expect(await call('undo_ai_job', {})).toHaveProperty('error');
    const read = await connectAi('read');
    expect(await read('undo_ai_job', { job: 'job_no' })).toHaveProperty('error');
  });
});
