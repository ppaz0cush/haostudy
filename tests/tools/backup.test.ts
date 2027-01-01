import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  truncateSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterAll, describe, expect, it } from 'vitest';
import { currentSchemaVersion } from '@/contract';
import { writeBackup } from '@/data/backup';
import { generateMockWorkspace } from '@/mock-data/generate';
import { openContents } from '../../tools/backup/contents.ts';
import { makeBackup, type MadeBackup } from '../../tools/backup/make.ts';
import { checkFiles, readManifest } from '../../tools/backup/manifest.ts';
import { verify } from '../../tools/backup/verify.ts';
import type { Report } from '../../tools/command.ts';
import { compare as compareCommand } from '../../tools/commands/compare.ts';
import { restore } from '../../tools/commands/restore.ts';
import { requireAllData } from '../../tools/data/check.ts';
import { keepCopy } from '../../tools/data/copies.ts';
import { dataFolderAt, databaseIn, type DataFolder } from '../../tools/data/folder.ts';
import { keyOfFile } from '../../tools/data/runtime.ts';
import { withSource } from '../../tools/places.ts';
import { compare, type Scope } from '../../tools/stored/compare.ts';
import { awkwardContent } from './awkward-content.ts';
import { describeComparison } from '../../tools/stored/describe.ts';
import {
  changeByHand,
  filledData,
  importInto,
  temporaryData,
  temporaryFolder,
  withRuntime,
} from './temporary-data.ts';

const backUp = (folder: DataFolder) =>
  withSource(folder.path, (source) => makeBackup(source, folder.backups));

const comparePlaces = (before: string, after: string, scope: Scope) =>
  withSource(before, (old) => withSource(after, (present) => compare(old, present, scope)));

/** The command as a person calls it. */
const runRestore = (place: string, target: DataFolder, ...options: string[]) =>
  restore.run({
    words: [place],
    option: (name) => (name === 'data' ? target.path : undefined),
    has: (name) => options.includes(name),
  }) as Promise<Report>;

function valuesOf(folder: DataFolder, sql: string): unknown[] {
  const db = new DatabaseSync(databaseIn(folder.state), { readOnly: true });
  try {
    return db
      .prepare(sql)
      .all()
      .map((row) => Object.values(row)[0]);
  } finally {
    db.close();
  }
}

/** Data with a password, a key and settings, in which somebody has searched and a program has changed something, as every installation has them. */
async function installation(password: string): Promise<DataFolder> {
  const folder = await filledData();
  changeByHand(folder, `INSERT INTO credentials VALUES (1, 'salt', 1, ?, '2026')`, password);
  changeByHand(
    folder,
    `INSERT INTO sessions (id, token_hash, kind, name, created_at, last_used_at, expires_at)
     VALUES ('ses_1', ?, 'key', 'Agent', '2026', '2026', NULL)`,
    `key of ${password}`,
  );
  changeByHand(folder, `INSERT INTO settings VALUES ('preferences.theme', '"dark"', '2026')`);
  changeByHand(
    folder,
    `INSERT INTO search_texts VALUES ('w', 'topics', 'top_1', 'prepared', 0, NULL, NULL, ' prepared')`,
  );
  changeByHand(
    folder,
    `INSERT INTO ai_jobs (workspace_id, id, session_id, actor, title, started_at, changed_at)
     SELECT id, 'job_1', 'ses_1', 'Agent', 'Kafka', '2026', '2026' FROM workspaces WHERE status = 'current'`,
  );
  changeByHand(
    folder,
    `INSERT INTO ai_changes (workspace_id, table_name, record_id, first_revision, revision, job_id, data_version)
     SELECT id, 'topics', 'top_1', 1, 1, 'job_1', ? FROM workspaces WHERE status = 'current'`,
    currentSchemaVersion(),
  );
  return folder;
}

let made: Promise<{ data: DataFolder; backup: MadeBackup; file: string }> | null = null;

/** Made once, because it takes seconds. Nobody changes it. */
const shared = () => (made ??= make());

async function make() {
  const { path } = dataFolderAt(mkdtempSync(join(tmpdir(), 'haostudy-tools-')));
  const data = dataFolderAt(join(path, 'data'));
  cpSync((await installation('hash of the password')).path, data.path, { recursive: true });
  const backup = await backUp(data);
  return { data, backup, file: backup.file };
}

afterAll(async () => {
  if (made) rmSync(dirname((await made).data.path), { recursive: true, force: true });
});

