import { beforeEach, describe, expect, it } from 'vitest';
import type { TrashPage } from '@/contract';
import { startProgram, type Program } from '../../testing/program';
import {
  attempt,
  board,
  concept,
  connection,
  kind,
  place,
  question,
  removal,
  review,
  text,
  topic,
} from '../../testing/records';
import type { RestoredEntry } from './schema';

let program: Program;
beforeEach(async () => {
  program = await startProgram();
});

const NAME = 'Hàng đợi 📨 `Kafka`';

/** Two concepts with everything that can belong to them. */
async function writeAll() {
  await program.store([
    kind('rlt_uses'),
    topic('top_data'),
    text('doc_kafka', 'Phân vùng 🙂 <b>\n```'),
    concept('cpt_kafka', { title: NAME, documentId: 'doc_kafka', topicIds: ['top_data'] }),
    concept('cpt_redis', { topicIds: ['top_data'] }),
    connection('rel_1', 'cpt_kafka', 'cpt_redis'),
    board('brd_1'),
    place('nod_1', 'brd_1', 'cpt_kafka'),
    question('qst_1', { conceptIds: ['cpt_redis', 'cpt_kafka'] }),
  ]);
}

const remove = async (path: string) => {
  const answer = await program.ask('DELETE', path);
  if (answer.error) throw new Error(answer.error.message);
};
/** The user takes away a line. */
const removeConnection = (id: string) =>
  program.store([removal('relationships', id, crypto.randomUUID())]);
const list = () => program.ask<TrashPage>('GET', `/workspaces/${program.workspaceId}/trash`);
/** The entries, the first deletion first. */
const entries = async () => (await list()).entries.map(({ step }) => step).toReversed();
const restore = (step: string, headers?: Record<string, string>) =>
  program.ask<RestoredEntry>('POST', `/trash/${step}/restore`, undefined, headers);

const withoutVersions = (answer: object): unknown =>
  JSON.parse(JSON.stringify(answer), (name, value: unknown) =>
    name === 'version' ? undefined : value,
  );

