import { createHash } from 'node:crypto';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { cleanFiles } from '../../tools/commands/clean-files.ts';
import { copyDatabase } from '../../tools/data/copies.ts';
import { databaseIn, persistedIn, type DataFolder } from '../../tools/data/folder.ts';
import { keyOfFile } from '../../tools/data/runtime.ts';
import { changeByHand, filledData, withRuntime } from './temporary-data.ts';

const sha256Of = (text: string) => createHash('sha256').update(text).digest('hex');

const listFiles = (folder: DataFolder) =>
  withRuntime(folder, async ({ files }) => (await files.list()).objects.map(({ key }) => key));

/** Pretends that every file was stored in the year 2020, because only old ones are deleted. */
function makeFilesOld(folder: DataFolder): void {
  const place = join(persistedIn(folder.state), 'r2/miniflare-R2BucketObject');
  const name = readdirSync(place).find((file) => /^[0-9a-f]+\.sqlite$/.test(file))!;
  const db = new DatabaseSync(join(place, name));
  db.exec(`UPDATE _mf_objects SET uploaded = ${Date.parse('2020-01-01')}`);
  db.close();
}

const clean = (folder: DataFolder, ...options: string[]) =>
  cleanFiles.run({
    words: [],
    option: (name) => (name === 'data' ? folder.path : undefined),
    has: (name) => options.includes(name),
  });

it('deletes old files that nothing uses, only when it was told to, and no others', async () => {
  const folder = await filledData();
  const used = await listFiles(folder);
  const [unused, copied, fresh] = ['unused', 'in a copy', 'fresh'] as const;
  const add = (texts: readonly string[]) =>
    withRuntime(folder, async ({ db, files }) => {
      for (const text of texts) {
        await files.put(keyOfFile(sha256Of(text)), text);
        await db
          .prepare("INSERT INTO files VALUES (?, 1, '2020-01-01T00:00:00.000Z')")
          .bind(sha256Of(text))
          .run();
      }
    });
  await add([unused, copied]);
  makeFilesOld(folder);
  await add([fresh]);

  // Only a copy from before an update still knows a record with this file.
  const attach = `UPDATE attachments SET sha256 = ? WHERE id = 'att_notes'`;
  const before = new DatabaseSync(databaseIn(folder.state));
  const { sha256 } = before.prepare("SELECT sha256 FROM attachments WHERE id = 'att_notes'").get()!;
  before.close();
  changeByHand(folder, attach, sha256Of(copied));
  await copyDatabase(databaseIn(folder.state), join(folder.copies, '2026-01-01.sqlite'));
  changeByHand(folder, attach, sha256!);

  const listed = { files: [expect.objectContaining({ sha256: sha256Of(unused) })] };
  expect(await clean(folder)).toMatchObject({ data: { ...listed, deleted: false } });
  expect(await listFiles(folder)).toHaveLength(used.length + 3);

  expect(await clean(folder, 'yes')).toMatchObject({ data: { ...listed, deleted: true } });
  expect((await listFiles(folder)).toSorted()).toEqual(
    [...used, keyOfFile(sha256Of(copied)), keyOfFile(sha256Of(fresh))].toSorted(),
  );
  expect(await clean(folder, 'yes')).toMatchObject({ data: { files: [] } });
});
