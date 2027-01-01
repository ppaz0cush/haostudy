import { beforeEach, describe, expect, it } from 'vitest';
import { startWriter, type Writer } from '../../testing/ai-writer';
import { startProgram, type Program } from '../../testing/program';
import { concept, removal } from '../../testing/records';

interface Saved {
  lines: { id: string; version: string; reads: string; isNew: boolean; url: string }[];
  notes?: string[];
}
interface Line {
  id: string;
  version: string;
  reads: string;
  note: string;
  kindId: string;
}
interface Undone {
  stays: { type: string; stays: { because: string } }[];
  job: { state: string };
}

let program: Program;
let ai: Writer;
let uses: string;
beforeEach(async () => {
  program = await startProgram();
  ai = await startWriter();
  uses = await program.create('/line-kinds', { name: 'uses', inverseName: 'used by' });
  await program.store([
    concept('cpt_kafka', { title: 'Kafka' }),
    concept('cpt_disk', { title: 'Ổ đĩa 💾' }),
    concept('cpt_page', { title: 'Page cache' }),
  ]);
});

const save = (...lines: object[]) => ai.use<Saved>('save_lines', { lines });
const line = (sourceId: string, targetId: string, more: object = {}) => ({
  sourceId,
  targetId,
  kindId: 'uses',
  ...more,
});
const stored = async () => (await program.ask<{ items: Line[] }>('GET', '/lines')).items;
/** What they say and their notes, in the order of the alphabet. */
const sentences = async () =>
  (await stored()).map(({ reads, note }) => [reads, note].filter(Boolean).join(' | ')).toSorted();
const remove = (...records: object[]) => ai.use('delete_records', { records });
const undo = (job: string) => ai.use<Undone>('undo_ai_job', { job });

describe('lines', () => {
  it('are made with the name of their kind, all of them in one step', async () => {
    const answer = await save(
      line('cpt_kafka', 'cpt_disk', { note: '- tuần tự\n- **nhanh** 🚀' }),
      line('cpt_kafka', 'cpt_page', { kindId: uses, label: 'sống nhờ' }),
      { sourceId: 'cpt_page', targetId: 'cpt_disk' },
    );
    expect(answer.lines).toMatchObject([
      {
        reads: 'Kafka uses Ổ đĩa 💾',
        isNew: true,
        url: 'http://localhost/tech/concepts/cpt_kafka',
      },
      { reads: 'Kafka sống nhờ Page cache', isNew: true },
      { reads: 'Page cache related to Ổ đĩa 💾', isNew: true },
    ]);
    expect(await ai.steps()).toBe(1);
    expect(await sentences()).toEqual([
      'Kafka sống nhờ Page cache',
      'Kafka uses Ổ đĩa 💾 | - tuần tự\n- **nhanh** 🚀',
      'Page cache related to Ổ đĩa 💾',
    ]);
  });

  it('are not made twice, and what he has written on one is not replaced', async () => {
    const [first] = (await save(line('cpt_kafka', 'cpt_disk', { note: 'Của tôi' }))).lines;
    const again = await save(line('cpt_kafka', 'cpt_disk', { label: 'writes to', note: 'Other' }));
    expect(again.lines).toMatchObject([{ id: first!.id, isNew: false }]);
    expect(again.notes).toEqual([expect.stringContaining('were not replaced')]);
    expect(await sentences()).toEqual(['Kafka writes to Ổ đĩa 💾 | Của tôi']);

    const blind = await save({ id: first!.id, note: 'Other' });
    expect(blind.error).toContain('send the `version`');
    const { version } = again.lines[0]!;
    await program.ask('PATCH', `/lines/${first!.id}`, { note: 'Vừa viết thêm' });
    expect((await save({ id: first!.id, version, note: 'Other' })).error).toContain('changed');
    expect(await sentences()).toEqual(['Kafka writes to Ổ đĩa 💾 | Vừa viết thêm']);
  });

  it('are changed, and two that say the same then are one', async () => {
    const { lines } = await save(
      line('cpt_kafka', 'cpt_disk'),
      line('cpt_disk', 'cpt_kafka', { note: 'Giữ lại' }),
    );
    const turned = await save({ id: lines[1]!.id, reverse: true });
    expect(turned.lines).toMatchObject([{ id: lines[0]!.id, reads: 'Kafka uses Ổ đĩa 💾' }]);
    expect(turned.notes).toEqual([expect.stringContaining('both are one now')]);
    expect(await sentences()).toEqual(['Kafka uses Ổ đĩa 💾 | Giữ lại']);
    await save({ id: lines[0]!.id, kindId: 'related to' });
    expect(await sentences()).toEqual(['Kafka related to Ổ đĩa 💾 | Giữ lại']);
  });

  it('are all refused when one cannot be, with what to do instead', async () => {
    const right = line('cpt_kafka', 'cpt_disk');
    const wrong: [object, string][] = [
      [line('cpt_kafka', 'cpt_kafka'), 'lines.1.targetId: a concept has no line to itself'],
      [line('cpt_kafka', 'cpt_no'), 'lines.1.targetId: there is no concept "cpt_no"'],
      [line('cpt_kafka', 'cpt_page', { kindId: 'eats' }), '"uses", from the other side "used by"'],
      [{ targetId: 'cpt_page' }, 'lines.1.sourceId'],
      [{ id: 'rel_no', label: 'x' }, 'lines.1: There is no line "rel_no"'],
    ];
    for (const [given, message] of wrong) {
      expect((await save(right, given)).error).toContain(message);
    }
    expect(await stored()).toEqual([]);
  });

  it('about questions are only in Tech', async () => {
    const life = await program.startLife();
    await life.store([concept('cpt_a'), concept('cpt_b')]);
    const answer = await ai.use('save_lines', {
      workspace: 'life',
      lines: [line('cpt_a', 'cpt_b', { kindId: 'asks about' })],
    });
    expect(answer.error).toContain('Questions belong in Tech');
  });
});

