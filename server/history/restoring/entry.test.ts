import { beforeEach, describe, expect, it } from 'vitest';
import type { TrashPage } from '@/contract';
import { startProgram, type Program } from '../../testing/program';
import { concept, connection, kind, removal, result, text, topic } from '../../testing/records';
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
    concept('cpt_kafka', {
      title: NAME,
      documentId: 'doc_kafka',
      topicIds: ['top_data'],
      lastResult: 'partly',
      practicedAt: '2026-01-02T03:04:05.678Z',
      practiceCount: 1,
    }),
    concept('cpt_redis', { topicIds: ['top_data'] }),
    connection('rel_1', 'cpt_kafka', 'cpt_redis'),
    result('res_1', 'cpt_kafka'),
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
        { type: 'line', id: 'rel_1' },
        { type: 'result', id: 'res_1' },
      ]),
      changed: [],
      stays: [],
      unlinked: [],
    });
    expect(withoutVersions(await program.ask('GET', '/concepts/cpt_kafka'))).toEqual(before);
    expect(await program.ask('GET', '/documents/cpt_kafka?format=text')).toMatchObject({
      text: 'Phân vùng 🙂 <b>\n```',
    });
    expect((await list()).total).toBe(0);
  });

  it('that is only a line comes back for nobody but the user', async () => {
    await writeAll();
    await removeConnection('rel_1');
    await remove('/concepts/cpt_kafka');
    const [lineStep, conceptStep] = await entries();
    await restore(conceptStep!);
    expect(await restore(lineStep!)).toMatchObject({
      error: { code: 'refused', message: expect.stringContaining('Only the user') },
    });
  });

  it('that needs another one says so, and gets the rest when it is restored again', async () => {
    await writeAll();
    await remove('/concepts/cpt_kafka');
    await remove('/concepts/cpt_redis');
    const [kafka, redis] = await entries();
    expect(await restore(kafka!)).toMatchObject({
      restored: expect.arrayContaining([{ type: 'concept', id: 'cpt_kafka' }]),
      stays: [
        {
          type: 'line',
          id: 'rel_1',
          because: 'needs',
          needs: [{ type: 'concept', id: 'cpt_redis' }],
        },
      ],
    });
    await restore(redis!);
    expect(await restore(kafka!)).toMatchObject({
      restored: [{ type: 'line', id: 'rel_1' }],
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
    await remove('/topics/top_data');
    await program.store([
      topic('top_new'),
      concept('cpt_redis', { title: 'Mới', topicIds: ['top_new'] }),
    ]);
    const [step] = await entries();
    await restore(step!);
    const { title, topicIds } = await program.ask<{ title: string; topicIds: string[] }>(
      'GET',
      '/concepts/cpt_redis',
    );
    expect(title).toBe('Mới');
    expect(topicIds.toSorted()).toEqual(['top_data', 'top_new']);
  });

  it('is refused when the same exists again, or when nothing is there any more', async () => {
    await writeAll();
    await program.store([removal('practiceResults', 'res_1', 'before')]);
    await remove('/concepts/cpt_kafka');
    const [step] = await entries();
    await program.store([concept('cpt_kafka'), connection('rel_2', 'cpt_kafka', 'cpt_redis')]);
    expect(await restore(step!)).toMatchObject({
      error: { code: 'inconsistent', message: expect.stringContaining('created again') },
    });
    await program.store([removal('relationships', 'rel_2', 'later')]);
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

it('practice comes back together with its concept, and never alone', async () => {
  await writeAll();
  await program.store([removal('practiceResults', 'res_1', 's')]);
  expect(await restore('s')).toMatchObject({ error: { code: 'forbidden' } });

  await program.store([result('res_2', 'cpt_redis'), concept('cpt_other')]);
  await program.store([
    removal('practiceResults', 'res_2', 't'),
    removal('concepts', 'cpt_other', 't'),
  ]);
  expect(await restore('t')).toMatchObject({
    restored: [{ type: 'concept', id: 'cpt_other' }],
    stays: [{ type: 'result', id: 'res_2', because: 'practice' }],
  });
});

it('an entry that is too large for the server is left to the app', async () => {
  const many = Array.from({ length: 501 }, (_, index) => `cpt_${index}`);
  await program.store(many.map((id) => concept(id)));
  await program.store(many.map((id) => removal('concepts', id, 'all')));
  expect(await restore('all')).toMatchObject({ error: { code: 'too_large' } });
});
