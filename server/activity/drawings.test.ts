import { env } from 'cloudflare:workers';
import { beforeEach, expect, it } from 'vitest';
import type { RecordChange, UndoProgress } from '@/contract';
import { startWriter, type Writer } from '../testing/ai-writer';
import { changeAs } from '../testing/jobs';
import { storePicture } from '../testing/pictures';
import { startProgram, type Program } from '../testing/program';
import { concept, drawing, text } from '../testing/records';

// AIs could draw until December 2026. What they have drawn then can still be undone.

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

/** Saves these for a job, and takes the picture from before away as a drawing tool did. Returns the id of the job. */
async function draw(title: string, ...records: RecordChange[]): Promise<string> {
  await changeAs({ session: ai.session, job: title }, (copy) => {
    for (const { table, value } of records) copy.put(table, value as never);
    if (copy.get('attachments', 'att_drw_1')) copy.remove('attachments', 'att_drw_1');
  });
  return (await env.DB.prepare('SELECT id FROM ai_jobs WHERE title = ?1')
    .bind(title)
    .first<string>('id'))!;
}
const undo = (job: string, bringBack = false) =>
  ai.use<UndoProgress & { stayCount: number }>('undo_ai_job', { job, bringBack });
const blocks = () =>
  env.DB.prepare("SELECT blocks FROM documents WHERE id = 'doc_a'").first<string>('blocks');
const stored = () => env.DB.prepare('SELECT content, preview FROM drawings').first();

const kindsIn = async (job: string) => {
  const { items } = await ai.use<{ items: { type: string }[] }>('list_ai_activity', { job });
  return items.map(({ type }) => type);
};

const NEW = [drawing('drw_1', '{"words":"đọc 📖"}'), text('doc_a', 'Chữ của tôi 🙂', ['drw_1'])];

it('takes back what an AI has drawn, and brings it back, never with the picture from before', async () => {
  const before = await blocks();
  const made = await draw('Draw', ...NEW);
  const [first, shown] = [await stored(), await blocks()];
  await storePicture(program, 'drw_1');
  const changed = await draw('Change', drawing('drw_1', '{"words":"Mới"}', '2026-05-01T00:00:00Z'));
  const second = await stored();
  expect(second).not.toEqual(first);
  // The picture from before is gone, and that is nothing that he has to know.
  expect(await kindsIn(changed)).toEqual(['drawing']);

  await storePicture(program, 'drw_1');
  await undo(changed);
  expect(await stored()).toEqual(first);
  await storePicture(program, 'drw_1');
  await undo(changed, true);
  expect(await stored()).toEqual(second);

  await undo(changed);
  await undo(made);
  expect(await blocks()).toBe(before);
  await undo(made, true);
  expect([await blocks(), await stored()]).toEqual([shown, first]);
});

it('leaves a drawing in its text when the user has drawn in it since, and says so', async () => {
  const job = await draw('Draw', ...NEW);
  await program.store([drawing('drw_1', '{"by":"user"}')]);
  expect(await undo(job)).toMatchObject({ left: 0, stayCount: 1 });
  expect(await stored()).toMatchObject({ content: '{"by":"user"}' });
  expect(await blocks()).toContain('drw_1');
});
