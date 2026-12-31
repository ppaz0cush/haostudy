import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { RecordChange, WireRecords } from '@/contract';
import { createSession } from '../../auth/sessions';
import { startWriter, type Writer } from '../../testing/ai-writer';
import { startProgram, type Program } from '../../testing/program';
import {
  attempt,
  board,
  concept,
  connection,
  drawing,
  place,
  question,
  text,
} from '../../testing/records';
import { sceneOf } from '../../testing/scene';
import { callTool } from '../mcp';
import { deleteRecordsTool } from './delete-records';

interface Thing {
  type: string;
  id: string;
  title: string;
  archived?: true;
  because?: string[];
}
interface Preview {
  goes: (Thing & { url: string })[];
  stays: Thing[];
  total: { goes: number; stays: number };
  note?: string;
}
interface Deleted {
  deleted: Record<string, number>;
  changed: Record<string, number>;
  stays?: Thing[];
}

let program: Program;
let ai: Writer;
beforeEach(async () => {
  program = await startProgram();
  ai = await startWriter();
});

const preview = (...boardIds: string[]) =>
  ai.use<Preview>('preview_deletion', { job: undefined, boardIds });
const remove = (records: readonly Pick<Thing, 'type' | 'id'>[], keepNeeded: boolean | undefined) =>
  ai.use<Deleted>('delete_records', {
    job: 'Dọn bảng 🧹',
    records: records.map(({ type, id }) => ({ type, id })),
    keepNeeded,
  });
/** As an AI does it when the user agrees to everything. */
const removeAll = async (...boardIds: string[]) => remove((await preview(...boardIds)).goes, true);
/** For example: A: on board “Other”; connected with “B”. */
const inWords = (things: readonly Thing[] = []) =>
  things.map(({ title, because = [] }) => `${title}: ${because.join('; ')}`);
const column = async (sql: string) =>
  (await env.DB.prepare(sql).all<{ it: string }>()).results.map(({ it: value }) => value);
const titles = () => column('SELECT title AS it FROM concepts ORDER BY title');
const everything = async () =>
  Object.fromEntries(
    await Promise.all(
      ['concepts', 'relationships', 'boards', 'board_nodes', 'board_frames', 'documents'].map(
        async (table) => [table, await column(`SELECT id AS it FROM ${table} ORDER BY id`)],
      ),
    ),
  ) as Record<string, string[]>;
const linkTo = (id: string) => ({ markdown: `See [it](/concepts/${id})` });
const drawn = (id: string, drawingId: string, ...links: string[]): RecordChange[] => {
  const { value, ...change } = board(id);
  const shapes = links.map((link, index) => ({ id: `s${index}`, words: 'x', link }));
  return [
    drawing(drawingId, JSON.stringify(sceneOf(shapes))),
    { ...change, value: { ...(value as WireRecords['boards']), drawingIds: [drawingId] } },
  ];
};

