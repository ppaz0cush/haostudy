import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import { createServerGateway } from '@/data/server/gateway';
import { health } from '../../tools/commands/health.ts';
import { integrity } from '../../tools/commands/integrity.ts';
import { stats } from '../../tools/commands/stats.ts';
import { copyDatabase } from '../../tools/data/copies.ts';
import { dataFolderAt, databaseIn, type DataFolder } from '../../tools/data/folder.ts';
import { keyOfFile } from '../../tools/data/runtime.ts';
import { withServer } from '../../tools/data/server.ts';
import { compare, type Comparison, type Scope } from '../../tools/stored/compare.ts';
import { checkIntegrity } from '../../tools/stored/integrity.ts';
import { withSource } from '../../tools/places.ts';
import { describeSchema, findSchemaDifferences } from '../../tools/stored/schema.ts';
import { sourceFrom } from '../../tools/stored/source.ts';
import { readStatistics } from '../../tools/stored/statistics.ts';
import { changeByHand, filledData, temporaryFolder, withRuntime } from './temporary-data.ts';

const check = (folder: DataFolder) => withSource(folder.path, checkIntegrity);
const problemsOf = async (folder: DataFolder) =>
  (await check(folder)).filter(({ isProblem }) => isProblem).map(({ check: name }) => name);

const CURRENT = "workspace_id = (SELECT id FROM workspaces WHERE status = 'current')";

const OTHERS = ['draft-current', 'current-wiki', 'current-tech', 'current-life'];

/** A record that every workspace can have. */
const addTopic = (folder: DataFolder, status: string, color = 'blue') =>
  changeByHand(
    folder,
    `INSERT INTO topics SELECT id, 'top_place', 'Caching', '', ?, 1, created_at, created_at, 1 FROM workspaces WHERE status = ?`,
    color,
    status,
  );

const kindsOfVersions = (folder: DataFolder) =>
  withSource(folder.path, ({ db }) =>
    Promise.resolve(
      db
        .prepare('SELECT DISTINCT typeof(record) AS type FROM content_versions ORDER BY type')
        .all()
        .map(({ type }) => type),
    ),
  );

it.each([health, stats, integrity])(
  '$name reads what an earlier version of the app has written, and leaves it as it is',
  async ({ run }) => {
    const { path } = temporaryFolder();
    // Otherwise the files would be looked for in the data of whoever runs the tests.
    vi.stubEnv('HAOSTUDY_DATA', path);
    const file = join(path, 'before-an-update.sqlite');
    const db = new DatabaseSync(file);
    db.exec(`${readFileSync('server/migrations/0001_initial.sql', 'utf8')};
      CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY, name TEXT, applied_at TEXT);
      INSERT INTO d1_migrations (name) VALUES ('0001_initial.sql');
      INSERT INTO workspaces (id, status, revision, head, log_revision, log_head, created_at)
        VALUES ('w', 'current', 0, 'h', 0, 'h', '2026-12-25T10:00:00.000Z')`);
    db.close();
    const before = readFileSync(file);
    const option = (name: string) => (name === 'from' ? file : undefined);
    expect(await run({ words: [], option, has: () => false })).toMatchObject({ isFine: true });
    expect(readFileSync(file).equals(before)).toBe(true);
  },
);

