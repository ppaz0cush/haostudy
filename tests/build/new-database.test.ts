import { DatabaseSync } from 'node:sqlite';
import { beforeEach, expect, it } from 'vitest';
import { prepareDatabase } from '../../tools/release/new-database.ts';
import { createProduction } from '../../tools/release/production.ts';
import { readMigrationFiles, type MigrationFile } from '../../tools/release/try-migrations.ts';

const migrations = readMigrationFiles();

/** A database at Cloudflare, as Wrangler shows it. */
function createDatabase(applied: readonly MigrationFile[] = []) {
  const db = new DatabaseSync(':memory:');
  db.exec('CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY, name TEXT)');
  const apply = (files: readonly MigrationFile[]) => {
    for (const { name, sql } of files) {
      db.exec(sql);
      db.prepare('INSERT INTO d1_migrations (name) VALUES (?)').run(name);
    }
  };
  apply(applied);
  const wrangler = async (...args: string[]) => {
    if (args.join(' ').startsWith('d1 migrations apply')) {
      const known = db.prepare('SELECT name FROM d1_migrations').all();
      apply(migrations.filter(({ name }) => !known.some((one) => one.name === name)));
      return '';
    }
    const questions = args.at(-1)!.split(';\n');
    return JSON.stringify(questions.map((sql) => ({ results: db.prepare(sql).all() })));
  };
  return { db, production: createProduction(wrangler, 0) };
}

const fill = (db: DatabaseSync) =>
  db.exec(`
    INSERT INTO credentials VALUES (1, 'salt', 600000, 'verifier', '2026-12-26');
    INSERT INTO files (sha256, size, stored_at) VALUES ('a', 1, ''), ('b', 2, ''), ('not of a page', 3, '');
    INSERT INTO render_pages (id, link, title, sha256, archived_at, created_at, updated_at) VALUES
      ('pag_2', 'kafka', 'Đồng bộ ''🎯''', 'a', NULL, '2026-12-30', '2026-12-31'),
      ('pag_1', 'redis', 'Redis', 'b', '2026-12-31', '2026-12-29', '2026-12-31');`);
const publicIn = (db: DatabaseSync) =>
  db.prepare('SELECT link, kind, target_id AS id, since FROM public_links ORDER BY link').all();
const pagesIn = (db: DatabaseSync) => db.prepare('SELECT * FROM render_pages ORDER BY id').all();

let told: string[];
beforeEach(() => void (told = []));
const prepare = (
  from: ReturnType<typeof createDatabase>,
  to: ReturnType<typeof createDatabase>,
): Promise<void> =>
  prepareDatabase({
    from: from.production,
    to: to.production,
    migrations,
    tell: (text) => void told.push(text),
  });

const KAFKA = { link: 'kafka', kind: 'render', id: 'pag_2', since: '2026-12-30' };
const REDIS = { link: 'redis', kind: 'render', id: 'pag_1', since: '2026-12-29' };

it('every page stays public that comes from a time in which all of them were, also in the archive', async () => {
  const before = createDatabase(migrations.slice(0, 1));
  fill(before.db);
  const after = createDatabase();
  // It can be run again, for example because it was stopped.
  for (let time = 0; time < 2; time++) {
    await prepare(before, after);
    expect(publicIn(after.db)).toEqual([KAFKA, REDIS]);
  }
  expect(pagesIn(after.db)).toEqual(pagesIn(before.db));
  expect(told).toContain('Pages of Render that are public: 2, the same in both.');
  expect(after.db.prepare('SELECT sha256 FROM files ORDER BY 1').all()).toHaveLength(2);
});

it('the same is true for the migration itself', () => {
  const { db } = createDatabase(migrations.slice(0, 3));
  fill(db);
  for (const { sql } of migrations.slice(3)) db.exec(sql);
  expect(publicIn(db)).toEqual([KAFKA, REDIS]);
});

it('a page that is private stays private, and no concept is taken along', async () => {
  const before = createDatabase(migrations);
  fill(before.db);
  before.db.exec(`
    INSERT INTO public_links VALUES ('redis', 'render', 'pag_1', NULL, '2026-12-29'), ('cpt_a', 'concept', 'cpt_a', 'wsp_1', '');
    INSERT INTO render_memory VALUES ('pag_2', '{"l:plan":"Đã học ''🎯''"}', 7, '2027-01-02');`);
  const after = createDatabase();
  await prepare(before, after);
  expect(publicIn(after.db)).toEqual([REDIS]);
  expect(pagesIn(after.db)).toHaveLength(2);
  // With what he has ticked there.
  const memoryIn = (db: DatabaseSync) => db.prepare('SELECT * FROM render_memory').all();
  expect(memoryIn(after.db)).toEqual(memoryIn(before.db));
  expect(memoryIn(after.db)).toMatchObject([{ page_id: 'pag_2', version: 7 }]);

  // Somebody has made the other one public in between, and the first attempt was not the last one.
  before.db.exec(
    `INSERT INTO public_links VALUES ('kafka', 'render', 'pag_2', NULL, '2027-01-02')`,
  );
  await prepare(before, after);
  expect(publicIn(after.db).map(({ link }) => link)).toEqual(['kafka', 'redis']);
  // Or private. Then the new database is not the same any more, and nobody may use it.
  before.db.exec("DELETE FROM public_links WHERE link = 'redis'");
  await expect(prepare(before, after)).rejects.toThrow('Which pages of Render are public');
});

it('it can be run again after his notes were moved into the new database, with their images', async () => {
  const before = createDatabase(migrations);
  fill(before.db);
  const after = createDatabase();
  await prepare(before, after);
  after.db.exec("INSERT INTO files (sha256, size, stored_at) VALUES ('not of a page', 3, '')");
  await prepare(before, after);
  expect(after.db.prepare('SELECT sha256 FROM files').all()).toHaveLength(3);

  before.db.exec("UPDATE credentials SET verifier = 'of another password'");
  await expect(prepare(before, after)).rejects.toThrow('credentials is not the same');
});
