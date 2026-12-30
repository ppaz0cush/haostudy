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
  const kindId = await program.create('/connection-kinds', { name: 'causes' });
  const java = await program.create('/subpages', { name: 'Java', of: 'concepts' });
  await program.create('/subpages', { name: 'Luồng', of: 'concepts', parentId: java });
  const a = await program.create('/concepts', { title: 'A', topicIds: [topic] });
  const b = await program.create('/concepts', {
    title: 'B',
    topicIds: [topic],
    subpageIds: [java],
  });
  const c = await program.create('/concepts', { title: 'C' });
  await program.connect(a, b);
  const stays = await program.connect(b, c, kindId);
  await program.makeBoard({ name: 'Board' }, [a, b]);
  const question = await program.create('/questions', { title: 'Why?', conceptIds: [a] });

  const answer = await remove(
    ['concept', a],
    ['topic', topic],
    ['subpage', java],
    ['connection kind', kindId],
  );
  expect(answer).toMatchObject({
    deleted: { concept: 1, topic: 1, subpage: 2, connection: 1, 'connection kind': 1 },
    changed: { concept: 1, question: 1, connection: 1 },
    url: 'http://localhost/main/trash',
  });
  expect(await ai.steps()).toBe(1);
  expect(await exists(`/concepts/${a}`)).toBe(false);
  expect(await program.ask('GET', `/concepts/${b}`)).toMatchObject({
    topicIds: [],
    subpageIds: [],
  });
  expect(await program.ask('GET', `/questions/${question}`)).toMatchObject({ conceptIds: [] });
  expect(await program.ask('GET', `/connections/${stays}`)).toMatchObject({
    reads: 'B related to C',
  });
});

it('deletes nothing when one of them cannot be deleted', async () => {
  const id = await program.create('/concepts', { title: 'A' });
  expect((await remove(['concept', id], ['question', 'qst_no'])).error).toContain(
    'records.1: There is no question "qst_no"',
  );
  expect((await remove(['concept', id], ['connection kind', 'rlt_related'])).error).toContain(
    'has to exist',
  );
  expect((await remove(['concept', id], ['review', 'rev_1'])).error).toContain('records.1.type');
  expect((await remove(['board', id])).error).toContain('no board');
  expect(await exists(`/concepts/${id}`)).toBe(true);
});

it('two things that are connected can go together', async () => {
  const a = await program.create('/concepts', { title: 'A' });
  const b = await program.create('/concepts', { title: 'B' });
  const connection = await program.connect(a, b);
  // Not even the kind of connection is a way around it.
  expect((await remove(['connection', connection])).error).toContain('Only the user');
  const answer = await remove(['concept', a], ['concept', b]);
  expect(answer.deleted).toEqual({ concept: 2, connection: 1 });
});

it('a board goes with what is on it, and its concepts stay', async () => {
  const id = await program.create('/concepts', { title: 'A' });
  const board = await program.makeBoard({ name: 'Bảng 🧩' }, [id]);
  expect((await remove(['board', board])).deleted).toEqual({ board: 1, node: 1 });
  expect(await exists(`/boards/${board}`)).toBe(false);
  expect(await exists(`/concepts/${id}`)).toBe(true);
});
