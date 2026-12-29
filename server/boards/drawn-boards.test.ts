import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { RecordChange, WireRecords } from '@/contract';
import { readOwnerless } from '../history/ownerless';
import { deleteForGood } from '../history/purge';
import { requireWorkspace } from '../workspaces/workspaces';
import { startAi } from '../testing/ai';
import { startWriter, type Writer } from '../testing/ai-writer';
import { startProgram, type Program } from '../testing/program';
import { board, concept, drawing, removal, text } from '../testing/records';
import type { BoardAnswer } from './schema';

/** A board that is a drawing, as the app saves it. */
const drawnBoard = (id: string, drawingId: string): RecordChange => {
  const { value, ...change } = board(id);
  return { ...change, value: { ...(value as WireRecords['boards']), drawingIds: [drawingId] } };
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
  const create = () =>
    program.ask<BoardAnswer>('POST', '/boards', { name: 'Hệ thống 🎯', type: 'drawing' });

  it('is created empty, changes with what is drawn on it, and holds no concepts', async () => {
    const { id, drawingId, version } = await create();
    const conceptId = await program.create('/concepts', { title: 'Kafka' });
    const drawn = await program.ask('PATCH', `/drawings/${drawingId}`, {
      elements: [{ id: 'a', kind: 'box', words: 'Kafka' }],
    });
    expect(drawn.error).toBeUndefined();
    const after = await program.ask<BoardAnswer>('GET', `/boards/${id}`);
    expect(after).toMatchObject({ type: 'drawing', drawingId });
    expect(after.version).not.toBe(version);

    const nodes = [{ conceptId }];
    for (const answer of [
      await program.ask('POST', `/boards/${id}/nodes`, { nodes }),
      await program.ask('POST', '/boards', { name: 'Both', type: 'drawing', nodes }),
      await program.ask('POST', `/boards/${id}/frames`, { frames: [{ title: 'Brokers' }] }),
    ]) {
      expect(answer.error?.message).toContain('is a drawing');
    }
    expect(await boards()).toEqual([id]);
    expect(await program.ask('GET', `/boards/${id}?include=nodes`)).toMatchObject({ nodes: [] });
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
  const newBoard = (name = 'Drawn') =>
    ai.use<{ id: string; drawingId: string; drawingVersion: string }>('save_board', {
      name,
      type: 'drawing',
    });
  const undo = async (job: string) => ai.use<{ stays?: unknown[] }>('undo_ai_job', { job });
  const box = (words: string) => ({ elements: [{ id: 'one', kind: 'box', words }] });

  it('takes a board with what it has drawn on it, unless the user has drawn on it as well', async () => {
    const own = await newBoard();
    const drawn = await ai.use('save_drawing', {
      job: own.job,
      id: own.drawingId,
      version: own.drawingVersion,
      ...box('AI'),
    });
    expect(drawn.error).toBeUndefined();
    await undo(own.job);
    expect(await boards()).toEqual([]);

    const shared = await newBoard('Shared');
    await program.ask('PATCH', `/drawings/${shared.drawingId}`, box('Của tôi'));
    await undo(shared.job);
    expect(await boards()).toEqual([shared.id]);
    expect(await drawings()).toContain(shared.drawingId);
  });

  it('gives a drawing back, and leaves the board', async () => {
    const { id, drawingId } = await program.ask<BoardAnswer>('POST', '/boards', {
      name: 'Mine',
      type: 'drawing',
    });
    await program.ask('PATCH', `/drawings/${drawingId}`, box('Mine'));
    const { version } = await program.ask<{ version: string }>('GET', `/drawings/${drawingId}`);
    const { job } = await ai.use('save_drawing', { id: drawingId!, version, ...box('AI') });
    // Together with something new, which has to be looked for in what comes back.
    await ai.use('save_concepts', { job, concepts: [{ title: 'New' }] });
    expect((await undo(job)).error).toBeUndefined();
    const { elements } = await program.ask<{ elements: { words: string }[] }>(
      'GET',
      `/drawings/${drawingId}/elements`,
    );
    expect(elements.map((one) => one.words)).toEqual(['Mine']);
    expect(await boards()).toEqual([id]);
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

describe('what an AI knows about a drawn board', () => {
  it('is everything on it, with what its shapes open, and it can change that', async () => {
    const ai = await startWriter();
    const kafka = await program.create('/concepts', { title: 'Kafka 🎯' });
    const why = await program.create('/questions', { title: 'Vì sao Kafka?' });
    const made = await ai.use<{ id: string; drawingId: string; drawingVersion: string }>(
      'save_board',
      { name: 'Đơn hàng', type: 'drawing', description: 'How orders flow' },
    );
    const drawn = await ai.use<{ version: string }>('save_drawing', {
      id: made.drawingId,
      version: made.drawingVersion,
      elements: [
        { id: 'log', kind: 'box', words: 'Kafka', linkTo: kafka },
        { id: 'why', kind: 'ellipse', words: 'Why?', linkTo: why },
        { id: 'note', kind: 'text', words: 'nothing behind it' },
        { id: 'asks', kind: 'arrow', from: 'why', to: 'log', words: 'asks' },
      ],
    });
    expect(drawn.error).toBeUndefined();

    const told = await (await startAi()).ask('fetch', { id: made.id });
    for (const part of [
      `"linkTo":"${kafka}"`,
      `"from":"why","to":"log"`,
      `${kafka}: the concept "Kafka 🎯"`,
      `${why}: the question "Vì sao Kafka?"`,
      'nothing behind it',
      'How orders flow',
    ]) {
      expect(told['text']).toContain(part);
    }
    expect(told['metadata']).toMatchObject({
      type: 'drawing',
      drawingId: made.drawingId,
      drawingVersion: drawn.version,
    });
    const { items } = await program.ask<{ items: object[] }>('GET', `/mentions?of=${kafka}`);
    expect(items).toEqual([
      { type: 'board', id: made.id, title: 'Đơn hàng', archivedAt: null, blockIds: [] },
    ]);
    expect(await program.ask('GET', '/search?query=behind')).toMatchObject({
      items: [{ type: 'board', id: made.id, foundIn: 'drawing', blockId: null }],
    });

    const change = (elements: object[], id = made.drawingId) =>
      program.ask<{ elements: { id: string; linkTo?: string }[] }>('PATCH', `/drawings/${id}`, {
        elements,
      });
    const { elements } = await change([{ id: 'log', linkTo: '' }]);
    expect(elements.find(({ id }) => id === 'log')).not.toHaveProperty('linkTo');
    expect((await change([{ id: 'log', linkTo: made.id }])).error?.message).toContain('no concept');
  });

  it('is no way to link from a drawing in a text', async () => {
    const id = await program.create('/concepts', { title: 'Kafka' });
    const elements = [{ id: 'a', kind: 'box', words: 'A', linkTo: id }];
    const { error } = await program.ask('POST', '/drawings', { into: id, elements });
    expect(error?.message).toContain('only possible on a board');
  });
});
