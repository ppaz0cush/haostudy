import { existsSync, mkdirSync, readdirSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readDatabase, requireAllData } from '../../tools/data/check.ts';
import { copyDatabase } from '../../tools/data/copies.ts';
import { databaseIn, type DataFolder } from '../../tools/data/folder.ts';
import { takeLock } from '../../tools/data/lock.ts';
import { updateDatabase } from '../../tools/data/update.ts';
import { whileStopped } from '../../tools/data/while-stopped.ts';
import {
  addWorkspace,
  changeByHand,
  temporaryData,
  temporaryFolder,
  withRuntime,
} from './temporary-data.ts';

/** The name that Cloudflare's runtime makes from the id in wrangler.jsonc. The user's data has it, too. */
const FILE = '9ba2b04bf514d9facfd57ed57d849e77241a7adc99d1c1545d06688b43d84248.sqlite';

const countIn = (file: string, table: string) =>
  readDatabase(file, (db) => db.prepare(`SELECT count(*) AS n FROM ${table}`).get()!.n);
/** Without Draft and the Wiki, which are there from the beginning. */
const MAIN = "workspaces WHERE status = 'current'";

describe('the place of the data', () => {
  it('never changes, for Wrangler and for the runtime', async () => {
    const folder = await temporaryData();
    expect(basename(databaseIn(folder.state))).toBe(FILE);
    await addWorkspace(folder);
    expect(countIn(databaseIn(folder.state), MAIN)).toBe(1);
    expect(readdirSync(dirname(databaseIn(folder.state))).filter((name) => name === FILE)).toEqual([
      FILE,
    ]);
  });
});

describe('starting', () => {
  it('begins with nothing on a new computer', async () => {
    const folder = temporaryFolder();
    await requireAllData(folder);
    await updateDatabase(folder);
    expect(countIn(databaseIn(folder.state), MAIN)).toBe(0);
    expect(existsSync(folder.copies)).toBe(false);
    await requireAllData(folder);
  });

  it.each<[string, (folder: DataFolder) => unknown]>([
    ['in the main workspace', addWorkspace],
    ...(['draft-current', 'current-wiki', 'current-tech', 'current-life'] as const).map(
      (status): [string, (folder: DataFolder) => unknown] => [
        `only in the one that is ${status}`,
        (folder) =>
          changeByHand(folder, 'UPDATE workspaces SET revision = 2 WHERE status = ?', status),
      ],
    ),
  ])(
    'refuses when it would be empty although there is data under another name, %s',
    async (_, addData) => {
      const folder = await temporaryData();
      await addData(folder);
      const file = databaseIn(folder.state);
      const other = join(dirname(file), 'from-another-id.sqlite');
      // What was written last is in a file next to it.
      for (const end of ['', '-wal', '-shm'].filter((name) => existsSync(`${file}${name}`))) {
        renameSync(`${file}${end}`, `${other}${end}`);
      }
      await expect(requireAllData(folder)).rejects.toThrow(other);
      // Also when the runtime has already created the empty one.
      await updateDatabase(folder);
      await expect(requireAllData(folder)).rejects.toThrow(
        'it would be empty although there is data',
      );
    },
  );

  it('refuses when the database knows files, but the runtime has none', async () => {
    const folder = await temporaryData();
    await addWorkspace(folder);
    await withRuntime(folder, async ({ db, files }) => {
      await db
        .prepare(
          "INSERT INTO files (sha256, size, stored_at) VALUES (?, 1, '2026-12-25T10:00:00.000Z')",
        )
        .bind('a'.repeat(64))
        .run();
      await files.put('files/a', 'a');
    });
    await requireAllData(folder);
    await withRuntime(folder, ({ files }) => files.delete('files/a'));
    await expect(requireAllData(folder)).rejects.toThrow('none of its 1 files');
  });

  it('refuses a damaged database and one from a newer version', async () => {
    const damaged = temporaryFolder();
    mkdirSync(dirname(databaseIn(damaged.state)), { recursive: true });
    writeFileSync(databaseIn(damaged.state), 'not a database');
    await expect(requireAllData(damaged)).rejects.toThrow('is damaged');

    const newer = await temporaryData();
    await addWorkspace(newer);
    await withRuntime(newer, ({ db }) =>
      db.prepare("INSERT INTO d1_migrations (name) VALUES ('0099_future.sql')").run(),
    );
    await expect(requireAllData(newer)).rejects.toThrow('0099_future.sql');
  });
});

