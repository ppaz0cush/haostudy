import { env } from 'cloudflare:workers';
import { beforeEach, expect, it } from 'vitest';
import type { UndoProgress } from '@/contract';
import { startWriter, type Writer } from '../testing/ai-writer';
import { storePicture } from '../testing/pictures';
import { startProgram, type Program } from '../testing/program';
import { concept, drawing, text } from '../testing/records';

let program: Program;
let ai: Writer;
beforeEach(async () => {
  program = await startProgram();
  ai = await startWriter();
  await program.store([
    concept('cpt_a', { title: 'Kafka', documentId: 'doc_a' }),
    text('doc_a', 'Chữ của tôi 🙂'),
  ]);
});

const draw = (job: string, input: object) =>
  ai.use<{ id: string; job: string; version: string }>('save_drawing', { job, ...input });
const undo = (job: string, bringBack = false) =>
  ai.use<UndoProgress & { stayCount: number }>('undo_ai_job', { job, bringBack });
const blocks = () =>
  env.DB.prepare("SELECT blocks FROM documents WHERE id = 'doc_a'").first<string>('blocks');
const stored = (id: string) =>
  env.DB.prepare('SELECT content, preview FROM drawings WHERE id = ?1').bind(id).first();

const kindsIn = async (job: string) => {
  const { items } = await ai.use<{ items: { type: string }[] }>('list_ai_activity', { job });
  return items.map(({ type }) => type);
};

const ELEMENTS = [
  { id: 'a', kind: 'box', words: 'Người đọc' },
  { id: 'b', kind: 'box', words: 'B' },
  { id: 'ab', kind: 'arrow', from: 'a', to: 'b', words: 'đọc 📖' },
];

it('takes back what an AI has drawn, and brings it back, never with the picture from before', async () => {
  const before = await blocks();
  const { id, version, job: made } = await draw('Draw', { into: 'cpt_a', elements: ELEMENTS });
  const [first, shown] = [await stored(id), await blocks()];
  await storePicture(program, id);
  const elements = [{ id: 'a', words: 'Mới' }];
  const { job: changed } = await draw('Change', { id, version, elements });
  const second = await stored(id);
  expect(second).not.toEqual(first);
  // The picture from before is gone, and that is nothing that he has to know.
  expect(await kindsIn(changed)).toEqual(['drawing']);

  await storePicture(program, id);
  await undo(changed);
  expect(await stored(id)).toEqual(first);
  await storePicture(program, id);
  await undo(changed, true);
  expect(await stored(id)).toEqual(second);

  await undo(changed);
  await undo(made);
  expect(await blocks()).toBe(before);
  await undo(made, true);
  expect([await blocks(), await stored(id)]).toEqual([shown, first]);
});

it('leaves a drawing in its text when the user has drawn in it since, and says so', async () => {
  const { id, job } = await draw('Draw', { into: 'cpt_a', elements: ELEMENTS });
  await program.store([drawing(id, '{"by":"user"}')]);
  expect(await undo(job)).toMatchObject({ left: 0, stayCount: 1 });
  expect(await stored(id)).toMatchObject({ content: '{"by":"user"}' });
  expect(await blocks()).toContain(id);
});
