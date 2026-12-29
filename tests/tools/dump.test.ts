import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { expect, it, onTestFinished } from 'vitest';
import { loadDump, writeDump } from '../../tools/backup/dump.ts';
import { AWKWARD_TEXT } from './awkward-content.ts';

const SCHEMA = `
CREATE TABLE "odd ""name""" (id INTEGER PRIMARY KEY, "or""der" ANY) STRICT;
CREATE INDEX odd_by_order ON "odd ""name""" ("or""der") WHERE id > 1;
CREATE TABLE child (a TEXT, b INTEGER REFERENCES "odd ""name""" (id), PRIMARY KEY (a, b)) STRICT, WITHOUT ROWID;
CREATE TABLE sessions (id TEXT PRIMARY KEY) STRICT;
CREATE VIEW both AS SELECT * FROM child JOIN "odd ""name""" ON b = id;
CREATE TRIGGER never BEFORE DELETE ON child BEGIN SELECT RAISE(ABORT, 'no'); END;
`;

/** Node 22 cuts a text at this character when it reads it. The server refuses such texts, so none is ever stored. */
const isCut =
  new DatabaseSync(':memory:').prepare("SELECT 'a' || char(0) AS text").get()!.text === 'a';

const VALUES: SQLInputValue[] = [
  ...AWKWARD_TEXT.filter((text) => !(isCut && text.includes('\0'))),
  '',
  '1',
  null,
  1n,
  1,
  9_007_199_254_740_993n,
  -9_223_372_036_854_775_808n,
  0.1 + 0.2,
  1055.0833333333335,
  1e21,
  5e-324,
  1.7976931348623157e308,
  Infinity,
  -Infinity,
  new Uint8Array(),
  Uint8Array.from({ length: 256 }, (_, index) => index),
];

it('becomes exactly the same database again', () => {
  const folder = mkdtempSync(join(tmpdir(), 'haostudy-tools-'));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  const db = new DatabaseSync(join(folder, 'first.sqlite'));
  db.exec(SCHEMA);
  const insert = db.prepare('INSERT INTO "odd ""name""" VALUES (?, ?)');
  for (const [index, value] of VALUES.entries()) insert.run(index, value);
  // A parameter would become a whole number.
  db.exec(`INSERT INTO "odd ""name""" VALUES (100, 2.0), (101, -0.0)`);
  db.exec(`INSERT INTO child VALUES ('x', 3); INSERT INTO sessions VALUES ('hash-of-a-key')`);
  const file = join(folder, 'database.sql');
  writeDump(db, file);
  const sql = readFileSync(file, 'utf8');
  expect(sql).not.toContain('hash-of-a-key');
  loadDump(sql, join(folder, 'second.sqlite'));

  const again = new DatabaseSync(join(folder, 'second.sqlite'));
  const everything = (from: DatabaseSync) => ({
    // As bytes, because printing a number or a text could hide a difference.
    rows: from
      .prepare(
        `SELECT id, typeof("or""der") AS type, hex(CAST("or""der" AS BLOB)) AS bytes FROM "odd ""name""" ORDER BY id`,
      )
      .all(),
    joined: from.prepare('SELECT a, b, id FROM both').all(),
    schema: from.prepare('SELECT type, name, sql FROM sqlite_schema ORDER BY name').all(),
  });
  expect(everything(again)).toEqual(everything(db));
  const numbers = again.prepare('SELECT "or""der" AS value FROM "odd ""name""" WHERE id = ?');
  for (const [index, value] of VALUES.entries()) {
    if (typeof value === 'number') expect(numbers.get(index)!.value).toBe(value);
  }
  expect(numbers.get(101)!.value).toBe(-0);
  db.close();
  again.close();
});

it('leaves no key in what Wrangler has exported', () => {
  const folder = mkdtempSync(join(tmpdir(), 'haostudy-tools-'));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  const file = join(folder, 'database.sqlite');
  loadDump(
    `PRAGMA defer_foreign_keys=TRUE;
     CREATE TABLE sessions (id TEXT PRIMARY KEY);
     INSERT INTO "sessions" ("id") VALUES('hash-of-a-key');`,
    file,
  );
  expect(readFileSync(file).includes('hash-of-a-key')).toBe(false);
});

it('refuses SQL that reaches for other databases, and leaves them as they are', () => {
  const folder = mkdtempSync(join(tmpdir(), 'haostudy-tools-'));
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }));
  const notes = new DatabaseSync(join(folder, 'notes.sqlite'));
  onTestFinished(() => notes.close());
  notes.exec("CREATE TABLE documents (id TEXT); INSERT INTO documents VALUES ('mine')");

  for (const sql of [
    `ATTACH '${join(folder, 'notes.sqlite')}' AS notes; DELETE FROM notes.documents;`,
    `CREATE TABLE a (b TEXT); VACUUM INTO '${join(folder, 'new.sqlite')}';`,
  ]) {
    expect(() => loadDump(sql, join(folder, 'database.sqlite'))).toThrow('authoriz');
  }
  expect(notes.prepare('SELECT id FROM documents').all()).toEqual([{ id: 'mine' }]);
  expect(existsSync(join(folder, 'new.sqlite'))).toBe(false);
});