describe('the whole job is taken back', () => {
  /** One is new, one changed, and one deleted. */
  const work = async () => {
    const connect = (from: string, to: string, note: string) =>
      program.create('/lines', { ...line(from, to), note });
    const changed = await connect('cpt_kafka', 'cpt_disk', 'Ghi chú 1');
    const deleted = await connect('cpt_page', 'cpt_disk', 'Ghi chú 2');
    const before = await stored();
    const { version } = before.find(({ id }) => id === changed)!;
    await save({ id: changed, version, label: 'stores in', note: 'Của AI', reverse: true });
    await remove({ type: 'line', id: deleted });
    const { job } = await save(line('cpt_kafka', 'cpt_page'));
    expect(await sentences()).toEqual([
      'Kafka uses Page cache',
      'Ổ đĩa 💾 stores in Kafka | Của AI',
    ]);
    return job;
  };
  const BEFORE = ['Kafka uses Ổ đĩa 💾 | Ghi chú 1', 'Page cache uses Ổ đĩa 💾 | Ghi chú 2'];

  it('with every line as it was', async () => {
    const job = await work();
    expect(await undo(job)).toMatchObject({ stays: [], job: { state: 'undone' } });
    expect(await sentences()).toEqual(BEFORE);
    await ai.use('undo_ai_job', { job, bringBack: true });
    expect(await sentences()).toEqual([
      'Kafka uses Page cache',
      'Ổ đĩa 💾 stores in Kafka | Của AI',
    ]);
  });

  it('also when one of the concepts is gone: its lines come back with it', async () => {
    const job = await work();
    // He deletes it in the app, which takes its line along.
    const gone = (await stored()).find(({ reads }) => reads.includes('stores in'))!;
    await program.store([
      removal('relationships', gone.id, 'his'),
      removal('concepts', 'cpt_disk', 'his'),
    ]);
    const { stays, job: after } = await undo(job);
    expect(after.state).toBe('partly_undone');
    expect(stays.map(({ type, stays: { because } }) => `${type} ${because}`)).toEqual([
      'line deleted',
      'line deleted',
    ]);
    expect(await sentences()).toEqual([]);

    await program.ask('POST', '/trash/his/restore');
    expect(await undo(job)).toMatchObject({ stays: [], job: { state: 'undone' } });
    expect(await sentences()).toEqual(BEFORE);
  });
});

it('a kind is the same in Tech and Life, also when it is deleted and the job is undone', async () => {
  const life = await program.startLife();
  await life.store([concept('cpt_tax', { title: 'Thuế' }), concept('cpt_home', { title: 'Nhà' })]);
  const inLife = async () =>
    (await life.ask<{ items: Line[] }>('GET', '/lines')).items.map(({ reads }) => reads);
  const kind = await ai.use<{ id: string }>('save_line_kind', { name: 'pays for', color: 'teal' });
  await life.create('/lines', { sourceId: 'cpt_tax', targetId: 'cpt_home', kindId: 'pays for' });
  await save(line('cpt_kafka', 'cpt_disk', { kindId: 'pays for' }));
  expect((await ai.use('save_line_kind', { name: 'PAYS for' })).error).toContain(kind.id);

  const change = { job: 'Tidy up', records: [{ type: 'kind of line', id: kind.id }] };
  const { job } = await ai.use('delete_records', change);
  expect(await sentences()).toEqual(['Kafka related to Ổ đĩa 💾']);
  expect(await inLife()).toEqual(['Thuế related to Nhà']);
  await undo(job);
  expect(await sentences()).toEqual(['Kafka pays for Ổ đĩa 💾']);
  expect(await inLife()).toEqual(['Thuế pays for Nhà']);
  const related = { type: 'kind of line', id: 'rlt_related' };
  expect((await remove(related)).error).toContain('has to exist');
});
