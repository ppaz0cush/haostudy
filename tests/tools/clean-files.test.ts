import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { cleanFiles } from '../../tools/commands/clean-files.ts';
import { copyDatabase } from '../../tools/data/copies.ts';
import { databaseIn, persistedIn, type DataFolder } from '../../tools/data/folder.ts';
import { keyOfFile } from '../../tools/data/runtime.ts';
import { openLocal } from '../../tools/stored/local.ts';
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

it('deletes what was taken out of a text, once nothing has used it for 30 days', async () => {
  const folder = await filledData();
  const unshown = sha256Of('unshown');
  await withRuntime(folder, async ({ db, files }) => {
    await files.put(keyOfFile(unshown), 'unshown');
    await db.batch([
      db.prepare("INSERT INTO files VALUES (?, 7, '2020-01-01T00:00:00.000Z')").bind(unshown),
      db
        .prepare(
          `INSERT INTO attachments SELECT id, 'att_unshown', 'unshown.txt', 'text/plain', 7, ?, created_at, 0
           FROM workspaces WHERE status = 'current'`,
        )
        .bind(unshown),
    ]);
  });
  makeFilesOld(folder);
  const query = async (sql: string) => {
    const { db, close } = await openLocal(folder);
    const rows = db.prepare(sql).all();
    await close();
    return rows;
  };
  const RECORDS = `SELECT id, sha256 FROM attachments
    WHERE workspace_id = (SELECT id FROM workspaces WHERE status = 'current') ORDER BY id`;
  const PUT_ASIDE = `SELECT * FROM attachments
    WHERE workspace_id = (SELECT id FROM workspaces WHERE status = 'kept') ORDER BY id`;
  const HEAD = "SELECT head FROM workspaces WHERE status = 'current'";
  const before = await query(RECORDS);
  const putAside = await query(PUT_ASIDE);
  const head = await query(HEAD);
  const contents = await listFiles(folder);

  // Nobody knows since when, so the first time it only notes them.
  const first = await clean(folder, 'yes');
  expect(first).toMatchObject({
    data: { files: [], waiting: [{ id: 'att_copy' }, { id: 'att_unshown' }], deleted: false },
  });
  expect(await query(RECORDS)).toEqual(before);

  const note = join(folder.state, 'unused-since.json');
  writeFileSync(note, readFileSync(note, 'utf8').replaceAll(/"20\d\d-/g, '"2020-'));
  // The image in a text has the same content as the copy, so both stay.
  expect(await clean(folder, 'yes')).toMatchObject({
    data: { files: [{ name: 'unshown.txt' }], waiting: [], deleted: true },
  });
  expect(await query(RECORDS)).toEqual(before.filter(({ id }) => id !== 'att_unshown'));
  expect(await listFiles(folder)).toEqual(contents.filter((key) => key !== keyOfFile(unshown)));

  // Browsers with a copy of the records load them again. Data that was put aside is not touched.
  expect(await query(HEAD)).not.toEqual(head);
  expect(putAside).not.toEqual([]);
  expect(await query(PUT_ASIDE)).toEqual(putAside);
});

it.each([
  ['Draft', 'draft-current'],
  ['the Wiki', 'current-wiki'],
  ['Tech', 'current-tech'],
  ['Life', 'current-life'],
])('deletes what nothing in %s uses, and leaves what only that still shows', async (_, status) => {
  const folder = await filledData();
  const add = async (name: string, ...statuses: string[]) => {
    const sha256 = sha256Of(name);
    await withRuntime(folder, async ({ files }) => {
      await files.put(keyOfFile(sha256), name);
    });
    changeByHand(folder, "INSERT INTO files VALUES (?, 1, '2020-01-01T00:00:00.000Z')", sha256);
    const record = `INSERT INTO attachments SELECT id, 'att_${name}', ?, 'text/plain', 1, ?, created_at, 0
      FROM workspaces WHERE status = ?`;
    for (const each of statuses) changeByHand(folder, record, name, sha256, each);
  };
  // A backup was restored in both, and only this one still shows the image.
  await add('shown', 'current', status);
  await add('unshown', status);
  changeByHand(
    folder,
    `INSERT INTO documents (workspace_id, id, format, format_version, blocks, plain_text, created_at, updated_at, revision, written_by)
     SELECT id, 'doc_shows', 'blocknote', 1, ?, '', created_at, created_at, 1, 'browser' FROM workspaces WHERE status = ?`,
    JSON.stringify([{ type: 'image', props: { url: 'attachment:att_shown' } }]),
    status,
  );
  makeFilesOld(folder);

  await clean(folder, 'yes');
  const note = join(folder.state, 'unused-since.json');
  writeFileSync(note, readFileSync(note, 'utf8').replaceAll(/"20\d\d-/g, '"2020-'));
  expect(await clean(folder, 'yes')).toMatchObject({
    data: { files: [{ name: 'unshown' }], waiting: [], deleted: true },
  });
  const { db, close } = await openLocal(folder);
  const left = db.prepare(
    `SELECT a.id FROM attachments a JOIN workspaces w ON w.id = a.workspace_id WHERE w.status = ?`,
  );
  expect(left.all(status)).toEqual([{ id: 'att_shown' }]);
  await close();
  expect(await listFiles(folder)).toContain(keyOfFile(sha256Of('shown')));
});