describe('integrity', () => {
  it('finds no problem in content that is only unusual, and says what is unusual', async () => {
    const findings = await check(await filledData());
    expect(findings.filter(({ isProblem }) => isProblem)).toEqual([]);
    const notes = Object.fromEntries(findings.map(({ check: name, items }) => [name, items]));
    expect(Object.keys(notes).toSorted()).toEqual([
      'conflicts',
      'documents-without-owner',
      'not-editable',
      'unused-drawings',
      'unused-files',
    ]);
    expect(notes['unused-files']).toEqual(['att_copy: copy']);
    expect(notes['unused-drawings']).toEqual(['drw_alone']);
    expect(await kindsOfVersions(await filledData())).toEqual(['blob', 'text']);
    expect(notes['documents-without-owner']).toEqual(['doc_nobody: Belongs to nothing']);
  });

  it.each<[problem: string, sql: string, values?: string[]]>([
    ['foreign-keys', `DELETE FROM topics WHERE id = 'top_1' AND ${CURRENT}`],
    ['refused-records', `UPDATE concepts SET status = 'odd' WHERE id = 'cpt_1'`],
    ['refused-records', `UPDATE documents SET blocks = '[{"type": 1}]' WHERE id = 'doc_answer'`],
    ['broken-references', `DELETE FROM drawings WHERE id = 'drw_unfinished' AND ${CURRENT}`],
    ['broken-references', `DELETE FROM attachments WHERE id = 'att_notes' AND ${CURRENT}`],
    ['damaged-versions', `UPDATE content_versions SET record = X'1F8B00'`],
    ['damaged-versions', `UPDATE content_versions SET size = size - 1`],
  ])('reports %s', async (problem, sql) => {
    const folder = await filledData();
    changeByHand(folder, sql);
    expect(await problemsOf(folder)).toContain(problem);
  });

  it('looks into every other workspace as well, and says where it is', async () => {
    const folder = await filledData();
    addTopic(folder, 'draft-current', 'odd');
    addTopic(folder, 'current-wiki', 'odd');
    addTopic(folder, 'current-tech', 'odd');
    addTopic(folder, 'current-life', 'odd');
    changeByHand(
      folder,
      `INSERT INTO workspaces SELECT 'wsp_old_wiki', 'kept-wiki', revision, head, log_revision, log_head, source, created_at, created_at, tidied_at,
         converted_from, start_revision
       FROM workspaces WHERE status = 'current-wiki'`,
    );
    addTopic(folder, 'kept-wiki', 'odd');
    const problems = (await check(folder)).filter(({ isProblem }) => isProblem);
    const title = 'Records do not have the form that the app expects';
    expect(problems.map((found) => found.title).toSorted()).toEqual([
      `${title} in Draft`,
      `${title} in Life`,
      `${title} in Tech`,
      `${title} in data of the Wiki that was put aside (wsp_old_wiki)`,
      `${title} in the Wiki`,
    ]);
  });

  it('does not say that a text belongs to nothing when its question is in the trash', async () => {
    const folder = await filledData();
    await withRuntime(folder, (runtime) =>
      withServer(runtime, async (connection) => {
        const gateway = createServerGateway(connection);
        const { id, position } = (await gateway.loadWorkspace())!;
        await gateway.save({
          id: 'batch-delete',
          workspaceId: id,
          since: position,
          changes: [
            { table: 'attempts', id: 'atm_1', value: null },
            { table: 'attempts', id: 'atm_2', value: null },
            { table: 'questionReviews', id: 'rev_1', value: null },
            { table: 'questions', id: 'qst_1', value: null },
          ],
          lost: [],
        });
      }),
    );
    const lost = (await check(folder)).find(
      ({ check: name }) => name === 'documents-without-owner',
    );
    expect(lost?.items).toEqual(['doc_nobody: Belongs to nothing']);
  });

  it('reads a copy from before an update, which does not have every column yet', async () => {
    const folder = await filledData();
    const before = await check(folder);
    for (const sql of [
      'DROP INDEX changes_by_step',
      'DROP INDEX changes_deletions',
      'ALTER TABLE changes DROP COLUMN step_id',
    ]) {
      changeByHand(folder, sql);
    }
    expect(await check(folder)).toEqual(before);
  });

  it('names what lost something, and what it was', async () => {
    const folder = await filledData();
    changeByHand(folder, `DELETE FROM documents WHERE id = 'doc_answer' AND ${CURRENT}`);
    const lost = (await check(folder)).find(({ check: name }) => name === 'foreign-keys');
    expect(lost?.items).toEqual([
      expect.stringMatching(/^questions \S+ \S+: documents \S+ doc_answer is missing$/),
    ]);
  });

  it('names a page of Render whose HTML is gone', async () => {
    const folder = await filledData();
    changeByHand(folder, 'DELETE FROM files WHERE sha256 IN (SELECT sha256 FROM render_pages)');
    const gone = (await check(folder)).find(({ check: name }) => name === 'pages-without-html');
    expect(gone).toMatchObject({ isProblem: true, items: ['Đồng bộ 🎯'] });
  });

  it('reports files that are missing or damaged, and content that nobody knows', async () => {
    const folder = await filledData();
    const list = async (sql: string) => {
      const db = new DatabaseSync(databaseIn(folder.state));
      try {
        return db
          .prepare(sql)
          .all()
          .map((row) => String(row.sha256));
      } finally {
        db.close();
      }
    };
    const [first, second] = await list('SELECT sha256 FROM files WHERE size > 0 ORDER BY sha256');
    await withRuntime(folder, async ({ files }) => {
      await files.delete(keyOfFile(first!));
      await files.put(keyOfFile(second!), 'something else');
      await files.put(keyOfFile('f'.repeat(64)), 'unknown');
    });
    const findings = await check(folder);
    const itemsOf = (name: string) =>
      findings.find((finding) => finding.check === name)?.items.join();
    expect(itemsOf('missing-files')).toContain(first!.slice(0, 12));
    expect(itemsOf('damaged-files')).toContain(second!.slice(0, 12));
    expect(itemsOf('unknown-files')).toContain('ffffffffffff');
  });
});

