import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it } from 'vitest';
import type { PurgeRequest, TrashedRecord } from '@/contract';
import {
  board,
  concept,
  connection,
  drawing,
  kind,
  place,
  question,
  removal,
  startSaving,
  text,
} from '../testing/records';
import { startProgram } from '../testing/program';
import { createWorkspace, activateWorkspace, requireWorkspace } from '../workspaces/workspaces';
import { readDelta } from '../workspaces/delta';
import { TEXT_FIELDS } from './deleted';
import { readOwnerless } from './ownerless';
import { deleteForGood } from './purge';
import { readHistory, readVersions } from './records';
import { readEntry, readTrash } from './trash';

const db = env.DB;
let user: Awaited<ReturnType<typeof startSaving>>;

beforeEach(async () => {
  user = await startSaving();
});

const list = async (after?: string) => readTrash(db, await requireWorkspace(db, user.id), after);
const entry = async (step: string) =>
  (JSON.parse(await readEntry(db, user.id, step)) as { records: TrashedRecord[] }).records;
const purge = async (request: Partial<PurgeRequest> = {}) => {
  await deleteForGood(
    db,
    user.id,
    { until: user.revision, keep: [], ...request },
    'Chrome on Windows',
  );
  await user.catchUp();
};
const idsIn = async (table: 'documents' | 'drawings') =>
  (
    await db
      .prepare(`SELECT id FROM ${table} WHERE workspace_id = ?1 ORDER BY id`)
      .bind(user.id)
      .all<{
        id: string;
      }>()
  ).results.map(({ id }) => id);

/** Kafka and Redis with a connection, a board, a question and a text. Kafka is deleted as the app does it. */
async function deleteKafka(step = 'step-kafka') {
  await user.save([
    text('doc_kafka', 'About Kafka'),
    concept('cpt_kafka', { title: 'Kafka', documentId: 'doc_kafka' }),
    concept('cpt_redis', { title: 'Redis' }),
    kind('rlt_uses'),
    connection('rel_1', 'cpt_kafka', 'cpt_redis'),
    board('brd_1'),
    place('nod_1', 'brd_1', 'cpt_kafka'),
    question('qst_1', { conceptIds: ['cpt_redis', 'cpt_kafka'] }),
  ]);
  await user.save([
    { ...question('qst_1', { conceptIds: ['cpt_redis'] }), step },
    removal('boardNodes', 'nod_1', step),
    removal('relationships', 'rel_1', step),
    removal('concepts', 'cpt_kafka', step),
  ]);
}

