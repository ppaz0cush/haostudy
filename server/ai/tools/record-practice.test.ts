import { beforeEach, expect, it } from 'vitest';
import { startWriter, type Writer } from '../../testing/ai-writer';
import { startProgram, type Program } from '../../testing/program';
import { concept } from '../../testing/records';

interface Result {
  id: string;
  rating: string;
  practicedAt: string;
  previousRating: string | null;
}

let program: Program;
let ai: Writer;
beforeEach(async () => {
  program = await startProgram();
  ai = await startWriter();
  await program.store([concept('cpt_lock', { title: 'Khoá 🔒' })]);
});

const record = (...results: object[]) =>
  ai.use<{ recorded: Result[] }>('record_practice', { results });
const known = async () => {
  const { result, practicedAt, practiceCount } = await program.ask<Record<string, unknown>>(
    'GET',
    '/concepts/cpt_lock',
  );
  return { result, practicedAt, practiceCount };
};
const conceptId = 'cpt_lock';
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

it('a result and its date are corrected, and the concept says so', async () => {
  const [earlier] = (await record({ conceptId, rating: 'no', practicedAt: daysAgo(9) })).recorded;
  const [last] = (await record({ conceptId, rating: 'good' })).recorded;
  expect(last).toMatchObject({ previousRating: 'no' });

  const at = daysAgo(2);
  const answer = await record({ id: last!.id, rating: 'partly', practicedAt: at });
  expect(answer.recorded).toMatchObject([{ id: last!.id, rating: 'partly', practicedAt: at }]);
  expect(await known()).toEqual({ result: 'partly', practicedAt: at, practiceCount: 2 });

  const wrong: [object, string][] = [
    [{ id: earlier!.id, rating: 'good' }, 'Only the last result'],
    [
      { id: last!.id, practicedAt: daysAgo(-1) },
      'results.0.practicedAt: must not be in the future',
    ],
    [{ id: last!.id, practicedAt: daysAgo(10) }, 'results.0.practicedAt: has to be later'],
    [{ rating: 'good' }, 'results.0.conceptId'],
    [{ id: last!.id, conceptId, rating: 'good' }, 'conceptId: only for a new one'],
  ];
  for (const [given, message] of wrong) expect((await record(given)).error).toContain(message);
  expect(await known()).toEqual({ result: 'partly', practicedAt: at, practiceCount: 2 });
});

it('a result is taken back as if it had never been, and comes back with the job or from the trash', async () => {
  await record({ conceptId, rating: 'no', practicedAt: daysAgo(9) });
  const [wrong] = (await record({ conceptId, rating: 'good', practicedAt: daysAgo(5) })).recorded;
  await record({ conceptId, rating: 'partly', practicedAt: daysAgo(1) });
  const before = await program.ask('GET', `/concepts/${conceptId}/results`);
  const ratings = async () =>
    (await program.ask<{ items: Result[] }>('GET', `/concepts/${conceptId}/results`)).items.map(
      ({ rating, previousRating }) => `${previousRating} → ${rating}`,
    );

  const { job } = await ai.use('delete_records', {
    job: 'Wrong key',
    records: [{ type: 'result', id: wrong!.id }],
  });
  expect(await ratings()).toEqual(['no → partly', 'null → no']);
  expect(await known()).toMatchObject({ result: 'partly', practiceCount: 2 });
  await ai.use('undo_ai_job', { job });
  expect(await program.ask('GET', `/concepts/${conceptId}/results`)).toMatchObject({
    total: 3,
    items: (before as unknown as { items: Result[] }).items.map(({ rating, previousRating }) => ({
      rating,
      previousRating,
    })),
  });

  // A result alone is no entry of the trash, but it can be in one.
  const topic = await program.create('/topics', { name: 'Khoá' });
  const both = [
    { type: 'result', id: wrong!.id },
    { type: 'topic', id: topic },
  ];
  await ai.use('delete_records', { job: 'Once more', records: both });
  expect(await known()).toMatchObject({ practiceCount: 2 });
  const { entries } = await program.ask<{ entries: { step: string }[] }>(
    'GET',
    `/workspaces/${program.workspaceId}/trash`,
  );
  const restored = await ai.use('restore', { entry: entries[0]!.step });
  expect(restored).toMatchObject({ restored: { result: 1, topic: 1 }, stays: [] });
  expect(await known()).toMatchObject({ result: 'partly', practiceCount: 3 });
});