describe('comparing', () => {
  const compareAfter = async (sql: string) => {
    const [before, after] = [await filledData(), await filledData()];
    changeByHand(after, sql);
    return withSource(before.path, (old) =>
      withSource(after.path, (present) => compare(old, present, 'everything')),
    );
  };

  it('finds the same in a copy', async () => {
    const result = await compareAfter('PRAGMA user_version = 0');
    expect(result).toMatchObject({ isSame: true, newTables: [], newColumns: [] });
    expect(result.files.checked).toBe(6);
  });

  it('sees what a migration does to a copy that shares its files', async () => {
    const folder = await filledData();
    const copy = join(temporaryFolder().path, 'copy.sqlite');
    await copyDatabase(databaseIn(folder.state), copy);
    changeByHand(folder, `UPDATE concepts SET title = 'Another' WHERE id = 'cpt_1'`);
    await withSource(folder.path, async (source) => {
      const before = sourceFrom('before', copy, source, async () => {});
      expect((await compare(before, source, 'everything')).isSame).toBe(false);
      await before.close();
    });
  });

  it('sees what is different in every other workspace, also when only the present data counts', async () => {
    const [before, after] = [await filledData(), await filledData()];
    const compareNow = (scope: Scope) =>
      withSource(before.path, (old) =>
        withSource(after.path, (present) => compare(old, present, scope)),
      );
    // On another server, the same data is in workspaces with other ids.
    for (const folder of [before, after]) {
      for (const status of ['current', ...OTHERS]) addTopic(folder, status);
    }
    const lostIn = (result: Comparison) => result.tables.flatMap(({ missing }) => missing);
    expect((await compareNow('content')).isSame).toBe(true);

    for (const status of OTHERS) {
      const place = `workspace_id = (SELECT id FROM workspaces WHERE status = '${status}')`;
      changeByHand(after, `DELETE FROM topics WHERE id = 'top_place' AND ${place}`);
    }
    expect(lostIn(await compareNow('content'))).toEqual([
      'top_place in Draft',
      'top_place in the Wiki',
      'top_place in Tech',
      'top_place in Life',
    ]);
    expect(lostIn(await compareNow('everything'))).toHaveLength(4);

    addTopic(after, 'draft-current');
    addTopic(after, 'current-wiki', 'red');
    addTopic(after, 'current-tech');
    addTopic(after, 'current-life');
    const { tables, isSame } = await compareNow('content');
    expect(isSame).toBe(false);
    expect(tables.flatMap(({ changed }) => changed)).toEqual([
      { row: 'top_place in the Wiki', columns: ['color'] },
    ]);
  });

  it('allows a new table and a new column', async () => {
    const result = await compareAfter('ALTER TABLE concepts ADD COLUMN mood TEXT');
    expect(result).toMatchObject({ isSame: true, newColumns: ['concepts.mood'] });
  });

  it.each([
    ['a missing row', `DELETE FROM saved_views WHERE ${CURRENT}`, 'saved_views'],
    [
      'one blank more',
      `UPDATE concepts SET description = description || ' ' WHERE id = 'cpt_1' AND ${CURRENT}`,
      'concepts',
    ],
    [
      'the last digit of a number',
      `UPDATE board_nodes SET x = 1055.0833333333333 WHERE ${CURRENT}`,
      'board_nodes',
    ],
    ['another type', `UPDATE board_nodes SET color = '' WHERE ${CURRENT}`, 'board_nodes'],
    [
      'another order of a list',
      `UPDATE concept_topics SET position = 1 - position + 5 WHERE concept_id = 'cpt_1' AND ${CURRENT}`,
      'concept_topics',
    ],
    [
      'an additional row',
      `INSERT INTO settings (name, value, updated_at) VALUES ('x', '1', '2026')`,
      'settings',
    ],
    ['a page with another link', `UPDATE render_pages SET link = 'dong-bo-2'`, 'render_pages'],
  ])('notices %s', async (_, sql, table) => {
    const result = await compareAfter(sql);
    expect(result.isSame).toBe(false);
    const different = result.tables.filter(
      ({ missing, added, changed }) => missing.length + added.length + changed.length > 0,
    );
    expect(different.map(({ table: name }) => name)).toEqual([table]);
  });
});

describe('describing the database', () => {
  it('measures every table and names the largest records', async () => {
    const folder = await filledData();
    const { tables, largest, limits } = await withSource(folder.path, async ({ db }) =>
      readStatistics(db),
    );
    expect(tables.find(({ table }) => table === 'concepts')?.rows).toBe(6);
    expect(tables.every(({ bytes }) => bytes > 0)).toBe(true);
    expect(largest[0]).toMatchObject({ id: 'doc_everything', name: 'concept “Everything”' });
    expect(limits.every(({ used, limit }) => used < limit)).toBe(true);
  });

  it('explains every table that the migrations create', async () => {
    const folder = dataFolderAt((await filledData()).path);
    await withSource(folder.path, async ({ db }) => {
      expect(findSchemaDifferences(db).all).toEqual([]);
      const unexplained = describeSchema(db).filter(({ about }) => !about);
      expect(unexplained.map(({ table }) => table)).toEqual([]);
    });
    changeByHand(folder, 'ALTER TABLE topics ADD COLUMN mood TEXT');
    await withSource(folder.path, async ({ db }) => {
      expect(findSchemaDifferences(db)).toEqual({ all: ['topics'], needed: ['topics'] });
    });
  });
});