it('an AI sees what would go with a board, deletes just that, and all of it can come back', async () => {
  const create = (title: string, more: object = {}) =>
    program.create('/concepts', { title, ...more });
  const archive = (id: string) => program.ask('PATCH', `/concepts/${id}`, { archived: true });
  const used = await create('A linked');
  const [alone, connected, archived] = [
    await create('Đọc trước 📚', { document: linkTo(used) }),
    await create('B'),
    await create('C'),
  ];
  const needed = {
    board: await create('D'),
    question: await create('E'),
    answer: await create('F'),
    attempt: await create('G'),
    text: await create('H'),
    template: await create('I'),
    topic: await create('J'),
    connection: await create('K'),
  };
  const mine = await program.makeBoard({ name: 'Bảng của tôi' }, [
    used,
    alone,
    connected,
    archived,
    ...Object.values(needed),
  ]);
  await program.connect(alone, connected);
  await program.connect(connected, needed.board);
  await archive(archived);
  await program.makeBoard({ name: 'Other' }, [needed.board]);
  await program.create('/questions', { title: 'Why?', conceptIds: [needed.question] });
  const why = await program.create('/questions', {
    title: 'How?',
    answer: linkTo(needed.answer),
  });
  const shape = { id: 's', words: 'x', link: `/concepts/${needed.attempt}` };
  await program.store([
    drawing('drw_try', JSON.stringify(sceneOf([shape]))),
    text('doc_try', 'Mine', ['drw_try']),
    attempt('atm_1', { questionId: why, documentId: 'doc_try' }),
  ]);
  await archive(await create('Old text', { document: linkTo(needed.text) }));
  const template = await program.create('/templates', { name: 'Design' });
  await program.ask('PUT', `/documents/${template}`, linkTo(needed.template));
  await program.create('/topics', { name: 'Kafka', fundamentalConceptIds: [needed.topic] });
  await program.connect(await create('Elsewhere'), needed.connection);

  const { goes, stays, total, note } = await preview(mine);
  expect(goes).toEqual([
    {
      type: 'board',
      id: mine,
      title: 'Bảng của tôi',
      url: `http://localhost/main/boards/${mine}`,
    },
    {
      type: 'concept',
      id: used,
      title: 'A linked',
      url: `http://localhost/main/concepts/${used}`,
    },
    expect.objectContaining({ id: connected, title: 'B' }),
    expect.objectContaining({ id: archived, title: 'C', archived: true }),
    expect.objectContaining({ id: alone, title: 'Đọc trước 📚' }),
  ]);
  expect(inWords(stays)).toEqual([
    'D: on board “Other”',
    'E: in question “Why?”',
    'F: linked in the answer to “How?”',
    'G: linked in an attempt at “How?”',
    'H: linked in the text of “Old text” (archived)',
    'I: linked in template “Design”',
    'J: fundamental of topic “Kafka”',
    'K: connected with “Elsewhere”',
  ]);
  expect([total, note]).toEqual([{ goes: 5, stays: 8 }, undefined]);

  const before = await everything();
  // The user wants to keep one of them. So what it links to and is connected with stays as well.
  const answer = await remove(
    goes.filter(({ id }) => id !== alone),
    true,
  );
  expect(answer).toMatchObject({
    deleted: { board: 1, node: 12, concept: 1 },
    changed: {},
  });
  expect(inWords(answer.stays)).toEqual([
    'A linked: linked in the text of “Đọc trước 📚”',
    'B: connected with “Đọc trước 📚”',
  ]);
  expect((await titles()).join()).toBe(
    'A linked,B,D,E,Elsewhere,F,G,H,I,J,K,Old text,Đọc trước 📚',
  );
  expect(await ai.steps()).toBe(1);
  await ai.use('undo_ai_job', { job: answer.job });
  expect(await everything()).toEqual(before);

  await removeAll(mine);
  expect(await titles()).not.toContain('Đọc trước 📚');
  const { entries } = await ai.use<{ entries: { entry: string }[] }>('list_trash', {
    job: undefined,
  });
  await ai.use('restore', { entry: entries[0]!.entry });
  expect(await everything()).toEqual(before);
});

it('concepts of a drawing are those that its shapes lead to, and a question stays', async () => {
  await program.store([
    concept('cpt_a', { title: 'A' }),
    concept('cpt_b', { title: 'B' }),
    concept('cpt_c', { title: 'C' }),
    question('qst_1', { title: 'Why?' }),
    ...drawn('brd_1', 'drw_1', '/concepts/cpt_a', '/concepts/cpt_b', '/questions/qst_1', '/x'),
    ...drawn('brd_2', 'drw_2', '/concepts/cpt_b', '/concepts/cpt_c'),
  ]);
  const { goes, stays } = await preview('brd_1');
  expect(goes.map(({ id }) => id)).toEqual(['brd_1', 'cpt_a']);
  expect(inWords(stays)).toEqual([
    'B: on board “brd_2”',
    'Why?: questions are never deleted with a board',
  ]);
  // Two boards do not keep what is only on both of them.
  expect((await removeAll('brd_1', 'brd_2')).deleted).toEqual({ board: 2, concept: 3 });
  expect(await column('SELECT id AS it FROM questions')).toEqual(['qst_1']);
});