describe('an entry of the trash', () => {
  it('comes back with everything that belonged to it', async () => {
    await writeAll();
    const before = withoutVersions(await program.ask('GET', '/concepts/cpt_kafka'));
    await remove('/concepts/cpt_kafka');
    const [step] = await entries();

    const answer = await restore(step!);
    expect(answer.restored).toHaveLength(3);
    expect(answer).toMatchObject({
      restored: expect.arrayContaining([
        { type: 'concept', id: 'cpt_kafka' },
        { type: 'connection', id: 'rel_1' },
        { type: 'node', id: 'nod_1' },
      ]),
      changed: [{ type: 'question', id: 'qst_1' }],
      stays: [],
      unlinked: [],
    });
    expect(withoutVersions(await program.ask('GET', '/concepts/cpt_kafka'))).toEqual(before);
    expect(await program.ask('GET', '/documents/cpt_kafka?format=text')).toMatchObject({
      text: 'Phân vùng 🙂 <b>\n```',
    });
    expect(await program.ask('GET', '/questions/qst_1')).toMatchObject({
      concepts: [{ id: 'cpt_redis' }, { id: 'cpt_kafka' }],
    });
    expect((await list()).total).toBe(0);
  });

  it('that needs another one says so, and gets the rest when it is restored again', async () => {
    await writeAll();
    await removeConnection('rel_1');
    await remove('/concepts/cpt_kafka');
    const [connectionStep, conceptStep] = await entries();

    expect(await restore(connectionStep!)).toMatchObject({
      error: { code: 'inconsistent', message: expect.stringContaining('concept "cpt_kafka"') },
    });
    await restore(conceptStep!);
    expect(await restore(connectionStep!)).toMatchObject({
      restored: [{ type: 'connection', id: 'rel_1' }],
    });

    await remove('/concepts/cpt_kafka');
    await remove('/concepts/cpt_redis');
    const [kafka, redis] = await entries();
    expect(await restore(kafka!)).toMatchObject({
      restored: expect.arrayContaining([{ type: 'concept', id: 'cpt_kafka' }]),
      stays: [
        {
          type: 'connection',
          id: 'rel_1',
          because: 'needs',
          needs: [{ type: 'concept', id: 'cpt_redis' }],
        },
      ],
    });
    await restore(redis!);
    expect(await restore(kafka!)).toMatchObject({
      restored: [{ type: 'connection', id: 'rel_1' }],
      stays: [],
    });
  });

  it('comes back without what was deleted for good or later, and says what is missing', async () => {
    await writeAll();
    await remove('/concepts/cpt_kafka');
    await remove('/topics/top_data');
    const [step] = await entries();
    expect(await restore(step!)).toMatchObject({
      unlinked: [{ type: 'concept', id: 'cpt_kafka', missing: ['top_data'] }],
    });
    expect(await program.ask('GET', '/concepts/cpt_kafka')).toMatchObject({ topics: [] });
  });

  it('keeps what the user has changed since', async () => {
    await writeAll();
    await remove('/concepts/cpt_kafka');
    await program.store([
      concept('cpt_new'),
      question('qst_1', { title: 'Mới', conceptIds: ['cpt_new', 'cpt_redis'] }),
    ]);
    const [step] = await entries();
    await restore(step!);
    const { title, concepts } = await program.ask<{ title: string; concepts: { id: string }[] }>(
      'GET',
      '/questions/qst_1',
    );
    expect(title).toBe('Mới');
    expect(concepts.map(({ id }) => id).toSorted()).toEqual(['cpt_kafka', 'cpt_new', 'cpt_redis']);
  });

  it('is refused when the same exists again, or when nothing is there any more', async () => {
    await writeAll();
    await removeConnection('rel_1');
    await program.store([connection('rel_2', 'cpt_kafka', 'cpt_redis')]);
    const [step] = await entries();
    expect(await restore(step!)).toMatchObject({
      error: { code: 'inconsistent', message: expect.stringContaining('created again') },
    });
    await removeConnection('rel_2');
    await restore(step!);
    for (const gone of [step!, 'nonsense'])
      expect(await restore(gone)).toMatchObject({ error: { code: 'not_found' } });
  });

  it('is restored once when the answer got lost, and can be deleted and restored again', async () => {
    await writeAll();
    await remove('/concepts/cpt_kafka');
    const [step] = await entries();
    const key = { 'Idempotency-Key': 'restore-kafka' };
    const answer = await restore(step!, key);
    expect(await restore(step!, key)).toEqual(answer);
    await remove('/concepts/cpt_kafka');
    const [again] = await entries();
    expect(again).not.toBe(step);
    expect(await restore(again!)).toMatchObject({ restored: { length: 3 } });
  });
});

describe('practice', () => {
  const withPractice = () =>
    program.store([
      question('qst_1', { reviewCount: 1, lastReviewedAt: '2026-01-03T00:00:00.000Z' }),
      review('rev_1', 'qst_1'),
      text('doc_atm', 'Bài làm của tôi'),
      attempt('atm_1', { questionId: 'qst_1', documentId: 'doc_atm', reviewId: 'rev_1' }),
    ]);

  it('comes back together with its question', async () => {
    await withPractice();
    await remove('/questions/qst_1');
    const [step] = await entries();
    expect(await restore(step!)).toMatchObject({ restored: { length: 3 }, stays: [] });
    expect(await program.ask('GET', '/questions/qst_1')).toMatchObject({ reviewCount: 1 });
  });

  it('does not come back alone', async () => {
    await withPractice();
    await program.store([removal('attempts', 'atm_1', 's')]);
    expect(await restore('s')).toMatchObject({ error: { code: 'forbidden' } });
    expect((await list()).total).toBe(1);
  });

  it('stays in the trash when it was deleted at the same moment as something else', async () => {
    await withPractice();
    await program.store([concept('cpt_1')]);
    await program.store([removal('attempts', 'atm_1', 's'), removal('concepts', 'cpt_1', 's')]);
    expect(await restore('s')).toMatchObject({
      restored: [{ type: 'concept', id: 'cpt_1' }],
      stays: [{ type: 'attempt', id: 'atm_1', because: 'practice' }],
    });
    expect(await restore('s')).toMatchObject({ error: { code: 'forbidden' } });
  });
});

it('an entry that is too large for the server is left to the app', async () => {
  const many = Array.from({ length: 501 }, (_, index) => `cpt_${index}`);
  await program.store(many.map((id) => concept(id)));
  await program.store(many.map((id) => removal('concepts', id, 'all')));
  expect(await restore('all')).toMatchObject({ error: { code: 'too_large' } });
});