describe('the trash', () => {
  it('has one entry for everything that was deleted in one step', async () => {
    await deleteKafka();
    expect(await list()).toEqual({
      revision: user.revision,
      total: 1,
      next: null,
      entries: [
        {
          step: 'step-kafka',
          at: expect.any(String) as string,
          actor: 'Chrome on Windows',
          items: [{ table: 'concepts', id: 'cpt_kafka', name: 'Kafka', isBack: false }],
          itemCount: 1,
          deleted: { boardNodes: 1, concepts: 1, relationships: 1 },
          changed: { questions: 1 },
          texts: 1,
        },
      ],
    });
  });

  it('separates two steps that were saved at once, and names connections by their ends', async () => {
    await deleteKafka();
    await user.save([connection('rel_2', 'cpt_redis', 'cpt_redis')]);
    await user.save([
      removal('relationships', 'rel_2', 'step-a'),
      removal('questions', 'qst_1', 'step-b'),
    ]);
    const { entries } = await list();
    expect(entries.map(({ step, items }) => [step, items[0]?.name])).toEqual([
      ['step-b', 'qst_1'],
      ['step-a', 'Redis → Redis'],
      ['step-kafka', 'Kafka'],
    ]);
  });

  it('takes everything that a program deletes at once for one step', async () => {
    await user.save([concept('cpt_1'), concept('cpt_2'), concept('cpt_3')]);
    const batch = await user.save([removal('concepts', 'cpt_1'), removal('concepts', 'cpt_2')], {
      actor: 'key: Copilot',
    });
    const { entries } = await list();
    expect(entries).toMatchObject([
      { step: batch, actor: 'key: Copilot', itemCount: 2, deleted: { concepts: 2 } },
    ]);
  });

  it('shows what is back again, and forgets an entry when all of it is', async () => {
    await deleteKafka();
    await user.save([concept('cpt_kafka', { title: 'Kafka', documentId: 'doc_kafka' })]);
    expect((await list()).entries).toMatchObject([
      { items: [{ name: 'Kafka', isBack: true }], deleted: { boardNodes: 1, relationships: 1 } },
    ]);
    await user.save([
      connection('rel_1', 'cpt_kafka', 'cpt_redis'),
      place('nod_1', 'brd_1', 'cpt_kafka'),
    ]);
    expect((await list()).entries).toEqual([]);
    await expect(entry('step-kafka')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('only knows the latest deletion of something that was deleted twice', async () => {
    await user.save([concept('cpt_1', { title: 'First' })]);
    await user.save([removal('concepts', 'cpt_1', 'step-1')]);
    await user.save([concept('cpt_1', { title: 'Second' })]);
    await user.save([removal('concepts', 'cpt_1', 'step-2')]);
    expect((await list()).entries).toMatchObject([{ step: 'step-2', items: [{ name: 'Second' }] }]);
  });

  it('does not list what was only taken off a board', async () => {
    await user.save([concept('cpt_1'), board('brd_1'), place('nod_1', 'brd_1', 'cpt_1')]);
    await user.save([removal('boardNodes', 'nod_1', 'step-1')]);
    expect((await list()).entries).toEqual([]);
  });

  it('has everything that is needed to bring an entry back', async () => {
    await deleteKafka();
    const records = await entry('step-kafka');
    expect(records.map(({ table, id, kind: what }) => `${what} ${table} ${id}`).toSorted()).toEqual(
      [
        'delete boardNodes nod_1',
        'delete concepts cpt_kafka',
        'delete relationships rel_1',
        'update questions qst_1',
      ],
    );
    expect(records.find(({ id }) => id === 'qst_1')).toMatchObject({
      dataVersion: expect.any(Number) as number,
      value: { conceptIds: ['cpt_redis', 'cpt_kafka'] },
    });
  });

  it('can be read in pages', async () => {
    const ids = Array.from({ length: 130 }, (_, index) => `cpt_${index}`);
    await user.save(ids.map((id) => concept(id)));
    for (let start = 0; start < ids.length; start += 65) {
      await user.save(
        ids.slice(start, start + 65).map((id) => removal('concepts', id, `step-${id}`)),
      );
    }
    const first = await list();
    const second = await list(first.next!);
    expect([first.entries.length, second.entries.length, first.total, second.total]).toEqual([
      100, 30, 130, 130,
    ]);
    expect(second.next).toBeNull();
    const steps = [...first.entries, ...second.entries].map(({ step }) => step);
    expect(new Set(steps).size).toBe(130);
    await expect(list('nonsense')).rejects.toMatchObject({ code: 'bad_request' });
  });

  it('belongs to one state of all data', async () => {
    await deleteKafka();
    const other = await createWorkspace(db, null);
    await activateWorkspace(db, other);
    expect((await readTrash(db, await requireWorkspace(db, other), undefined)).entries).toEqual([]);
    expect((await list()).entries).toHaveLength(1);
  });
});

describe('texts and drawings without an owner', () => {
  it('are found when neither a record nor the trash leads to them', async () => {
    await deleteKafka();
    await user.save([
      text('doc_lost', 'Lost words'),
      text('doc_used', 'Used', ['drw_shown']),
      concept('cpt_1', { documentId: 'doc_used' }),
      drawing('drw_shown'),
      drawing('drw_lost'),
    ]);
    const { items, total } = await readOwnerless(db, user.id);
    expect(items.map(({ id }) => id).toSorted()).toEqual(['doc_lost', 'drw_lost']);
    expect(items.find(({ id }) => id === 'doc_lost')).toMatchObject({
      table: 'documents',
      excerpt: 'Lost words',
      writtenBy: 'Chrome on Windows',
    });
    expect(total).toBe(2);
  });

  it('are not reported while they are new: their owner may be on the way', async () => {
    const fresh = text('doc_new', 'New');
    await user.save([
      { ...fresh, value: { ...fresh.value!, updatedAt: new Date().toISOString() } },
    ]);
    expect((await readOwnerless(db, user.id)).items).toEqual([]);
  });

  it('do not include a drawing that only an earlier version of a text shows', async () => {
    await user.save([
      drawing('drw_1'),
      text('doc_1', 'With a drawing', ['drw_1']),
      concept('cpt_1', { documentId: 'doc_1' }),
    ]);
    await user.save([{ ...text('doc_1', 'Without'), keepsVersion: true }]);
    expect((await readOwnerless(db, user.id)).items).toEqual([]);
  });
});

describe('deleting for good', () => {
  it('knows all owners of texts, because it deletes a text that has none', async () => {
    const { results } = await db
      .prepare(
        `SELECT t.name AS "table", k."from" AS "column" FROM sqlite_schema t JOIN pragma_foreign_key_list(t.name) k
         WHERE t.type = 'table' AND k."table" = 'documents' AND k."to" = 'id'`,
      )
      .all();
    const known = TEXT_FIELDS.map(({ table, column }) => ({ table, column }));
    expect(new Set(known)).toEqual(new Set(results));
  });

  it('removes one entry with its text, drawings, versions and earlier states', async () => {
    await user.save([drawing('drw_1'), text('doc_kafka', 'Draft', ['drw_1'])]);
    await user.save([{ ...text('doc_kafka', 'About Kafka'), keepsVersion: true }]);
    await deleteKafka();
    await user.save([concept('cpt_other')]);
    await user.save([removal('concepts', 'cpt_other', 'step-other')]);

    await purge({ step: 'step-kafka' });
    expect((await list()).entries.map(({ step }) => step)).toEqual(['step-other']);
    expect(await idsIn('documents')).toEqual([]);
    expect(await idsIn('drawings')).toEqual([]);
    expect(await readVersions(db, user.id, 'documents', 'doc_kafka')).toEqual({
      current: null,
      earlier: [],
    });
    expect(JSON.parse(await readHistory(db, user.id, 'concepts', 'cpt_kafka'))).toEqual({
      states: [],
      next: null,
    });
    await expect(entry('step-kafka')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('empties everything, also what belongs to nothing', async () => {
    await deleteKafka();
    await user.save([text('doc_lost', 'Lost', ['drw_1']), drawing('drw_1'), drawing('drw_2')]);
    await purge();
    expect((await list()).entries).toEqual([]);
    expect(await readOwnerless(db, user.id)).toEqual({ items: [], total: 0 });
    expect([await idsIn('documents'), await idsIn('drawings')]).toEqual([[], []]);
  });

  it('can remove a single text that belongs to nothing, but none that is needed', async () => {
    await deleteKafka();
    await user.save([
      text('doc_a', 'A', ['drw_1', 'drw_2']),
      text('doc_b', 'B', ['drw_2']),
      drawing('drw_1'),
      drawing('drw_2'),
    ]);
    await purge({ content: { table: 'documents', id: 'doc_a' } });
    await purge({ content: { table: 'documents', id: 'doc_kafka' } });
    await purge({ content: { table: 'drawings', id: 'drw_2' } });
    expect(await idsIn('documents')).toEqual(['doc_b', 'doc_kafka']);
    expect(await idsIn('drawings')).toEqual(['drw_2']);
    expect((await list()).entries).toHaveLength(1);
  });

  it('spares what somebody else needs', async () => {
    await user.save([
      ...['doc_shared', 'doc_trash', 'doc_unsaved'].map((id) => text(id, id, ['drw_1'])),
      drawing('drw_1'),
      concept('cpt_1', { documentId: 'doc_shared' }),
      concept('cpt_2', { documentId: 'doc_shared' }),
      concept('cpt_3', { documentId: 'doc_trash' }),
      concept('cpt_4', { documentId: 'doc_trash' }),
      concept('cpt_5', { documentId: 'doc_unsaved' }),
    ]);
    await user.save([
      removal('concepts', 'cpt_1', 'step-1'),
      removal('concepts', 'cpt_3', 'step-1'),
      removal('concepts', 'cpt_5', 'step-1'),
      removal('concepts', 'cpt_4', 'step-2'),
    ]);
    await purge({ step: 'step-1', keep: ['doc_unsaved'] });
    expect(await idsIn('documents')).toEqual(['doc_shared', 'doc_trash', 'doc_unsaved']);
    expect(await idsIn('drawings')).toEqual(['drw_1']);
  });

  it('leaves alone what came later than the user has seen', async () => {
    await user.save([
      concept('cpt_1'),
      concept('cpt_2', { documentId: 'doc_2' }),
      text('doc_2', '2'),
    ]);
    await user.save([removal('concepts', 'cpt_1', 'step-1')]);
    const until = user.revision;
    await user.save([removal('concepts', 'cpt_2', 'step-2')]);
    await purge({ until });
    expect((await list()).entries.map(({ step }) => step)).toEqual(['step-2']);
    expect(await idsIn('documents')).toEqual(['doc_2']);
  });

  it('keeps what is back, and its history', async () => {
    await deleteKafka();
    await user.save([concept('cpt_kafka', { title: 'Kafka', documentId: 'doc_kafka' })]);
    await purge();
    expect(await idsIn('documents')).toEqual(['doc_kafka']);
    const { states } = JSON.parse(await readHistory(db, user.id, 'concepts', 'cpt_kafka')) as {
      states: unknown[];
    };
    expect(states).toHaveLength(1);
  });

  it('tells other computers which texts are gone, and does not disturb them otherwise', async () => {
    await deleteKafka();
    const before = await requireWorkspace(db, user.id);
    const since = { revision: before.revision, head: before.head };
    await purge();
    const after = await requireWorkspace(db, user.id);
    expect(JSON.parse(await readDelta(db, after, since))).toMatchObject({
      revision: since.revision + 1,
      changes: [{ table: 'documents', id: 'doc_kafka', value: null }],
    });

    await user.save([concept('cpt_1')]);
    await user.save([removal('concepts', 'cpt_1', 'step-1')]);
    const { revision, head } = await requireWorkspace(db, user.id);
    await purge();
    expect(await requireWorkspace(db, user.id)).toMatchObject({ revision, head });
  });

  it('is refused for a state of the data that was replaced', async () => {
    await deleteKafka();
    await activateWorkspace(db, await createWorkspace(db, null));
    await expect(purge()).rejects.toMatchObject({ code: 'workspace_replaced' });
  });
});

it('has one entry for what a program deletes with one request', async () => {
  const program = await startProgram();
  const [kafka, redis] = [
    await program.create('/concepts', { title: 'Kafka', document: { markdown: 'A log' } }),
    await program.create('/concepts', { title: 'Redis' }),
  ];
  await program.create('/boards', { name: 'Messaging', nodes: [{ conceptId: kafka }] });
  await program.create('/connections', { sourceId: kafka, kindId: 'rlt_related', targetId: redis });
  const questionId = await program.create('/questions', { title: 'Why?', conceptIds: [kafka] });
  await program.ask('DELETE', `/concepts/${kafka}`);

  const { entries } = await readTrash(
    db,
    await requireWorkspace(db, program.workspaceId),
    undefined,
  );
  expect(entries).toMatchObject([{ actor: 'key: Copilot', items: [{ id: kafka }], texts: 1 }]);
  const { records } = JSON.parse(await readEntry(db, program.workspaceId, entries[0]!.step)) as {
    records: TrashedRecord[];
  };
  expect(records.map(({ table }) => table).toSorted()).toEqual([
    'boardNodes',
    'concepts',
    'questions',
    'relationships',
  ]);
  expect(records.find(({ table }) => table === 'questions')).toMatchObject({ id: questionId });
});