describe('with `keepNeeded`', () => {
  const small = () =>
    program.store([
      ...['a', 'b', 'c'].map((id) => concept(`cpt_${id}`, { title: id.toUpperCase() })),
      board('brd_1'),
      board('brd_2'),
      place('nod_a', 'brd_1', 'cpt_a'),
      place('nod_b', 'brd_1', 'cpt_b'),
    ]);
  const [aBoard, a, b, c] = [
    { type: 'board', id: 'brd_1' },
    { type: 'concept', id: 'cpt_a' },
    { type: 'concept', id: 'cpt_b' },
    { type: 'concept', id: 'cpt_c' },
  ] as const;

  it('a concept stays that is needed since, or on none of these boards, and the answer says why', async () => {
    await small();
    await program.store([question('qst_1', { title: 'Why?', conceptIds: ['cpt_b'] })]);
    const answer = await remove([aBoard, a, b, c], true);
    expect(inWords(answer.stays)).toEqual([
      'B: in question “Why?”',
      'C: it is on none of these boards',
    ]);
    expect(answer.deleted).toEqual({ board: 1, node: 2, concept: 1 });
    expect(await titles()).toEqual(['B', 'C']);
  });

  it('what came to the board since it was looked at stays, and keeps what it uses', async () => {
    await small();
    await program.store([place('nod_c', 'brd_1', 'cpt_c')]);
    const { goes } = await preview('brd_1');
    const added = await program.create('/concepts', { title: 'New', document: linkTo('cpt_b') });
    await program.connect(added, 'cpt_a');
    await program.store([place('nod_new', 'brd_1', added)]);
    const answer = await remove(goes, true);
    expect(inWords(answer.stays)).toEqual([
      'A: connected with “New”',
      'B: linked in the text of “New”',
    ]);
    expect(answer.deleted).toEqual({ board: 1, node: 4, concept: 1 });
    // The user has named it now.
    expect((await remove([a], undefined)).deleted).toEqual({ concept: 1, connection: 1 });
    expect(await titles()).toEqual(['B', 'New']);
  });

  it('nothing goes when a request does not make sense', async () => {
    await small();
    expect((await remove([a, b], true)).error).toContain('has to name the board as well');
    expect((await remove([aBoard, a, { type: 'concept', id: 'cpt_x' }], true)).error).toContain(
      'records.2: There is no concept "cpt_x"',
    );
    expect((await preview('brd_1', 'brd_x')).error).toContain('There is no board "brd_x"');
    expect(await titles()).toEqual(['A', 'B', 'C']);
    // Without it, everything that is named goes, as it always was.
    expect((await remove([aBoard, a, c], undefined)).deleted).toMatchObject({ concept: 2 });
  });

  it('says that the user can do it in the app when it is too much', async () => {
    const ids = Array.from({ length: 50 }, (_, index) => `cpt_${index}`);
    await program.store([
      board('brd_1'),
      ...ids.map((id) => concept(id)),
      ...ids.map((id) => place(`nod_${id}`, 'brd_1', id)),
    ]);
    const { goes, total, note } = await preview('brd_1');
    expect([goes.length, total.goes]).toEqual([51, 51]);
    expect(note).toContain('“Delete board and its concepts…”'.replaceAll(/[“”]/g, '"'));
    expect((await remove(goes, true)).error).toContain('in the menu of the board');

    // 1 board, 50 places, 49 concepts, and one connection more than can come back at once.
    const pairs = ids
      .slice(0, 49)
      .flatMap((source, index) => ids.slice(index + 1, 49).map((target) => [source, target]));
    await program.store(
      pairs
        .slice(0, 401)
        .map(([source, target], index) =>
          connection(`rel_${index}`, source!, target!, 'rlt_related'),
        ),
    );
    const most = goes.filter(({ id }) => id !== 'cpt_49');
    expect((await remove(most, true)).error).toMatch(/Nothing was deleted: .*501 records.*app/);
    await ai.use('delete_records', { records: [{ type: 'concept', id: 'cpt_49' }] });
    const before = await everything();
    await removeAll('brd_1');
    expect(await everything()).toMatchObject({ concepts: [], relationships: [], boards: [] });
    const { entries } = await ai.use<{ entries: { entry: string }[] }>('list_trash', {
      job: undefined,
    });
    await ai.use('restore', { entry: entries[0]!.entry });
    expect(await everything()).toEqual(before);
  });

  it('nothing goes that somebody has begun to use while it was looked at', async () => {
    const { session } = await createSession(env.DB, 'key', 'Reader', 'write');
    // How often it asks the database when nobody disturbs it. The last time, it saves.
    let last = 0;
    for (let moment = 0; moment <= last; moment++) {
      const [used, other] = [`cpt_used${moment}`, `cpt_other${moment}`];
      await program.store([
        board(`brd_${moment}`),
        board(`brd_else${moment}`),
        concept(used),
        concept(other),
        place(`nod_1${moment}`, `brd_${moment}`, used),
        place(`nod_2${moment}`, `brd_${moment}`, other),
      ]);
      let batches = 0;
      const batch = async <T>(statements: D1PreparedStatement[]) => {
        if (++batches === moment) {
          await program.store([place(`nod_3${moment}`, `brd_else${moment}`, used)]);
        }
        return env.DB.batch<T>(statements);
      };
      const db = { prepare: env.DB.prepare.bind(env.DB), batch } as unknown as D1Database;
      const context = { session, origin: 'http://localhost', space: 'main' } as const;
      await callTool(
        deleteRecordsTool,
        { ...context, env: { ...env, DB: db } },
        {
          job: 'Test',
          keepNeeded: true,
          records: [
            { type: 'board', id: `brd_${moment}` },
            { type: 'concept', id: used },
            { type: 'concept', id: other },
          ],
        },
      );
      if (moment === 0) last = batches;
      expect(await titles(), `at ${moment}`).toEqual(
        Array.from({ length: moment }, (_, index) => `cpt_used${index + 1}`),
      );
    }
    expect(last).toBeGreaterThan(3);
  });
});

it('Draft is looked at when it is about Draft', async () => {
  const draft = await program.startDraft();
  const id = await draft.create('/concepts', { title: 'Lãi kép' });
  const mine = await draft.makeBoard({ name: 'Tiền' }, [id]);
  const records = [
    { type: 'board', id: mine },
    { type: 'concept', id },
  ];
  expect((await preview(mine)).error).toContain('If it is in Draft');
  const input = { workspace: 'draft', job: undefined, boardIds: [mine] };
  const { goes } = await ai.use<Preview>('preview_deletion', input);
  expect(goes).toMatchObject(
    records.map((one) => ({ ...one, url: expect.stringContaining('/draft/') })),
  );
  const answer = await ai.use<Deleted>('delete_records', {
    workspace: 'draft',
    records,
    keepNeeded: true,
  });
  expect(answer.deleted).toEqual({ board: 1, node: 1, concept: 1 });
});

it('a text that nobody has does not stand in the way', async () => {
  await program.store([
    concept('cpt_a'),
    text('doc_lost', 'Lost'),
    board('brd_1'),
    place('nod_a', 'brd_1', 'cpt_a'),
  ]);
  expect((await preview('brd_1')).total).toEqual({ goes: 2, stays: 0 });
});
