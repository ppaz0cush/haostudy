import { env } from 'cloudflare:workers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type {
  Delta,
  Position,
  RecordChange,
  SaveRequest,
  StartOver,
  WireRecords,
} from '@/contract';
import { findRecords, readPage, readRecords } from '../records/read';
import { ApiError } from '../http/errors';
import { startWorkspace } from '../testing/database';
import { LOAD_AGAIN, readDelta } from './delta';
import { importRecords } from './import';
import { saveChanges } from './save';
import {
  activateWorkspace,
  createWorkspace,
  deleteWorkspace,
  describeCurrentWorkspace,
  findWorkspace,
  WORKSPACE_TABLES,
} from './workspaces';

const db = env.DB;
const T = '2026-01-02T03:04:05.678Z';
let workspaceId: string;
let known: Position;

beforeEach(async () => {
  ({ id: workspaceId, known } = await startWorkspace());
});

const topic = (id: string, patch: Partial<WireRecords['topics']> = {}): RecordChange => ({
  table: 'topics',
  id,
  value: {
    id,
    name: id,
    description: '',
    color: 'red',
    parentId: null,
    fundamentalConceptIds: [],
    order: 0,
    createdAt: T,
    updatedAt: T,
    ...patch,
  },
});
const concept = (id: string, patch: Partial<WireRecords['concepts']> = {}): RecordChange => ({
  table: 'concepts',
  id,
  value: {
    id,
    title: id,
    description: '',
    topicIds: [],
    subpageIds: [],
    status: 'new',
    priority: 'medium',
    documentId: null,
    archivedAt: null,
    typeId: null,
    missed: '',
    lastResult: null,
    practicedAt: null,
    practiceCount: 0,
    values: {},
    createdAt: T,
    updatedAt: T,
    datesSetAt: null,
    ...patch,
  },
});
const document = (id: string, text: string, at = T): RecordChange => ({
  table: 'documents',
  id,
  value: {
    id,
    format: 'blocks',
    formatVersion: 1,
    blocks: JSON.stringify([{ id: 'b', type: 'paragraph', text }]),
    plainText: text,
    createdAt: T,
    updatedAt: at,
  },
});
const removal = (table: RecordChange['table'], id: string): RecordChange => ({
  table,
  id,
  value: null,
});

let batches = 0;
const request = (changes: RecordChange[], patch: Partial<SaveRequest> = {}): SaveRequest => ({
  since: known,
  batch: `batch-${++batches}`,
  changes,
  lost: [],
  late: false,
  ...patch,
});

/** Saves like a client that knows everything. */
async function save(changes: RecordChange[], patch: Partial<SaveRequest> = {}, actor = 'browser') {
  known = await saveChanges(db, workspaceId, request(changes, patch), actor);
  return known;
}

const behind = async (attempt: Promise<unknown>): Promise<Delta & StartOver> => {
  const error = await attempt.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(ApiError);
  expect(error).toMatchObject({ code: 'behind' });
  return JSON.parse(((error as ApiError).details as { json: string }).json) as Delta & StartOver;
};

const read = async (table: RecordChange['table'], id: string) => {
  const [found] = await readRecords(db, workspaceId, table, [id]);
  return found ? (JSON.parse(found.record) as Record<string, unknown>) : null;
};

