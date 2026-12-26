import { readFileSync, truncateSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { noteBackup } from '../../tools/backup/last-backup.ts';
import type { Report } from '../../tools/command.ts';
import { health } from '../../tools/commands/health.ts';
import { readDatabase } from '../../tools/data/check.ts';
import { databaseIn, type DataFolder } from '../../tools/data/folder.ts';
import { takeLock } from '../../tools/data/lock.ts';
import { withSource } from '../../tools/places.ts';
import { checkIntegrity } from '../../tools/stored/integrity.ts';
import { addWorkspace, changeByHand, temporaryData, withRuntime } from './temporary-data.ts';

const DAY = 24 * 60 * 60 * 1000;

/** What is not in order, by the name of the check. */
async function findProblems({ path }: DataFolder, port = 1024): Promise<Record<string, string>> {
  const report = (await health.run({
    words: [],
    option: (name) => ({ from: path, port: String(port) })[name],
    has: () => false,
  })) as Report;
  const { checks } = report.data as {
    checks: { name: string; isFine: boolean; text: string }[];
  };
  expect(report.isFine).toBe(checks.every(({ isFine }) => isFine));
  return Object.fromEntries(
    checks.filter(({ isFine }) => !isFine).map(({ name, text }) => [name, text]),
  );
}

function backedUp({ path }: DataFolder, days: number): string {
  const file = join(path, 'backup.zip');
  noteBackup(path, { at: new Date(Date.now() - days * DAY).toISOString(), file });
  return file;
}

it('reminds of a backup that is missing, old or gone', async () => {
  const folder = await temporaryData();
  await addWorkspace(folder);
  expect(await findProblems(folder)).toEqual({
    'Last backup': expect.stringContaining('There is none') as string,
  });
  const file = backedUp(folder, 2);
  expect(await findProblems(folder)).toEqual({ 'Last backup': `${file} is not there any more.` });
  writeFileSync(file, '');
  expect(await findProblems(folder)).toEqual({});
  backedUp(folder, 9);
  expect(await findProblems(folder)).toEqual({ 'Last backup': `9 days ago: ${file}` });
});

it('notices data of a newer version and a damaged database', async () => {
  const folder = await temporaryData();
  await addWorkspace(folder);
  writeFileSync(backedUp(folder, 0), '');
  await withRuntime(folder, ({ db }) =>
    db.prepare("INSERT INTO d1_migrations (name) VALUES ('0099_future.sql')").run(),
  );
  expect(Object.keys(await findProblems(folder))).toEqual(['Migrations']);

  // What was written last is in a file next to it until then.
  changeByHand(folder, 'PRAGMA wal_checkpoint(TRUNCATE)');
  truncateSync(databaseIn(folder.state), 5 * 4096);
  expect(Object.keys(await findProblems(folder))).toEqual(['Database']);
});

it('notices a database that is not as the migrations make it', async () => {
  const folder = await temporaryData();
  await addWorkspace(folder);
  writeFileSync(backedUp(folder, 0), '');
  changeByHand(folder, 'ALTER TABLE questions DROP COLUMN note');
  expect(await findProblems(folder)).toMatchObject({
    Migrations: expect.stringContaining('questions') as string,
  });
});

it('explains the damage in a copy that can be opened, but not read', async () => {
  const folder = await temporaryData();
  await addWorkspace(folder);
  changeByHand(folder, 'PRAGMA wal_checkpoint(TRUNCATE)');
  const file = databaseIn(folder.state);
  const content = readFileSync(file);
  const page = readDatabase(file, (db) =>
    Number(
      db.prepare("SELECT rootpage FROM sqlite_schema WHERE name = 'documents'").get()!.rootpage,
    ),
  );
  content.fill(0xff, (page - 1) * 4096, page * 4096);
  writeFileSync(file, content);
  await withSource(file, async (source) => {
    expect(await checkIntegrity(source)).toMatchObject([{ check: 'database', isProblem: true }]);
  });
});

it('knows whether the app is running with this data', async () => {
  const folder = await temporaryData();
  writeFileSync(backedUp(folder, 0), '');
  const release = takeLock(folder)!;
  onTestFinished(release);
  expect(Object.keys(await findProblems(folder))).toEqual(['App']);

  const app = createServer((_, response) =>
    response.end(JSON.stringify({ status: 'ok', commit: 'abc', builtAt: '', dataVersion: 6 })),
  ).listen(0);
  onTestFinished(() => void app.close());
  expect(await findProblems(folder, (app.address() as AddressInfo).port)).toEqual({});
});