describe('a backup', () => {
  it('brings back everything exactly, but nobody can sign in with it', async () => {
    const {
      data,
      file,
      backup: { manifest, verification },
    } = await shared();
    expect(verification.passed).toHaveLength(5);
    expect(verification.problems).toEqual([]);
    expect(verification.findings.filter(({ isProblem }) => isProblem)).toEqual([]);
    // The present data, what was put aside, and the four other workspaces.
    expect(manifest.counts).toMatchObject({
      workspaces: 6,
      settings: 1,
      content_versions: 3,
      ai_jobs: 1,
      ai_changes: 1,
    });
    expect(manifest.counts).not.toHaveProperty('sessions');
    expect(manifest.counts).not.toHaveProperty('search_texts');

    const empty = temporaryFolder();
    expect(await runRestore(file, empty)).toMatchObject({ isFine: true, data: { replaced: null } });
    const result = await comparePlaces(data.path, empty.path, 'everything');
    expect(result).toMatchObject({ isSame: true, files: { checked: 6 } });
    for (const table of ['credentials', 'sessions']) {
      expect(valuesOf(empty, `SELECT * FROM ${table}`)).toEqual([]);
      expect(valuesOf(data, `SELECT * FROM ${table}`)).toHaveLength(1);
    }
    for (const [path, read] of await openContents(file)) {
      expect(await (await read()).text(), path).not.toContain('hash of the password');
    }
  });

  it('brings back the present data from JSON alone', async () => {
    const { data, file } = await shared();
    const empty = temporaryFolder();
    await runRestore(file, empty, 'without-history');
    const { tables, files } = await comparePlaces(data.path, empty.path, 'content');
    expect(files).toEqual({ checked: 4, missing: [], damaged: [] });
    // Only Draft can be different, because it is not in there. Everything of the main workspace is the same.
    const different = tables.flatMap(({ missing, added, changed }) => [
      ...missing,
      ...added,
      ...changed.map(({ row }) => row),
    ]);
    expect(different.filter((row) => !row.endsWith(' in Draft'))).toEqual([]);
    expect(valuesOf(empty, 'SELECT record_id FROM content_versions')).toEqual([]);
    expect(valuesOf(empty, "SELECT value FROM settings WHERE name = 'preferences.theme'")).toEqual([
      '"dark"',
    ]);
  });

  it('brings back the demo content, which is much more', async () => {
    const data = await temporaryData();
    await importInto(data, generateMockWorkspace());
    // Restores it in both ways and compares everything.
    const { verification } = await backUp(data);
    expect(verification).toMatchObject({ problems: [], findings: [] });
    expect(verification.passed).toHaveLength(5);
  });

  it('is not damaged because it still has links from before version 14, which no record has any more', async () => {
    const { problems, passed } = await verify('src/data/earlier-versions/version-13-complete.zip');
    expect(problems).toEqual([]);
    expect(passed).toContain('Restoring data.json and comparing both');
  });

  it('says which files were lost before, and keeps everything else', async () => {
    const data = await filledData();
    const [lost] = valuesOf(data, "SELECT sha256 FROM attachments WHERE id = 'att_notes'");
    await withRuntime(data, ({ files }) => files.delete(keyOfFile(String(lost))));
    const { file, manifest, verification } = await backUp(data);
    expect(manifest.missingFiles).toEqual([
      { sha256: lost, name: expect.stringContaining('Notes – “final”.txt') as string },
    ]);
    // It is the data that has a problem, not the backup.
    expect(verification.problems).toEqual([]);
    expect(verification.findings).toContainEqual(
      expect.objectContaining({ check: 'missing-files', isProblem: true }),
    );
    const empty = temporaryFolder();
    await expect(runRestore(file, empty)).rejects.toThrow('--despite-damage');
    expect(existsSync(empty.state)).toBe(false);
    const { isFine, text } = await runRestore(file, empty, 'despite-damage');
    expect(isFine).toBe(false);
    expect(text).toContain('Notes – “final”.txt');
    expect(valuesOf(empty, 'SELECT id FROM concepts')).toHaveLength(6);
  });
});

