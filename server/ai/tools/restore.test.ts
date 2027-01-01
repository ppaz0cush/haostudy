import { beforeEach, describe, expect, it } from 'vitest';
import { startAi } from '../../testing/ai';
import { signedInClient } from '../../testing/client';
import { startProgram, type Program } from '../../testing/program';
import { concept, connection, drawing, kind, removal, text } from '../../testing/records';

type Item = Record<string, unknown>;

const job = 'Khôi phục 🧯';
let program: Program;
let ai: Awaited<ReturnType<typeof startAi>>;
beforeEach(async () => {
  program = await startProgram();
  ai = await startAi('write');
  await program.store([
    kind('rlt_uses'),
    text('doc_kafka', 'Phân vùng 🙂'),
    concept('cpt_kafka', { title: 'Hàng đợi', documentId: 'doc_kafka' }),
    concept('cpt_redis'),
    connection('rel_1', 'cpt_kafka', 'cpt_redis'),
  ]);
});

const undo = (id: string) => ai.ask('undo_ai_job', { job: id });
const inTrash = async () => (await ai.ask('list_trash')).entries as Item[];
const deleteKafka = () =>
  ai.ask('delete_records', { job: 'Aufräumen', records: [{ type: 'concept', id: 'cpt_kafka' }] });

describe('from the trash', () => {
  it('comes back with what belonged to it, and undoing puts it back there', async () => {
    await deleteKafka();
    const [{ entry }] = (await inTrash()) as [Item];
    const answer = await ai.ask('restore', { job, entry });
    expect(answer).toMatchObject({
      restored: { concept: 1, line: 1 },
      changed: {},
      stays: [],
      unlinked: [],
    });
    expect((await ai.ask('fetch', { id: 'cpt_kafka' })).text).toContain('Phân vùng 🙂');
    expect(await inTrash()).toEqual([]);

    await undo(answer.job);
    await expect(ai.ask('fetch', { id: 'cpt_kafka' })).rejects.toThrow('cpt_kafka');
    const [again] = await inTrash();
    expect(again).toMatchObject({ deleted: { concept: 1, line: 1 } });
    await ai.ask('restore', { job, entry: again!['entry'] });
    expect((await ai.ask('fetch', { id: 'cpt_kafka' })).text).toContain('Phân vùng 🙂');
  });

  it('can be a line that was deleted on its own, and a kind of line', async () => {
    const reads = async () =>
      ((await ai.ask('list_records', { kind: 'lines' })).items as Item[]).map(
        ({ reads: words }) => words,
      );
    await ai.ask('delete_records', {
      job: 'Weg',
      records: [{ type: 'kind of line', id: 'rlt_uses' }],
    });
    await program.store([removal('relationships', 'rel_1', 'step')]);
    await ai.ask('restore', { job, entry: 'step' });
    expect(await reads()).toEqual(['Hàng đợi related to cpt_redis']);
    const [kinds] = await inTrash();
    await ai.ask('restore', { job, entry: kinds!['entry'] });
    expect(await reads()).toEqual(['Hàng đợi rlt_uses cpt_redis']);
  });
});

