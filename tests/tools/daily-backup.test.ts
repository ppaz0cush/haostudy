import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { noteBackup, readLastBackup } from '../../tools/backup/last-backup.ts';
import { createDailyBackup } from '../../tools/computer/daily-backup.ts';
import type { DataFolder } from '../../tools/data/folder.ts';
import { withSource } from '../../tools/places.ts';
import {
  addWorkspace,
  changeByHand,
  filledData,
  temporaryData,
  temporaryFolder,
} from './temporary-data.ts';

const DAY = 24 * 60 * 60_000;
const saveSomething = (folder: DataFolder) =>
  changeByHand(folder, 'UPDATE workspaces SET revision = revision + 1');
const backupsIn = (path: string) => (existsSync(path) ? readdirSync(path) : []);

/** Looks after a folder, with backups that are made at once and get the names of one day after the other. */
async function lookAfter({ isEmpty = false } = {}) {
  const folder = await temporaryData();
  if (!isEmpty) await addWorkspace(folder);
  mkdirSync(folder.backups);
  let made = 0;
  let trouble: string | null = null;
  const daily = createDailyBackup(folder, async () => {
    if (trouble) throw new Error(trouble);
    made += 1;
    const file = join(folder.backups, `haostudy-2026-12-${10 + made}-0900-00.zip`);
    writeFileSync(file, `everything until day ${made}`);
    noteBackup(folder.path, { at: new Date().toISOString(), file });
  });
  return {
    folder,
    daily,
    made: () => made,
    breaks: (reason: string | null) => (trouble = reason),
    tomorrow() {
      const last = readLastBackup(folder.path)!;
      const at = new Date(Date.parse(last.at) - DAY).toISOString();
      noteBackup(folder.path, { ...last, at });
    },
  };
}

it('makes a backup on every day on which something has changed', async () => {
  const { folder, daily, made, tomorrow } = await lookAfter();
  await daily.look();
  expect(made()).toBe(1);
  saveSomething(folder);
  await daily.look();
  expect(made()).toBe(1);

  tomorrow();
  await daily.look();
  expect(made()).toBe(2);

  tomorrow();
  // The app notes in the data that there is a backup. That is no reason for another one.
  changeByHand(folder, `INSERT INTO settings VALUES ('last-backup.at', '"2026"', '2026')`);
  await daily.look();
  expect(made()).toBe(2);
  // Somebody has deleted it.
  rmSync(readLastBackup(folder.path)!.file);
  await Promise.all([daily.look(), daily.look()]);
  expect(made()).toBe(3);

  tomorrow();
  changeByHand(folder, `INSERT INTO render_pages VALUES ('p', 'l', 'A page', 's', NULL, '', '')`);
  await daily.look();
  expect(made()).toBe(4);
});

it('waits for the first content', async () => {
  const { daily, made } = await lookAfter({ isEmpty: true });
  await daily.look();
  expect(made()).toBe(0);
  expect(await daily.status()).toEqual({ last: null, problem: null, second: null });
});

it('says why it has failed until it works again, and does not try all the time', async () => {
  const { daily, made, breaks } = await lookAfter();
  breaks('The disk is full');
  await daily.look();
  expect((await daily.status()).problem).toBe('The disk is full.');
  breaks(null);
  await daily.look();
  expect(made()).toBe(0);
  await daily.look(true);
  expect(made()).toBe(1);
  expect((await daily.status()).problem).toBeNull();
});