describe('saving', () => {
  it('raises the revision by one for a whole batch', async () => {
    const start = known;
    await save([topic('top_1'), concept('cpt_1', { topicIds: ['top_1'] })]);
    expect(known).toEqual({ revision: start.revision + 1, head: `batch-${batches}` });
    expect(await read('concepts', 'cpt_1')).toMatchObject({ topicIds: ['top_1'] });
  });

  it('stores records that refer to each other, whatever their order', async () => {
    await save([
      concept('cpt_1', { topicIds: ['top_1'], documentId: 'doc_1' }),
      topic('top_1', { fundamentalConceptIds: ['cpt_1'] }),
      document('doc_1', 'Text'),
    ]);
    expect(await read('topics', 'top_1')).toMatchObject({ fundamentalConceptIds: ['cpt_1'] });
  });

  it('deletes a record together with everything that refers to it', async () => {
    await save([topic('top_1', { fundamentalConceptIds: ['cpt_1'] }), concept('cpt_1')]);
    await save([removal('concepts', 'cpt_1'), topic('top_1')]);
    expect(await read('concepts', 'cpt_1')).toBeNull();
    expect(await read('topics', 'top_1')).toMatchObject({ fundamentalConceptIds: [] });
  });

  it('deletes what still has links from before version 14, which no record has any more', async () => {
    await save([concept('cpt_1'), concept('cpt_2')]);
    const link = db.prepare(
      `INSERT INTO concept_references (workspace_id, concept_id, id, title, url, position)
       VALUES (?1, ?2, 'ref_1', 'Docs', 'https://example.com', 0)`,
    );
    await db.batch(['cpt_1', 'cpt_2'].map((id) => link.bind(workspaceId, id)));
    const left = async () =>
      (await db.prepare('SELECT concept_id FROM concept_references').raw()).flat();

    await save([concept('cpt_1', { title: 'Changed' })]);
    expect(await left()).toEqual(['cpt_1', 'cpt_2']);
    await save([removal('concepts', 'cpt_1')]);
    expect(await read('concepts', 'cpt_1')).toBeNull();
    expect(await left()).toEqual(['cpt_2']);

    await activateWorkspace(db, await createWorkspace(db, null));
    await deleteWorkspace(db, workspaceId);
    expect(await left()).toEqual([]);
  });

  it('stores nothing at all when one record refers to something that does not exist', async () => {
    const before = known;
    await expect(
      save([topic('top_1'), concept('cpt_1', { topicIds: ['top_missing'] })]),
    ).rejects.toThrow('FOREIGN KEY constraint failed');
    expect(await read('topics', 'top_1')).toBeNull();
    expect(await findWorkspace(db, workspaceId)).toMatchObject(before);
  });

  it('answers a client that has missed something with exactly that', async () => {
    const start = known;
    await save([concept('cpt_1'), concept('cpt_2'), document('doc_1', 'One')]);
    await save([concept('cpt_1', { title: 'Renamed' }), removal('concepts', 'cpt_2')]);
    const { changes, ...position } = await behind(
      saveChanges(db, workspaceId, request([concept('cpt_3')], { since: start }), 'browser'),
    );
    expect(position).toEqual(known);
    expect(changes).toHaveLength(3);
    expect(changes).toEqual(
      expect.arrayContaining([
        {
          table: 'concepts',
          id: 'cpt_1',
          batch: `batch-${batches - 1}`,
          value: concept('cpt_1', { title: 'Renamed' }).value,
        },
        { table: 'concepts', id: 'cpt_2', batch: `batch-${batches - 1}`, value: null },
        // Documents are loaded when they are shown, so there is no value, which differs from null.
        { table: 'documents', id: 'doc_1', batch: `batch-${batches - 2}` },
      ]),
    );
    expect(await read('concepts', 'cpt_3')).toBeNull();
  });

  it('lets only one of two win that save at the same moment', async () => {
    const attempts = await Promise.allSettled(
      ['a', 'b', 'c'].map((name) =>
        saveChanges(db, workspaceId, request([concept(`cpt_${name}`)]), 'browser'),
      ),
    );
    expect(attempts.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    const { records } = await readPage(db, workspaceId, 'concepts', '', 10);
    expect(records).toHaveLength(1);
  });

  it('tells a client its own batch when the answer got lost', async () => {
    const start = known;
    const lost = request([concept('cpt_1')]);
    await saveChanges(db, workspaceId, lost, 'browser');
    const { changes } = await behind(saveChanges(db, workspaceId, lost, 'browser'));
    expect(changes).toMatchObject([{ id: 'cpt_1', batch: lost.batch }]);
    expect((await findWorkspace(db, workspaceId))?.revision).toBe(start.revision + 1);
  });

  it('never sends only a part of what a client has missed', async () => {
    const start = known;
    // One more than `MAX_CHANGES`. With only a part, the client would believe that it is up to date.
    await save(Array.from({ length: 3001 }, (_, index) => topic(`top_${index}`)));
    const answer = await readDelta(db, (await findWorkspace(db, workspaceId))!, start);
    expect(JSON.parse(answer)).toEqual({ reload: true });
  });

  it('makes a client start over whose history is another one', async () => {
    await save([concept('cpt_1')]);
    const elsewhere = { revision: known.revision, head: 'batch-of-a-lost-future' };
    await save([concept('cpt_2')]);
    for (const since of [elsewhere, { revision: known.revision + 5, head: 'later' }]) {
      const answer = await behind(
        saveChanges(db, workspaceId, request([concept('cpt_3')], { since }), 'browser'),
      );
      expect(answer).toEqual({ reload: true });
    }
  });

  it('makes a client start over after a change with SQL, also when somebody has saved since', async () => {
    await save([concept('cpt_1')]);
    const before = known;
    const ask = async (since: Position) =>
      JSON.parse(await readDelta(db, (await findWorkspace(db, workspaceId))!, since)) as unknown;
    await db.batch([
      db.prepare("UPDATE concepts SET title = 'Changed with SQL'"),
      db.prepare(LOAD_AGAIN).bind('by hand'),
    ]);
    expect(await ask(before)).toEqual({ reload: true });

    const loaded = { revision: before.revision, head: 'by hand' };
    known = loaded;
    await save([concept('cpt_2')]);
    expect(await ask(before)).toEqual({ reload: true });
    expect(await ask(loaded)).toMatchObject({ changes: [{ id: 'cpt_2' }] });
  });

  it('refuses changes to data that was replaced, unless they are meant for it', async () => {
    const other = await createWorkspace(db, null);
    await activateWorkspace(db, other);
    await expect(save([concept('cpt_1')])).rejects.toMatchObject({ code: 'workspace_replaced' });
    await save([concept('cpt_1')], { late: true });
    expect(await read('concepts', 'cpt_1')).toMatchObject({ title: 'cpt_1' });
  });

  it('says who wrote or deleted a record last', async () => {
    await save([concept('cpt_1'), concept('cpt_2')]);
    const first = known.head;
    await save([removal('concepts', 'cpt_2')]);
    const found = await findRecords(db, workspaceId, [
      { table: 'concepts', id: 'cpt_1' },
      { table: 'concepts', id: 'cpt_2' },
      { table: 'documents', id: 'doc_never' },
    ]);
    expect(JSON.parse(found)).toEqual({
      records: [
        { table: 'concepts', id: 'cpt_1', batch: first, value: concept('cpt_1').value },
        { table: 'concepts', id: 'cpt_2', batch: known.head, value: null },
        { table: 'documents', id: 'doc_never', batch: null, value: null },
      ],
    });
  });
});

describe('the change log', () => {
  const log = async () => {
    const { results } = await db
      .prepare(
        'SELECT revision, table_name, record_id, kind, before, actor FROM changes WHERE workspace_id = ?1 ORDER BY revision, kind',
      )
      .bind(workspaceId)
      .all<{ kind: string; before: string | null }>();
    return results.map((row) => ({ ...row, before: row.before && JSON.parse(row.before) }));
  };

  it('keeps records as they were before each change', async () => {
    await save([topic('top_1'), concept('cpt_1', { topicIds: ['top_1'] })]);
    await save([concept('cpt_1', { title: 'New' })], {}, 'key: copilot');
    await save([removal('concepts', 'cpt_1'), removal('concepts', 'cpt_unknown')]);
    expect(
      (await log()).filter((row) => 'record_id' in row && row.kind !== 'create'),
    ).toMatchObject([
      {
        kind: 'update',
        before: concept('cpt_1', { topicIds: ['top_1'] }).value,
        actor: 'key: copilot',
      },
      { kind: 'delete', before: concept('cpt_1', { title: 'New' }).value, actor: 'browser' },
    ]);
  });

  it('keeps an edit that was overruled by a later one', async () => {
    await save([concept('cpt_1')], { lost: [concept('cpt_2', { title: 'Mine' })] });
    expect(await log()).toMatchObject([
      { kind: 'create', before: null },
      { kind: 'lost', before: concept('cpt_2', { title: 'Mine' }).value },
    ]);
    const other = { ...known };
    await save([concept('cpt_3')]);
    const { changes } = await behind(
      saveChanges(db, workspaceId, request([], { since: { ...other } }), 'browser'),
    );
    expect(changes).toMatchObject([{ id: 'cpt_3' }]);
  });

  it('forgets old changes, but never deletions, and then sends clients back to the start', async () => {
    await save([concept('cpt_1'), concept('cpt_2')]);
    const early = known;
    await save([removal('concepts', 'cpt_2')]);
    const long = '2020-01-01T00:00:00.000Z';
    await db.batch([
      db.prepare('UPDATE changes SET at = ?1').bind(long),
      db.prepare('UPDATE workspaces SET tidied_at = ?1').bind(long),
    ]);
    const latest = known;
    await save([concept('cpt_1', { title: 'New' })]);
    expect(await log()).toMatchObject([
      { kind: 'delete', record_id: 'cpt_2' },
      { kind: 'update', record_id: 'cpt_1' },
    ]);
    const attempt = (since: Position) =>
      behind(saveChanges(db, workspaceId, request([], { since }), 'browser'));
    expect(await attempt(early)).toEqual({ reload: true });
    expect(await attempt(latest)).toMatchObject({ changes: [{ id: 'cpt_1' }] });
  });
});

describe('workspaces', () => {
  it('are filled without being seen, and then switched', async () => {
    await save([concept('cpt_old')]);
    const imported = await createWorkspace(db, 'browser:1');
    await importRecords(
      db,
      imported,
      'topics',
      'records',
      [topic('top_1', { fundamentalConceptIds: ['cpt_1'] }).value!],
      'import',
    );
    const concepts = [concept('cpt_1', { topicIds: ['top_1'] }).value!];
    await importRecords(db, imported, 'concepts', 'records', concepts, 'import');
    expect((await describeCurrentWorkspace(db))?.id).toBe(workspaceId);
    for (const [table, records] of [
      ['topics', [topic('top_1', { fundamentalConceptIds: ['cpt_1'] }).value!]],
      ['concepts', concepts],
    ] as const) {
      await importRecords(db, imported, table, 'lists', records, 'import');
    }

    await expect(activateWorkspace(db, imported, { concepts: 2 })).rejects.toThrow(
      '1 of 2 concepts',
    );
    await activateWorkspace(db, imported, { concepts: 1, topics: 1, questions: 0 });
    const current = await describeCurrentWorkspace(db);
    expect(current).toMatchObject({
      id: imported,
      source: 'browser:1',
      kept: [{ id: workspaceId, source: null, counts: { concepts: 1, questions: 0, boards: 0 } }],
    });
    const [record] = await readRecords(db, imported, 'topics', ['top_1']);
    expect(JSON.parse(record!.record)).toMatchObject({ fundamentalConceptIds: ['cpt_1'] });
    await expect(
      importRecords(db, imported, 'concepts', 'records', concepts, 'import'),
    ).rejects.toMatchObject({ code: 'forbidden' });
  });

  it('are deleted from every table that has something of them', async () => {
    const { results } = await db
      .prepare(
        `SELECT t.name FROM sqlite_schema t JOIN pragma_table_info(t.name) c
         WHERE t.type = 'table' AND c.name = 'workspace_id' ORDER BY t.name`,
      )
      .all<{ name: string }>();
    expect(results.map(({ name }) => name)).toEqual([...WORKSPACE_TABLES].toSorted());
  });

  it('can be brought back, and be deleted unless they are in use', async () => {
    await save([concept('cpt_1')]);
    const other = await createWorkspace(db, null);
    await activateWorkspace(db, other);
    await activateWorkspace(db, workspaceId);
    expect(await describeCurrentWorkspace(db)).toMatchObject({ id: workspaceId, ...known });

    await expect(deleteWorkspace(db, workspaceId)).rejects.toMatchObject({ code: 'forbidden' });
    expect(await read('concepts', 'cpt_1')).not.toBeNull();
    await deleteWorkspace(db, other);
    expect(await findWorkspace(db, other)).toBeNull();
  });

  const makeOld = (id: string) =>
    db
      .prepare('UPDATE workspaces SET created_at = ?1 WHERE id = ?2')
      .bind('2020-01-01T00:00:00.000Z', id)
      .run();

  it('that were never finished are deleted after some days', async () => {
    const abandoned = await createWorkspace(db, null);
    const recent = await createWorkspace(db, null);
    await makeOld(abandoned);
    await createWorkspace(db, null);
    expect(await findWorkspace(db, abandoned)).toBeNull();
    expect(await findWorkspace(db, recent)).not.toBeNull();
  });

  it('are found again when the import of the same content goes on', async () => {
    const [content, other] = ['a'.repeat(64), 'b'.repeat(64)];
    const both = await Promise.all([
      createWorkspace(db, 'backup:1', content),
      createWorkspace(db, 'backup:1', content),
    ]);
    const [begun] = both;
    expect(both).toEqual([begun, begun]);
    await makeOld(begun);
    expect(await createWorkspace(db, 'backup:1', content)).toBe(begun);
    expect(await findWorkspace(db, begun)).not.toBeNull();

    const others = [
      await createWorkspace(db, 'backup:1', other),
      await createWorkspace(db, 'backup:2', content),
      await createWorkspace(db, null, content),
      await createWorkspace(db, 'backup:1'),
      await createWorkspace(db, 'backup:1'),
    ];
    expect(new Set([begun, ...others]).size).toBe(6);
  });

  it('are not found again once they are in use, because the user has changed them since', async () => {
    const content = 'a'.repeat(64);
    const imported = await createWorkspace(db, 'backup:1', content);
    await activateWorkspace(db, imported);
    const again = await createWorkspace(db, 'backup:1', content);
    expect(again).not.toBe(imported);
    await activateWorkspace(db, again);
    expect(await createWorkspace(db, 'backup:1', content)).not.toBe(imported);
  });

  it('leave some data current when earlier data is brought back and deleted at the same moment', async () => {
    const [one, two] = [await createWorkspace(db, null), await createWorkspace(db, null)];
    await activateWorkspace(db, one);
    await activateWorkspace(db, two);
    const prepare: typeof db.prepare = (sql) => env.DB.prepare(sql);
    const batch: typeof db.batch = async (statements) => {
      // The last moment: everything was checked, and nothing is written yet.
      if (statements.length === 2) await deleteWorkspace(env.DB, one);
      return env.DB.batch(statements);
    };
    await expect(
      activateWorkspace({ prepare, batch } as unknown as D1Database, one),
    ).rejects.toMatchObject({ code: 'not_found' });
    expect((await describeCurrentWorkspace(db))?.id).toBe(two);
  });

  it('take nothing more from an import when another tab has finished it at that moment', async () => {
    const imported = await createWorkspace(db, null);
    const batch: typeof db.batch = async (statements) => {
      await activateWorkspace(env.DB, imported);
      return env.DB.batch(statements);
    };
    const interrupted: Pick<D1Database, 'prepare' | 'batch'> = {
      prepare: (sql) => env.DB.prepare(sql),
      batch,
    };
    const records = [concept('cpt_1').value!];
    await expect(
      importRecords(interrupted as D1Database, imported, 'concepts', 'records', records, 'import'),
    ).rejects.toMatchObject({ code: 'forbidden' });
    expect(await readRecords(db, imported, 'concepts', ['cpt_1'])).toEqual([]);
  });
});

it('earlier data stays in the order in which it was replaced, also when the clock is set back', async () => {
  const [second, third] = [await createWorkspace(db, null), await createWorkspace(db, null)];
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime('2026-12-25T12:00:10.000Z');
  await activateWorkspace(db, second);
  vi.setSystemTime('2026-12-25T12:00:00.000Z');
  await activateWorkspace(db, third);
  vi.useRealTimers();
  const current = await describeCurrentWorkspace(db);
  expect(current?.kept.map(({ id }) => id)).toEqual([second, workspaceId]);
});