describe('an earlier version', () => {
  it('of a text comes back by the address of its concept, and undoing takes that back', async () => {
    await ai.ask('edit_text', {
      job: 'Viết',
      id: 'cpt_kafka',
      changes: [{ action: 'add_at_end', markdown: '```js\nx < 1;\n```' }],
    });
    const { versions } = await ai.ask('get_history', { id: 'cpt_kafka' });
    const { revision } = versions.earlier[0];
    const { version } = versions.current;
    const answer = await ai.ask('restore', {
      job,
      id: 'http://localhost/concepts/cpt_kafka',
      revision,
      version,
    });
    expect(answer).toMatchObject({
      id: 'doc_kafka',
      title: 'Hàng đợi',
      url: 'http://localhost/tech/concepts/cpt_kafka',
    });
    const read = async () => (await ai.ask('fetch', { id: 'cpt_kafka' })).text as string;
    expect(await read()).not.toContain('x < 1;');
    await undo(answer.job);
    expect(await read()).toContain('x < 1;');
  });

  it('of a page that is shared comes back with the word that others can read it, and so does undoing', async () => {
    const edited = await ai.ask('edit_text', {
      job: 'Viết',
      id: 'cpt_kafka',
      changes: [{ action: 'add_at_end', markdown: 'Thêm' }],
    });
    const earlier = async () => {
      const { versions } = await ai.ask('get_history', { id: 'cpt_kafka' });
      const { revision } = versions.earlier[0];
      return { job, id: 'cpt_kafka', revision, version: versions.current.version };
    };
    expect(await ai.ask('restore', await earlier())).not.toHaveProperty('isPublic');
    await (await signedInClient()).ask('PUT', '/sharing/cpt_kafka');
    expect(await ai.ask('restore', await earlier())).toMatchObject({
      isPublic: expect.stringContaining('everybody who has its link'),
    });
    expect(await undo(edited.job)).toMatchObject({ readByOthers: ['Hàng đợi'] });
  });

  it('of a page brings back its drawings, also those that are not on it now, and one of them alone', async () => {
    const [old, now] = ['{"elements":[1]}', '{"elements":[2]}'];
    await program.store([drawing('drw_1', old), text('doc_kafka', 'Lần một', ['drw_1'])]);
    await program.store([drawing('drw_1', now, '2026-05-01T00:00:00.000Z')]);
    await ai.ask('edit_text', {
      job: 'Viết',
      id: 'cpt_kafka',
      version: (await ai.ask('read_text', { id: 'cpt_kafka' })).version,
      changes: [{ action: 'remove', blockId: 'b_drw_1' }],
    });
    const drawn = () => program.ask('GET', '/drawings/drw_1/content');
    const page = async () => (await ai.ask('fetch', { id: 'cpt_kafka' })).text as string;

    const { versions } = await ai.ask('get_history', { id: 'cpt_kafka' });
    const { version } = versions.current;
    const { revision } = versions.earlier.at(0);
    const then = await ai.ask('get_history', { id: 'cpt_kafka', revision });
    expect(then).toMatchObject({
      text: expect.stringContaining('Lần một'),
      drawings: [{ id: 'drw_1' }],
    });
    const answer = await ai.ask('restore', { job, id: 'cpt_kafka', revision, version });
    expect(await page()).toContain('drawing:drw_1');
    // As it was when the page was replaced, and not as he had begun it.
    expect(await drawn()).toEqual({ elements: [2] });

    const ofDrawing = (await ai.ask('get_history', { id: 'drw_1' })).versions;
    const earlier = { revision: ofDrawing.earlier[0].revision, version: ofDrawing.current.version };
    const alone = await ai.ask('restore', { job, id: 'drw_1', ...earlier });
    expect(alone).toMatchObject({ title: 'Hàng đợi', drawings: ['drw_1'] });
    expect(await drawn()).toEqual({ elements: [1] });
    const stale = { ...earlier, version: '2026-01-01T00:00:00.000Z' };
    await expect(ai.ask('restore', { job, id: 'drw_1', ...stale })).rejects.toThrow('changed');

    await undo(answer.job);
    expect(await drawn()).toEqual({ elements: [2] });
    expect(await page()).not.toContain('drawing:drw_1');
  });
});

