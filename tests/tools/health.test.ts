import { truncateSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { noteBackup } from '../../tools/backup/last-backup.ts';
import type { Report } from '../../tools/command.ts';
import { health } from '../../tools/commands/health.ts';
import { databaseIn, type DataFolder } from '../../tools/data/folder.ts';
import { takeLock } from '../../tools/data/lock.ts';
import type { Source } from '../../tools/stored/source.ts';
import { addWorkspace, changeByHand, temporaryData, withRuntime } from './temporary-data.ts';

const DAY = 24 * 60 * 60 * 1000;

/** What is not in order, by the name of the check. */
async function findProblems({ path }: DataFolder, port = 1): Promise<Record<string, string>> {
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
  noteBackup({ home: path, description: path } as Source, {
    at: new Date(Date.now() - days * DAY).toISOString(),
    file,
  });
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