describe('restoring over existing data', () => {
  it('keeps what was there, and the password and the keys that are valid now', async () => {
    const { file } = await shared();
    const present = await installation('new password');
    changeByHand(present, "UPDATE concepts SET title = 'Written since then' WHERE id = 'cpt_1'");
    const titles = "SELECT DISTINCT title FROM concepts WHERE id = 'cpt_1'";

    const { data } = await runRestore(file, present);
    expect(valuesOf(present, titles)).toEqual(['Everything']);
    expect(valuesOf(present, 'SELECT verifier FROM credentials')).toEqual(['new password']);
    expect(valuesOf(present, 'SELECT token_hash FROM sessions')).toEqual(['key of new password']);
    const { replaced } = data as { replaced: string };
    expect(valuesOf(dataFolderAt(replaced), titles)).toEqual(['Written since then']);

    // The way back that the command names.
    await runRestore(replaced, present);
    expect(valuesOf(present, titles)).toEqual(['Written since then']);
    expect(readdirSync(present.replaced)).toHaveLength(2);
    expect(existsSync(present.restoring)).toBe(false);
  });

  it('can be repaired when it was stopped after the old data was moved and before the new was in its place', async () => {
    const data = await installation('hash of the password');
    const before = temporaryFolder();
    cpSync(data.path, before.path, { recursive: true });
    const moved = dataFolderAt(join(data.replaced, '2026-01-01-1200-00'));
    cpSync(data.state, join(data.restoring, 'state'), { recursive: true });
    mkdirSync(moved.path, { recursive: true });
    renameSync(data.state, moved.state);

    const { message } = (await requireAllData(data).catch((error: unknown) => error)) as Error;
    // Not what was being restored, which may be incomplete and disappears when something is restored.
    expect(message.match(/^ {2}\/.*\.sqlite$/gm)).toEqual([`  ${databaseIn(moved.state)}`]);
    await runRestore(databaseIn(moved.state), data);
    expect((await comparePlaces(before.path, data.path, 'everything')).isSame).toBe(true);
  });
});

describe('a database whose files are all lost', () => {
  it('can still be restored and used when that is accepted', async () => {
    const data = await filledData();
    const alone = await keepCopy(temporaryFolder(), databaseIn(data.state), 'rescue');
    const empty = temporaryFolder();
    await expect(runRestore(alone, empty)).rejects.toThrow('6 files');
    const { isFine, text } = await runRestore(alone, empty, 'despite-damage');
    expect(isFine).toBe(false);
    expect(text).toContain('Notes – “final”.txt');
    await requireAllData(empty);
    expect(valuesOf(empty, 'SELECT id FROM concepts')).toHaveLength(6);
  });
});

describe('a damaged database', () => {
  it.each<[string, (file: string) => void]>([
    ['nothing in it can be read', (file) => writeFileSync(file, 'not a database')],
    ['a part of it is gone', (file) => truncateSync(file, 3 * 4096)],
  ])('is replaced by a copy from before an update: %s', async (_, damage) => {
    const data = await installation('hash of the password');
    const file = databaseIn(data.state);
    const copy = await keepCopy(data, file, 'before-update');
    for (const end of ['-wal', '-shm']) rmSync(`${file}${end}`, { force: true });
    damage(file);

    const { isFine, data: result } = await runRestore(copy, data);
    expect(isFine).toBe(true);
    // The files are not in the copy, but still where they were.
    expect(result).toMatchObject({ missingFiles: [], comparison: { files: { checked: 6 } } });
    expect((await comparePlaces(copy, data.path, 'everything')).isSame).toBe(true);
    expect(valuesOf(data, 'SELECT verifier FROM credentials')).toEqual(['hash of the password']);
    const { replaced } = result as { replaced: string };
    expect(existsSync(databaseIn(dataFolderAt(replaced).state))).toBe(true);
  });

  it('leaves an installation without a password when the backup has none, and says so', async () => {
    const { file } = await shared();
    const data = await installation('hash of the password');
    writeFileSync(databaseIn(data.state), 'not a database');
    const { text } = await runRestore(file, data);
    expect(text).toContain('password');
    expect(valuesOf(data, 'SELECT verifier FROM credentials')).toEqual([]);
  });
});

