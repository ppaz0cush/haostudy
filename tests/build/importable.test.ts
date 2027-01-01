import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { expect, it } from 'vitest';
import { makeImportable } from '../../tools/release/importable.ts';

/** Cloudflare refuses longer ones. */
const LIMIT = 100_000;
const schema = readdirSync('server/migrations')
  .toSorted()
  .map((file) => readFileSync(`server/migrations/${file}`, 'utf8'))
  .join('\n');

const quote = (text: string) => `'${text.replaceAll("'", "''")}'`;
const long = `It's "long":\n${'ü — 漢字 🧠 '.repeat(30_000)}`;
const note = 'BEGIN TRANSACTION;\nprintf("one line\\n");\r\nCOMMIT; -- \\r';
const compressed = Buffer.from(Array.from({ length: 150_000 }, (_, index) => (index * 7) % 256));
/** As SQLite's own program writes it: one statement for each row, however long. */
const exported = String.raw`PRAGMA foreign_keys=OFF;
BEGIN TRANSACTION;
CREATE TABLE IF NOT EXISTS "d1_migrations"(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE);
INSERT INTO d1_migrations VALUES(7,'0001_initial.sql');
${schema}
INSERT INTO drawings VALUES ('w', 'd', ${quote(JSON.stringify({ text: long }))}, NULL, '[]', ${quote(long)}, 'me', '', '', 3);
INSERT INTO drawings VALUES ('w', 'e', '{}', NULL, '[]', unistr('BEGIN TRANSACTION;\u000aprintf("one line\\n");\u000d\u000aCOMMIT; -- \\r'), 'me', '', '', 4);
INSERT INTO workspaces VALUES ('w', 'kept', 9007199254740993, '', 1, '', NULL, '', NULL, NULL);
INSERT INTO content_versions VALUES ('w', 'documents', 'c', 1, '', '', '', 150000, '[]', 5, X'${compressed.toString('hex')}');
INSERT INTO content_versions VALUES ('w', 'documents', 'c', 2, '', '', '', 5, '[]', 5, 'short');
PRAGMA writable_schema=ON;
CREATE TABLE IF NOT EXISTS sqlite_sequence(name,seq);
DELETE FROM sqlite_sequence;
INSERT INTO sqlite_sequence VALUES('d1_migrations',12);
PRAGMA writable_schema=OFF;
COMMIT;`;

it('makes a backup that Cloudflare can import, with exactly the same data', () => {
  const { statements } = makeImportable(exported);
  expect(Math.max(...statements.map((text) => Buffer.byteLength(text)))).toBeLessThan(LIMIT);
  // Wrangler would remove them.
  expect(statements.join('\n')).not.toMatch(/BEGIN TRANSACTION/i);

  const restored = new DatabaseSync(':memory:');
  restored.exec(`BEGIN;\n${statements.join('\n')}\nCOMMIT;`);
  expect(restored.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  const drawings = restored.prepare('SELECT content, plain_text FROM drawings').all();
  expect(JSON.parse(drawings[0]!.content as string)).toEqual({ text: long });
  expect(drawings.map((drawing) => drawing.plain_text)).toEqual([long, note]);
  const versions = restored.prepare('SELECT record FROM content_versions ORDER BY revision').all();
  expect(compressed.equals(versions[0]!.record as Uint8Array)).toBe(true);
  expect(versions[1]!.record).toBe('short');
  expect(
    restored.prepare("SELECT CAST(revision AS TEXT) AS n FROM workspaces WHERE id = 'w'").get()!.n,
  ).toBe('9007199254740993');
  // Otherwise the next migration could get the number of one that was applied before.
  expect(restored.prepare('SELECT seq FROM sqlite_sequence').get()!.seq).toBe(12);
  expect(
    restored.prepare("SELECT 1 FROM sqlite_schema WHERE name = 'restore_parts'").all(),
  ).toEqual([]);
});

it('notices what the export has changed or left out', () => {
  const { checks } = makeImportable(exported);
  const original = new DatabaseSync(':memory:', { defensive: false });
  original.exec(exported);
  const differences = () =>
    checks
      .filter(({ question, answer }) => {
        const { rows, bytes } = original.prepare(question).get()!;
        return rows !== answer.rows || bytes !== answer.bytes;
      })
      .map(({ answer }) => answer.name);

  original.exec('CREATE TABLE _cf_KV (key TEXT)');
  expect(differences()).toEqual([]);
  original.exec(String.raw`UPDATE drawings SET plain_text = replace(plain_text, '\n', char(10))`);
  original.exec('CREATE TABLE left_out (id TEXT)');
  expect(differences()).toEqual(['sqlite_schema', 'drawings']);
});

it('refuses an export that is not complete', () => {
  expect(() => makeImportable(exported.slice(0, exported.indexOf('漢字')))).toThrow();
  expect(() => makeImportable(exported.slice(0, -'COMMIT;'.length))).toThrow('not complete');
});
