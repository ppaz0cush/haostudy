import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, onTestFinished, vi } from 'vitest';
import { writeDump } from '../../tools/backup/dump.ts';
import { withSource } from '../../tools/places.ts';
import { makeImportable } from '../../tools/release/importable.ts';
import { readMigrationFiles } from '../../tools/release/try-migrations.ts';
import { compare } from '../../tools/stored/compare.ts';
import { filledData, temporaryFolder } from './temporary-data.ts';

/** What is said about a file before the result of a command. */
function listen(): () => string {
  const said = vi.spyOn(process.stderr, 'write').mockReturnValue(true);
  onTestFinished(() => said.mockRestore());
  return () => said.mock.calls.map(([text]) => String(text)).join('');
}

it('reads what a release has stored, without a warning', async () => {
  const folder = await filledData();
  const file = join(temporaryFolder().path, 'backup.sql');
  const heard = listen();
  await withSource(folder.path, async (stored) => {
    writeDump(stored.db, file);
    writeFileSync(file, makeImportable(readFileSync(file, 'utf8')).statements.join('\n'));
    await withSource(file, async (copy) =>
      expect(await compare(stored, copy, 'everything')).toMatchObject({
        isSame: true,
        files: null,
      }),
    );
  });
  expect(heard()).toBe('');
});

it('warns about the usual export of Wrangler', async () => {
  const file = join(temporaryFolder().path, 'export.sql');
  const [{ sql: tables }] = readMigrationFiles() as [{ sql: string }];
  const start = 'PRAGMA defer_foreign_keys=TRUE;\n';
  writeFileSync(file, start + tables.slice(tables.indexOf('CREATE TABLE')));
  const heard = listen();
  await withSource(file, async () => Promise.resolve());
  expect(heard()).toContain('does not keep every text');
});

it('refuses a file that has nothing to do with HaoStudy', async () => {
  const file = join(temporaryFolder().path, 'other.sql');
  writeFileSync(file, 'CREATE TABLE recipes (id TEXT);');
  await expect(withSource(file, async () => Promise.resolve())).rejects.toThrow(
    'contains no data of HaoStudy',
  );
});