/** Like data from before the first migration of this version. */
function createOlderDatabase(file: string) {
  mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode = WAL;
    CREATE TABLE d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL);
    INSERT INTO d1_migrations (name) VALUES ('0000_before.sql');
    CREATE TABLE notes (text TEXT);
    INSERT INTO notes VALUES ('Do not lose me');`);
  return db;
}

describe('updating the database', () => {
  it('keeps a copy from before', async () => {
    const folder = temporaryFolder();
    const file = databaseIn(folder.state);
    createOlderDatabase(file).close();
    mkdirSync(folder.copies, { recursive: true });
    const earlier = [1, 2, 3].map((day) => `2025-01-0${day}-1200-00-before-x.sqlite`);
    for (const name of earlier) writeFileSync(join(folder.copies, name), '');
    await updateDatabase(folder);
    const copies = readdirSync(folder.copies).toSorted();
    expect(copies).toEqual([...earlier, expect.any(String)]);
    const copy = join(folder.copies, copies.at(-1)!);
    expect(readDatabase(copy, (db) => db.prepare('SELECT text FROM notes').all())).toEqual([
      { text: 'Do not lose me' },
    ]);
    expect(() => countIn(copy, 'workspaces')).toThrow('no such table');
    expect([countIn(file, 'notes'), countIn(file, MAIN)]).toEqual([1, 0]);

    await updateDatabase(folder);
    expect(readdirSync(folder.copies).toSorted()).toEqual(copies);
  });

  it('refuses when a migration was changed after it had been applied', async () => {
    const folder = temporaryFolder();
    await updateDatabase(folder);
    // Something that somebody has added does no harm.
    changeByHand(folder, 'CREATE INDEX by_title ON concepts (title)');
    await updateDatabase(folder);
    changeByHand(folder, 'ALTER TABLE questions DROP COLUMN note');
    await expect(updateDatabase(folder)).rejects.toThrow(
      'These tables are not as this version needs them: questions.',
    );
  });

  it('says why it fails and where the copy is, and leaves the data as it was', async () => {
    const folder = temporaryFolder();
    const file = databaseIn(folder.state);
    const db = createOlderDatabase(file);
    db.exec('CREATE TABLE questions (id TEXT)');
    db.close();
    const { message } = (await updateDatabase(folder).catch((error: unknown) => error)) as Error;
    const [copy, ...others] = readdirSync(folder.copies);
    expect(others).toEqual([]);
    expect(message).toContain('table questions already exists');
    expect(message).toContain(`restore ${join(folder.copies, copy!)}`);
    expect(countIn(file, 'notes')).toBe(1);
    expect(() => countIn(file, 'workspaces')).toThrow('no such table');
  });

  it('keeps only the last copies, and removes the others only when the update has worked', async () => {
    const folder = temporaryFolder();
    const file = databaseIn(folder.state);
    const db = createOlderDatabase(file);
    db.exec('CREATE TABLE questions (id TEXT)');
    db.close();
    mkdirSync(folder.copies, { recursive: true });
    const add = (name: string) => writeFileSync(join(folder.copies, name), '');
    const earlier = [1, 2, 3, 4, 5].map((day) => `2025-01-0${day}-1200-00-before-x.sqlite`);
    for (const name of ['my-own.sqlite', ...earlier]) add(name);
    // Left by a process that was stopped while it was copying.
    for (const end of ['part', 'part-journal']) add(`2025-01-06-1200-00-before-x.sqlite.${end}`);

    await expect(updateDatabase(folder)).rejects.toThrow('could not be updated');
    const failed = readdirSync(folder.copies).toSorted();
    expect(failed).toEqual([
      ...earlier,
      expect.stringMatching(/^2\d{3}-.*\.sqlite$/),
      'my-own.sqlite',
    ]);

    changeByHand(folder, 'DROP TABLE questions');
    await updateDatabase(folder);
    const updated = readdirSync(folder.copies).toSorted();
    expect(updated).toHaveLength(6);
    expect(updated).toEqual(expect.arrayContaining(['my-own.sqlite', ...earlier.slice(2)]));
  });
});

describe('a copy of the database', () => {
  it('leaves nothing behind when it fails, because the disk may be full', async () => {
    const folder = await temporaryData();
    await addWorkspace(folder);
    // Something in the way of the last step.
    const target = join(folder.path, 'target');
    mkdirSync(join(target, 'folder'), { recursive: true });
    await expect(copyDatabase(databaseIn(folder.state), target)).rejects.toThrow();
    expect(readdirSync(folder.path).toSorted()).toEqual(['state', 'target']);
  });
});

describe('changing data', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('needs the app to be stopped', async () => {
    const folder = temporaryFolder();
    const release = takeLock(folder)!;
    expect(takeLock(folder)).toBeNull();
    await expect(whileStopped(folder, async () => 'done')).rejects.toThrow('Stop it first');
    release();
    expect(await whileStopped(folder, async () => 'done')).toBe('done');
    expect(await whileStopped(folder, async () => 'done')).toBe('done');
  });

  it('makes a folder that other accounts on the computer cannot open', () => {
    const home = join(temporaryFolder().path, 'home');
    takeLock({ path: join(home, 'data') })!();
    for (const folder of [home, join(home, 'data')]) expect(statSync(folder).mode & 0o077).toBe(0);
  });

  it('never leads somebody who tries something out to the app of the user', async () => {
    const folder = temporaryFolder();
    const release = takeLock(folder)!;
    const advice = () => whileStopped(folder, async () => 'done').catch(String);
    expect(await advice()).not.toContain('5180');
    vi.stubEnv('HAOSTUDY_DATA', folder.path);
    expect(await advice()).toContain('5180');
    release();
  });

  it('notices a program that has the database open without taking the lock', async () => {
    const folder = await temporaryData();
    await withRuntime(folder, async ({ db }) => {
      await db.prepare('SELECT 1 FROM workspaces').all();
      await expect(whileStopped(folder, async () => 'done')).rejects.toThrow('Stop it first');
    });
    expect(await whileStopped(folder, async () => 'done')).toBe('done');
  });
});
