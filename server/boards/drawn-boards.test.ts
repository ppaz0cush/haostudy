import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { RecordChange, WireRecords } from '@/contract';
import { readOwnerless } from '../history/ownerless';
import { deleteForGood } from '../history/purge';
import { requireWorkspace } from '../workspaces/workspaces';
import { startAi } from '../testing/ai';
import { startWriter, type Writer } from '../testing/ai-writer';
import { changeAs } from '../testing/jobs';
import { startProgram, type Program } from '../testing/program';
import { board, concept, drawing, removal, text } from '../testing/records';
import { sceneOf } from '../testing/scene';
import type { BoardDetail } from './schema';

/** A board that is a drawing, as the app saves it. */
const drawnBoard = (
  id: string,
  drawingId: string,
  patch: Partial<WireRecords['boards']> = {},
): RecordChange => {
  const { value, ...change } = board(id);
  const drawn = { ...(value as WireRecords['boards']), drawingIds: [drawingId], ...patch };
  return { ...change, value: drawn };
};
/** With a shape that links to this address. */
const linking = (id: string, address: string) =>
  drawing(id, JSON.stringify({ scene: { elements: [{ id: 'a', link: address }] } }));

let program: Program;
beforeEach(async () => {
  program = await startProgram();
});

const column = async (sql: string) =>
  (await env.DB.prepare(sql).all<{ id: string }>()).results.map(({ id }) => id);
const drawings = () => column('SELECT id FROM drawings ORDER BY id');
const boards = () => column('SELECT id FROM boards ORDER BY id');
const ownerless = async () =>
  (await readOwnerless(env.DB, program.workspaceId)).items.map(({ id }) => id).toSorted();
const purge = async (step?: string) => {
  const { revision } = await requireWorkspace(env.DB, program.workspaceId);
  const request = { until: revision, keep: [], ...(step && { step }) };
  await deleteForGood(env.DB, program.workspaceId, request, 'browser');
};

describe('the drawing of a board', () => {
  it('belongs to it, and stays when everything in the trash is deleted', async () => {
    await program.store([
      drawing('drw_board'),
      drawing('drw_lost'),
      drawnBoard('brd_1', 'drw_board'),
    ]);
    expect(await ownerless()).toEqual(['drw_lost']);
    await purge();
    expect(await drawings()).toEqual(['drw_board']);
    expect(await program.ask('GET', '/drawings/drw_board')).toMatchObject({
      shownIn: { type: 'board', id: 'brd_1', title: 'brd_1' },
    });
  });

  it('is in the trash with its board, comes back with it, and goes for good with it alone', async () => {
    await program.store(
      ['1', '2', '3'].flatMap((id) => [drawing(`drw_${id}`), drawnBoard(`brd_${id}`, `drw_${id}`)]),
    );
    for (const id of ['1', '2'])
      await program.store([removal('boards', `brd_${id}`, `step-${id}`)]);
    expect(await ownerless()).toEqual([]);

    await purge('step-1');
    expect(await drawings()).toEqual(['drw_2', 'drw_3']);
    expect((await program.ask('POST', '/trash/step-2/restore')).error).toBeUndefined();
    expect(await program.ask('GET', '/boards/brd_2')).toMatchObject({
      type: 'drawing',
      drawingId: 'drw_2',
    });
    await purge();
    expect(await drawings()).toEqual(['drw_2', 'drw_3']);
  });

  it('is protected by the database itself, also after an older version has deleted the board', async () => {
    await program.store([drawing('drw_1'), drawnBoard('brd_1', 'drw_1')]);
    const remove = () => env.DB.prepare("DELETE FROM drawings WHERE id = 'drw_1'").run();
    await expect(remove()).rejects.toThrow('FOREIGN KEY constraint failed');
    // It neither knows the table nor notes what was in it.
    await env.DB.prepare("DELETE FROM boards WHERE id = 'brd_1'").run();
    await expect(remove()).rejects.toThrow('FOREIGN KEY constraint failed');
    expect(await ownerless()).toEqual(['drw_1']);
    await purge();
    expect(await drawings()).toEqual([]);
  });

  it('cannot be shown in a text, also not while the board is in the trash', async () => {
    const id = await program.create('/concepts', { title: 'Kafka' });
    await program.store([drawing('drw_1'), drawnBoard('brd_1', 'drw_1')]);
    const show = () =>
      program.ask('POST', `/documents/${id}/blocks`, {
        blocks: [{ type: 'drawing', props: { drawingId: 'drw_1' } }],
      });
    expect((await show()).error?.message).toContain('drw_1');
    await program.store([removal('boards', 'brd_1', 'step')]);
    expect((await show()).error?.message).toContain('drw_1');
  });
});

describe('a board that is a drawing', () => {
  it('says so, and keeps its drawing when a program renames it', async () => {
    await program.store([drawing('drw_1'), drawnBoard('brd_1', 'drw_1')]);
    const change = { name: 'Hệ thống 🎯' };
    expect((await program.ask('PATCH', '/boards/brd_1', change)).error).toBeUndefined();
    expect(await program.ask<BoardDetail>('GET', '/boards/brd_1')).toMatchObject({
      ...change,
      type: 'drawing',
      drawingId: 'drw_1',
      nodes: [],
      frames: [],
    });
  });

  it('can only have one drawing', async () => {
    const { value, ...change } = drawnBoard('brd_1', 'drw_1');
    const both = { ...(value as WireRecords['boards']), drawingIds: ['drw_1', 'drw_2'] };
    const { requireValid } = await import('../records/validate');
    expect(() => requireValid([{ ...change, value: both }], 0)).toThrow('drawingIds');
  });
});