it('copies every backup into the second folder, and tidies up there', async () => {
  const { folder, daily, tomorrow } = await lookAfter();
  const drive = temporaryFolder().path;
  const second = join(drive, 'HaoStudy');
  await daily.look();
  expect(readdirSync(drive)).toEqual([]);

  await daily.chooseSecond(second);
  expect(readdirSync(second)).toEqual(['haostudy-2026-12-11-0900-00.zip']);
  expect((await daily.status()).second).toMatchObject({ problem: null });
  writeFileSync(join(second, 'my own file.txt'), 'mine');
  writeFileSync(join(second, 'haostudy-2026-12-12-0800-00.zip'), 'earlier on the same day');
  saveSomething(folder);
  tomorrow();
  await daily.look();
  expect(readdirSync(second).toSorted()).toEqual([
    'haostudy-2026-12-11-0900-00.zip',
    'haostudy-2026-12-12-0900-00.zip',
    'my own file.txt',
  ]);

  // The drive is not there, for example because it is unplugged.
  rmSync(drive, { recursive: true });
  saveSomething(folder);
  tomorrow();
  await daily.look();
  const { problem, second: copy } = await daily.status();
  expect(problem).toBeNull();
  expect(copy?.problem).toContain('does not exist');
  expect(existsSync(drive)).toBe(false);
  expect(backupsIn(folder.backups)).toHaveLength(3);

  mkdirSync(drive);
  await daily.look(true);
  expect(readdirSync(second)).toEqual(['haostudy-2026-12-13-0900-00.zip']);
  await daily.chooseSecond(null);
  expect((await daily.status()).second).toBeNull();
  expect(backupsIn(second)).toHaveLength(1);
});

it.each([
  ['a drive that is not there', '/nowhere/OneDrive/HaoStudy', 'does not exist'],
  ['a name without a drive', 'OneDrive', 'Name the whole folder'],
  ['a drive of Windows that is not there', 'Q:\\HaoStudy', /cannot be found|does not exist/],
])('refuses %s, and keeps the choice from before', async (_, path, reason) => {
  const { daily } = await lookAfter();
  const good = join(temporaryFolder().path, 'HaoStudy');
  await daily.chooseSecond(good);
  await expect(daily.chooseSecond(path)).rejects.toThrow(reason);
  expect((await daily.status()).second?.problem).toBeNull();
  expect(backupsIn(good)).toHaveLength(1);
  await daily.look(true);
  expect(existsSync('/nowhere')).toBe(false);
});

it('refuses a folder inside of the data, which goes away with it', async () => {
  const { folder, daily } = await lookAfter();
  await expect(daily.chooseSecond(folder.backups)).rejects.toThrow('inside of that');
});

it('makes complete backups that were restored on trial', async () => {
  const folder = await filledData();
  mkdirSync(folder.backups);
  for (const time of ['0800', '0900']) {
    writeFileSync(join(folder.backups, `haostudy-2026-01-05-${time}-00.zip`), '');
  }
  const daily = createDailyBackup(folder);
  const second = join(temporaryFolder().path, 'HaoStudy');
  await daily.chooseSecond(second);
  const { problem, last } = await daily.status();
  expect({ problem, isMade: last !== null }).toEqual({ problem: null, isMade: true });
  // Without the older one of the same day.
  expect(readdirSync(folder.backups)).toHaveLength(2);
  const [copy] = readdirSync(second);
  await withSource(join(second, copy!), async ({ db, contains }) => {
    expect(contains).toBe('everything');
    expect(db.prepare('SELECT count(*) AS n FROM concepts').get()?.n).toBeGreaterThan(0);
  });
});

it('gives up what it is making when the app stops, and calls that no failure', async () => {
  const folder = await filledData();
  const daily = createDailyBackup(folder);
  const look = daily.look();
  // The command makes the folder first.
  await expect.poll(() => existsSync(folder.backups), { timeout: 20_000 }).toBe(true);
  await daily.stop();
  await look;
  expect(backupsIn(folder.backups)).toEqual([]);
  expect(await daily.status()).toMatchObject({ last: null, problem: null });
  await daily.look();
  expect(backupsIn(folder.backups)).toEqual([]);
});

it('hears from the command why no backup could be made', async () => {
  const folder = await filledData();
  // Where a folder is expected.
  writeFileSync(folder.backups, '');
  const daily = createDailyBackup(folder);
  await daily.look();
  expect((await daily.status()).problem).toMatch(/\S/);
  rmSync(folder.backups);
  await daily.look(true);
  expect((await daily.status()).problem).toBeNull();
});