describe('earlier values', () => {
  it('have the names that get_history uses, and undoing takes them back', async () => {
    await program.ask('PATCH', '/concepts/cpt_kafka', { title: 'Mới', priority: 'high' });
    const { changes, version } = await ai.ask('get_history', { id: 'cpt_kafka' });
    const { revision, before } = changes[0];
    expect(before).toMatchObject({ title: 'Hàng đợi', priority: 'medium' });
    const earlier = { id: 'cpt_kafka', revision, version };
    const answer = await ai.ask('restore', { job, ...earlier, fields: ['title'] });
    expect(answer).toMatchObject({ type: 'concept', id: 'cpt_kafka', missing: [] });
    const read = () => program.ask('GET', '/concepts/cpt_kafka');
    expect(await read()).toMatchObject({ title: 'Hàng đợi', priority: 'high' });
    await undo(answer.job);
    expect(await read()).toMatchObject({ title: 'Mới', priority: 'high' });
  });

  it('can be the status, and the two ends of a line', async () => {
    await program.store([
      concept('cpt_redis', { status: 'solid' }),
      connection('rel_1', 'cpt_redis', 'cpt_kafka'),
    ]);
    for (const [id, fields] of [
      ['cpt_redis', ['status']],
      ['rel_1', ['sourceId', 'targetId']],
    ] as const) {
      const { changes, version } = await ai.ask('get_history', { id });
      await ai.ask('restore', { job, id, revision: changes[0].revision, version, fields });
    }
    expect(await program.ask('GET', '/concepts/cpt_redis')).toMatchObject({
      status: 'new',
      lines: [{ reads: 'Hàng đợi rlt_uses cpt_redis' }],
    });
  });
});

it('nothing is restored over what the user has written since the AI has looked', async () => {
  const change = { title: 'Hàng đợi 2', priority: 'low' };
  await program.ask('PATCH', '/concepts/cpt_kafka', change);
  await program.store([text('doc_kafka', 'Lần hai')]);
  await program.store([text('doc_kafka', 'Lần ba')]);
  const ofConcept = await ai.ask('get_history', { id: 'cpt_kafka' });
  const { changes, versions } = ofConcept;
  const wanted = [
    { id: 'cpt_kafka', revision: versions.earlier[0].revision, version: versions.current.version },
    {
      id: 'cpt_kafka',
      revision: changes[0].revision,
      version: ofConcept.version,
      fields: ['priority'],
    },
  ];
  await program.ask('PATCH', '/concepts/cpt_kafka', { title: 'Của tôi, vừa viết 🙂' });
  await program.store([text('doc_kafka', 'Lần ba, và một đoạn mới')]);
  const read = () => ai.ask('fetch', { id: 'cpt_kafka' });
  const before = await read();
  for (const { version, ...input } of wanted) {
    await expect(ai.ask('restore', { job, ...input, version })).rejects.toThrow('changed since');
    await expect(ai.ask('restore', { job, ...input })).rejects.toThrow('version: is needed');
  }
  expect(await read()).toEqual(before);
});

it('a text without an owner comes back, and undoing takes it away again', async () => {
  await program.store([text('doc_cpt_lost', 'Bị lạc 🧭')]);
  const { withoutOwner } = await ai.ask('list_trash', { withoutOwner: true });
  expect(withoutOwner).toMatchObject([{ id: 'doc_cpt_lost' }]);
  const answer = await ai.ask('restore', { job, id: 'doc_cpt_lost' });
  expect(answer).toMatchObject({ type: 'concept', title: 'Restored text' });
  expect((await ai.ask('fetch', { id: answer.id })).text).toContain('Bị lạc 🧭');
  expect((await undo(answer.job)).stays).toEqual([]);
  await expect(ai.ask('fetch', { id: answer.id })).rejects.toThrow(answer.id);
});

it('says what is missing when an AI asks for too little or too much', async () => {
  await deleteKafka();
  const [{ entry }] = (await inTrash()) as [Item];
  const wrong: [object, RegExp][] = [
    [{}, /what to restore/],
    [{ entry, id: 'cpt_kafka' }, /as a whole/],
    [{ entry, revision: 0 }, /as a whole/],
    [{ revision: 3 }, /what to restore/],
    [{ id: 'cpt_redis' }, /get_history has it.*`entry`/],
    [{ id: 'cpt_kafka' }, /get_history has it.*`entry`/],
    [{ id: 'cpt_redis', fields: ['title'] }, /get_history has it/],
    [{ id: 'cpt_redis', revision: 3, version: 'x' }, /none of the earlier versions/],
    [{ entry: 'nonsense' }, /nothing with the id "nonsense"/],
  ];
  for (const [input, message] of wrong)
    await expect(ai.ask('restore', { job, ...input }), JSON.stringify(input)).rejects.toThrow(
      message,
    );
});