describe('taking back what an AI has done', () => {
  let ai: Writer;
  beforeEach(async () => {
    ai = await startWriter();
  });
  /** AIs could draw until December 2026. Returns the id of the job. */
  const draw = async (title: string, ...records: RecordChange[]) => {
    await changeAs({ session: ai.session, job: title }, (copy) => {
      for (const { table, value } of records) copy.put(table, value as never);
    });
    return (await column(`SELECT id FROM ai_jobs WHERE title = '${title}'`))[0]!;
  };
  const undo = async (job: string) => ai.use<{ stays?: unknown[] }>('undo_ai_job', { job });

  it('takes a board with what it has drawn on it, unless the user has drawn on it as well', async () => {
    const both = (id: string) => [drawing(`drw_${id}`), drawnBoard(`brd_${id}`, `drw_${id}`)];
    await undo(await draw('Alone', ...both('own')));
    expect(await boards()).toEqual([]);

    const job = await draw('Together', ...both('shared'));
    await program.store([drawing('drw_shared', '{"by":"user"}')]);
    await undo(job);
    expect(await boards()).toEqual(['brd_shared']);
    expect(await drawings()).toContain('drw_shared');
  });

  it('gives a drawing back, and leaves the board', async () => {
    await program.store([drawing('drw_1', '{"by":"user"}'), drawnBoard('brd_1', 'drw_1')]);
    const job = await draw('Change', drawing('drw_1', '{"by":"AI"}', '2026-05-01T00:00:00.000Z'));
    // Together with something new, which has to be looked for in what comes back.
    await ai.use('save_concepts', { job, concepts: [{ title: 'New' }] });
    expect((await undo(job)).error).toBeUndefined();
    expect(await column('SELECT content AS id FROM drawings')).toEqual(['{"by":"user"}']);
    expect(await boards()).toEqual(['brd_1']);
    expect(await column('SELECT id FROM concepts')).toEqual([]);
  });

  it('keeps a concept that the user has linked from a board, but not for a drawing in a text', async () => {
    const made = await ai.use<{ job: string; saved: { id: string }[] }>('save_concepts', {
      concepts: [{ title: 'Linked' }, { title: 'Not linked' }],
    });
    const [linked, other] = await column('SELECT id FROM concepts ORDER BY title');
    await program.store([
      linking('drw_board', `/concepts/${linked}`),
      drawnBoard('brd_1', 'drw_board'),
      linking('drw_text', `/concepts/${other}`),
      text('doc_mine', 'Mine', ['drw_text']),
      concept('cpt_mine', { documentId: 'doc_mine' }),
    ]);
    await undo(made.job);
    expect(await column('SELECT id FROM concepts ORDER BY title')).toEqual(
      expect.arrayContaining([linked, 'cpt_mine']),
    );
    expect(await column('SELECT id FROM concepts')).not.toContain(other);
  });

  it('puts a board back into the trash that has returned, unless the user has drawn on it since', async () => {
    await program.store(
      ['a', 'b'].flatMap((id) => [drawing(`drw_${id}`), drawnBoard(`brd_${id}`, `drw_${id}`)]),
    );
    const records = ['brd_a', 'brd_b'].map((id) => ({ type: 'board', id }));
    const { job } = await ai.use('delete_records', { records });
    expect(await boards()).toEqual([]);
    await undo(job);
    expect(await boards()).toEqual(['brd_a', 'brd_b']);
    await program.store([drawing('drw_a', '{"mine":true}')]);
    await program.ask('POST', `/ai-activity/${job}/bring-back`);
    expect(await boards()).toEqual(['brd_a']);
  });
});

it('an AI knows everything on a drawn board, and what its shapes open', async () => {
  const kafka = await program.create('/concepts', { title: 'Kafka 🎯' });
  const why = await program.create('/questions', { title: 'Vì sao Kafka?' });
  const drawn = sceneOf([
    { id: 'log', words: 'Kafka', link: `/concepts/${kafka}` },
    { id: 'why', type: 'ellipse', words: 'Why?', x: 400, link: `/questions/${why}` },
    { id: 'note', type: 'text', words: 'nothing behind it', y: 300 },
    { id: 'asks', type: 'arrow', from: 'why', to: 'log', words: 'asks' },
  ]);
  const { value, ...rest } = drawing('drw_1', JSON.stringify(drawn));
  await program.store([
    { ...rest, value: { ...(value as WireRecords['drawings']), plainText: drawn.plainText } },
    drawnBoard('brd_1', 'drw_1', { name: 'Đơn hàng', description: 'How orders flow' }),
  ]);

  const { text: told, metadata } = await (await startAi()).ask('fetch', { id: 'brd_1' });
  for (const part of [
    `"linkTo":"${kafka}"`,
    `"from":"why","to":"log"`,
    `${kafka}: the concept "Kafka 🎯"`,
    `${why}: the question "Vì sao Kafka?"`,
    'nothing behind it',
    'How orders flow',
  ]) {
    expect(told).toContain(part);
  }
  expect(metadata).toMatchObject({ type: 'drawing', drawingId: 'drw_1' });
  const { items } = await program.ask<{ items: object[] }>('GET', `/mentions?of=${kafka}`);
  expect(items).toEqual([
    { type: 'board', id: 'brd_1', title: 'Đơn hàng', archivedAt: null, blockIds: [] },
  ]);
  expect(await program.ask('GET', '/search?query=behind')).toMatchObject({
    items: [{ type: 'board', id: 'brd_1', foundIn: 'drawing', blockId: null }],
  });
});