describe('a damaged backup', () => {
  async function unpacked(): Promise<string> {
    const { path } = temporaryFolder();
    for (const [name, read] of await openContents((await shared()).file)) {
      const file = join(path, name);
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, new Uint8Array(await (await read()).arrayBuffer()));
    }
    return path;
  }

  it.each<[name: string, damage: (path: string) => void, problems: string[]]>([
    ['nothing', () => {}, []],
    [
      'one letter in the database',
      (path) => replaceIn(join(path, 'database.sql'), 'Speling', 'Spelling'),
      ['database.sql is not what it was when the backup was made'],
    ],
    [
      'one letter in the present data',
      (path) => replaceIn(join(path, 'data.json'), 'Speling', 'spelinG'),
      ['data.json is not what it was when the backup was made'],
    ],
    [
      'a file that is missing',
      (path) => rmSync(join(path, 'files/att_notes.txt')),
      ['files/att_notes.txt is missing'],
    ],
  ])('is recognized: %s', async (_, damage, expected) => {
    const path = await unpacked();
    damage(path);
    writeFileSync(join(path, 'my notes.txt'), 'Somebody has added this');
    const contents = await openContents(path);
    expect(await checkFiles(contents, (await readManifest(contents))!)).toEqual({
      problems: expected,
      unknown: ['my notes.txt'],
    });
  });

  it('is not restored by accident, but what is still good can be used', async () => {
    const path = await unpacked();
    const sql = readFileSync(join(path, 'database.sql'), 'utf8');
    writeFileSync(join(path, 'database.sql'), sql.slice(0, 40_000));
    const { problems, findings } = await verify(path);
    expect(problems).toHaveLength(2);
    expect(problems.join()).toContain('The SQL in');
    // From the other half.
    expect(findings.length).toBeGreaterThan(0);

    const empty = temporaryFolder();
    await expect(runRestore(path, empty)).rejects.toThrow('database.sql');
    expect(existsSync(empty.state)).toBe(false);
    expect(await runRestore(path, empty, 'without-history')).toMatchObject({ isFine: true });
    expect(valuesOf(empty, 'SELECT id FROM concepts')).toHaveLength(3);
  });

  it('is the only place that can be used without its history', async () => {
    const [data, empty] = [await filledData(), temporaryFolder()];
    for (const place of [data.path, databaseIn(data.state), 'https://study.example']) {
      await expect(runRestore(place, empty, 'without-history')).rejects.toThrow('Only a backup');
    }
    expect(existsSync(empty.state)).toBe(false);
  });

  it('is recognized when the archive was not copied completely', async () => {
    const half = join(temporaryFolder().path, 'half.zip');
    writeFileSync(half, readFileSync((await shared()).file).subarray(0, -500));
    await expect(verify(half)).rejects.toThrow('damaged or incomplete');
  });

  it('is not guessed when a folder has several', async () => {
    const folder = dirname((await shared()).file);
    await expect(verify(folder)).rejects.toThrow('name one of the archives');
  });
});

const replaceIn = (file: string, from: string, to: string): void =>
  writeFileSync(file, readFileSync(file, 'utf8').replace(from, to));

describe('what Settings downloads', () => {
  it('is checked, restored and compared like a backup', async () => {
    const data = await temporaryData();
    const content = awkwardContent();
    await importInto(data, content);
    const download = join(temporaryFolder().path, 'haostudy.zip');
    const { file } = await writeBackup(content, currentSchemaVersion());
    writeFileSync(download, new Uint8Array(await file.arrayBuffer()));
    expect(await verify(download)).toMatchObject({ manifest: null, problems: [] });
    const empty = temporaryFolder();
    expect((await runRestore(download, empty)).text).toContain(
      'Draft, the Wiki, Tech and Life are empty now',
    );
    const result = await comparePlaces(data.path, empty.path, 'content');
    expect(describeComparison(result)).toContain('The same');

    // It says nothing about what it does not have. The installation has it, so that one must not be compared with less.
    for (const status of ['draft-current', 'current-wiki', 'current-tech', 'current-life']) {
      changeByHand(
        data,
        `INSERT INTO topics SELECT id, 'top_place', 'Caching', '', 'blue', 1, created_at, created_at, 1 FROM workspaces WHERE status = ?`,
        status,
      );
    }
    const words = (after: string) => ({
      words: [data.path, after],
      option: () => undefined,
      has: (name: string) => name === 'content',
    });
    const withDownload = (await compareCommand.run(words(download))) as Report;
    expect(withDownload.isFine).toBe(true);
    expect(withDownload.text).toContain('This says nothing about Draft, the Wiki, Tech and Life');
    const withInstallation = (await compareCommand.run(words(empty.path))) as Report;
    expect(withInstallation.isFine).toBe(false);
    expect(withInstallation.text).toContain('top_place in the Wiki');
    expect(withInstallation.text).toContain('top_place in Tech');
  });
});
