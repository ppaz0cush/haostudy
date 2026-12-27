import { beforeEach, describe, expect, it } from 'vitest';
import { startAi } from '../../testing/ai';
import { startProgram, type Program } from '../../testing/program';
import { concept, connection, drawing, kind, text } from '../../testing/records';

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
    concept('cpt_kafka', { title: 'Hàng đợi', documentId: 'doc_kafka', description: 'cũ' }),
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
      restored: { concept: 1, connection: 1 },
      changed: {},
      stays: [],
      unlinked: [],
    });
    expect((await ai.ask('fetch', { id: 'cpt_kafka' })).text).toContain('Phân vùng 🙂');
    expect(await inTrash()).toEqual([]);

    await undo(answer.job);
    await expect(ai.ask('fetch', { id: 'cpt_kafka' })).rejects.toThrow('cpt_kafka');
    const [again] = await inTrash();
    expect(again).toMatchObject({ deleted: { concept: 1, connection: 1 } });
    await ai.ask('restore', { job, entry: again!['entry'] });
    expect((await ai.ask('fetch', { id: 'cpt_kafka' })).text).toContain('Phân vùng 🙂');
  });

  it('comes from two deletions one after the other, whichever the AI begins with', async () => {
    await ai.ask('delete_records', { job, records: [{ type: 'connection', id: 'rel_1' }] });
    await deleteKafka();
    const [last, first] = (await inTrash()).map(({ entry }) => entry);
    await expect(ai.ask('restore', { job, entry: first })).rejects.toThrow(
      /concept "cpt_kafka".*Restore that first/,
    );
    await ai.ask('restore', { job, entry: last });
    expect(await ai.ask('restore', { job, entry: first })).toMatchObject({
      restored: { connection: 1 },
    });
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
    const answer = await ai.ask('restore', {
      job,
      id: 'http://localhost/concepts/cpt_kafka',
      revision,
    });
    expect(answer).toMatchObject({
      id: 'doc_kafka',
      title: 'Hàng đợi',
      url: 'http://localhost/concepts/cpt_kafka',
    });
    const read = async () => (await ai.ask('fetch', { id: 'cpt_kafka' })).text as string;
    expect(await read()).not.toContain('x < 1;');
    await undo(answer.job);
    expect(await read()).toContain('x < 1;');
  });

  it('of a drawing comes back, and undoing takes that back', async () => {
    const [old, now] = ['{"elements":[1]}', '{"elements":[2]}'];
    await program.store([drawing('drw_1', old), text('doc_kafka', 'words', ['drw_1'])]);
    await program.store([drawing('drw_1', now, '2026-05-01T00:00:00.000Z')]);
    const { versions } = await ai.ask('get_history', { id: 'drw_1' });
    const { revision } = versions.earlier[0];
    const answer = await ai.ask('restore', { job, id: 'drw_1', revision });
    const read = () => program.ask('GET', '/drawings/drw_1/content');
    expect(await read()).toEqual({ elements: [1] });
    await undo(answer.job);
    expect(await read()).toEqual({ elements: [2] });
  });
});

describe('earlier values', () => {
  it('have the names that get_history uses, and undoing takes them back', async () => {
    await program.store([kind('rlt_other')]);
    await ai.ask('save_connections', {
      job: 'Đổi',
      connections: [{ id: 'rel_1', kindId: 'rlt_other', label: 'mới' }],
    });
    const { changes } = await ai.ask('get_history', { id: 'rel_1' });
    const { revision, before } = changes[0];
    expect(before).toMatchObject({ kindId: 'rlt_uses', label: '' });
    const answer = await ai.ask('restore', { job, id: 'rel_1', revision, fields: ['kindId'] });
    expect(answer).toMatchObject({ type: 'connection', id: 'rel_1', missing: [] });
    const read = () => program.ask('GET', '/connections/rel_1');
    expect(await read()).toMatchObject({ kindId: 'rlt_uses', label: 'mới' });
    await undo(answer.job);
    expect(await read()).toMatchObject({ kindId: 'rlt_other', label: 'mới' });
  });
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
    [{ id: 'cpt_redis', revision: 3 }, /none of the earlier versions/],
    [{ entry: 'nonsense' }, /nothing with the id "nonsense"/],
  ];
  for (const [input, message] of wrong)
    await expect(ai.ask('restore', { job, ...input }), JSON.stringify(input)).rejects.toThrow(
      message,
    );
});
