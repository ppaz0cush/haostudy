import { beforeEach, expect, it } from 'vitest';
import { startWriter, type Writer } from '../../testing/ai-writer';
import { startProgram, type Program } from '../../testing/program';

interface Deleted {
  deleted: Record<string, number>;
  changed: Record<string, number>;
  note: string;
  url: string;
}

let program: Program;
let ai: Writer;
beforeEach(async () => {
  program = await startProgram();
  ai = await startWriter();
});

const remove = (...records: [type: string, id: string][]) =>
  ai.use<Deleted>('delete_records', { records: records.map(([type, id]) => ({ type, id })) });
const exists = async (path: string) => !(await program.ask('GET', path)).error;

it('deletes things of every kind in one step, and says what went with them', async () => {
  const topic = await program.create('/topics', { name: 'Kafka' });
  const field = await program.create('/fields', {
    name: 'Level',
    holds: 'choices',
    choices: [{ name: 'hard' }],
  });
  const folder = await program.create('/folders', { name: 'Java' });
  await program.create('/folders', { name: 'Luồng', parentId: folder });
  await program.create('/table-views', { name: 'All', folderId: folder });
  const a = await program.create('/concepts', { title: 'A', topicIds: [topic] });
  const b = await program.create('/concepts', {
    title: 'B',
    topicIds: [topic],
    fields: [{ field, value: ['hard'] }],
  });
  await program.connect(a, b);

  const answer = await remove(
    ['concept', a],
    ['topic', topic],
    ['field', field],
    ['folder', folder],
  );
  expect(answer).toMatchObject({
    deleted: { concept: 1, topic: 1, field: 1, choice: 1, folder: 2, 'table view': 1, line: 1 },
    changed: { concept: 1 },
    url: 'http://localhost/tech/trash',
  });
  expect(await ai.steps()).toBe(1);
  expect(await exists(`/concepts/${a}`)).toBe(false);
  expect(await program.ask('GET', `/concepts/${b}`)).toMatchObject({ topicIds: [], fields: [] });
});

it('deletes nothing when one of them cannot be deleted', async () => {
  const id = await program.create('/concepts', { title: 'A' });
  expect((await remove(['concept', id], ['topic', 'top_no'])).error).toContain(
    'records.1: There is no topic "top_no"',
  );
  expect((await remove(['concept', id], ['choice', 'cho_question'])).error).toContain(
    'the app itself needs it',
  );
  expect((await remove(['concept', id], ['drawing', 'drw_1'])).error).toContain('edit_text');
  expect((await remove(['folder', id])).error).toContain('no folder');
  expect(await exists(`/concepts/${id}`)).toBe(true);
});

it('a concept can go together with its line and its result', async () => {
  const a = await program.create('/concepts', { title: 'A' });
  const b = await program.create('/concepts', { title: 'B' });
  const line = await program.connect(a, b);
  const result = await program.create(`/concepts/${a}/results`, { rating: 'no' });
  const answer = await remove(['concept', a], ['line', line], ['result', result]);
  expect(answer.deleted).toEqual({ concept: 1, line: 1, result: 1 });
  expect(await program.ask('GET', `/concepts/${b}`)).toMatchObject({ lines: [] });
});
