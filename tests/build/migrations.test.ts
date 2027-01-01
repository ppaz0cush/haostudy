import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import {
  currentSchemaVersion,
  FIRST_SCHEMA_VERSION,
  migrateSnapshot,
  PARENTS_FIRST,
  type Migration,
  type WorkspaceSnapshot,
} from '@/contract';
import { openZip } from '@/data/zip';
import { STARTING_RECORDS } from '@/domain';
import { applyWithoutLoss } from '../../tools/release/try-migrations';
import { readRecords, readStored, readWorkspaces } from '../../tools/stored/records';

const files = readdirSync('server/migrations').toSorted();
const released = files.map((file) => readFileSync(`server/migrations/${file}`, 'utf8'));

/**
 * Every migration with its checksum. A database that has applied one never sees what is changed in it later: the app would
 * start, and every request would fail. So once a file is on the website, never change it, and write a
 * new one instead. A new one is added here, and as long as nobody else has used it, you may correct it and its checksum.
 */
const CHECKSUMS = {
  '0001_tech_and_life.sql': 'ce73bdeefbb9ece33857ecc97c6f8a4e591c92fd1eb903a42f67ac1f4cf4d144',
  '0002_letters_of_names.sql': 'd8e309f3a7704505132ebebfdc1a6d396157e99d697c93df1340e3089e6c75b7',
  '0003_other_names.sql': '743ef3aedaf119a4f2ce1d37464af834b2325d3343164668040ab878176ea49f',
  '0004_public_links.sql': '9271575a12cb1ae7888601917c69bc686e4aff0276d5e44576d55826cb7c08ab',
  '0005_private_pages.sql': '00e32e504265e01cba35cd929bd560265f474afb4494df50a156f6738e5534c7',
  '0006_render_memory.sql': '36cf1f2fde0ca5239e58c656fb619418896ad42bb37ef9138529f7b47e23325a',
};

interface Column {
  table: string;
  name: string;
  type: string;
  required: number;
  key: number;
}

/** As Cloudflare does: a whole file or nothing, and always with the checks for references. */
function apply(database: DatabaseSync, migrations: string[]): void {
  for (const sql of migrations) database.exec(`BEGIN;\n${sql}\nCOMMIT;`);
}

const listColumns = (database: DatabaseSync): Column[] =>
  database
    .prepare(
      `SELECT tables.name AS "table", columns.name, columns.type, columns."notnull" AS required, columns.pk AS key
       FROM sqlite_schema AS tables, pragma_table_info(tables.name) AS columns
       WHERE tables.type = 'table' ORDER BY tables.rowid, columns.cid`,
    )
    .all() as unknown as Column[];

const byTable = (columns: Column[]) =>
  Object.entries(Object.groupBy(columns, ({ table }) => table));

/** Two rows in each table, with a different value in every column, so that a mix-up is noticed. */
function fill(database: DatabaseSync): void {
  for (const [table, columns] of byTable(listColumns(database))) {
    const references = new Set(
      database
        .prepare('SELECT "from" AS name FROM pragma_foreign_key_list(?)')
        .all(table)
        .map(({ name }) => name),
    );
    for (const row of [1, 2]) {
      const values = columns!.map(({ name, type, required, key }, index): SQLInputValue => {
        const refersToSomething = key > 0 || references.has(name);
        // The second row has only what every row must have.
        if (row === 2 && !required && !key) return null;
        if (type === 'INTEGER') return key ? row : row * 100 + index;
        if (type === 'REAL') return row * 100 + index + 0.5;
        // In quotes, because some columns only accept JSON.
        return JSON.stringify(refersToSomething ? `row ${row}` : `${table}.${name} ${row}`);
      });
      // Some tables can only have one row.
      database
        .prepare(`INSERT OR IGNORE INTO "${table}" VALUES (${values.map(() => '?').join(', ')})`)
        .run(...values);
    }
  }
}

/** Every database that is in use somewhere has seen the first few migrations, and gets all others later. */
function tryWithData(migrations: string[]): void {
  for (let seen = 1; seen < migrations.length; seen++) {
    const database = new DatabaseSync(':memory:');
    apply(database, migrations.slice(0, seen));
    database.exec('PRAGMA foreign_keys = OFF');
    fill(database);
    database.exec('PRAGMA foreign_keys = ON');
    expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    for (const [table] of byTable(listColumns(database))) {
      const { rows } = database.prepare(`SELECT count(*) AS rows FROM "${table}"`).get()!;
      expect(rows, table).not.toBe(0);
    }
    migrations.slice(seen).forEach((sql, index) => {
      applyWithoutLoss(database, { name: files[seen + index] ?? 'The next one', sql });
    });
  }
}

/** The tables that are new in a migration and refer to older ones, each as "new -> old". */
function newReferences(migrations: string[]): string[] {
  const database = new DatabaseSync(':memory:');
  const found: string[] = [];
  let known: string[] = [];
  for (const sql of migrations) {
    apply(database, [sql]);
    const tables = byTable(listColumns(database)).map(([table]) => table);
    for (const table of tables.filter((one) => known.length > 0 && !known.includes(one))) {
      const references = database
        .prepare('SELECT DISTINCT "table" AS target FROM pragma_foreign_key_list(?)')
        .all(table);
      for (const { target } of references) {
        if (known.includes(String(target))) found.push(`${table} -> ${String(target)}`);
      }
    }
    known = tables;
  }
  return found.toSorted();
}

/**
 * Cloudflare looks for the exact word to find the end of a trigger, and does not find it after a line that ends as in
 * Windows. SQLite does not care, so it would only fail in production (cloudflare/workers-sdk#15314).
 */
const hasTriggersForCloudflare = (sql: string) =>
  !sql.includes('\r') &&
  sql
    .split(/\bCREATE\s+TRIGGER\b/i)
    .slice(1)
    .every((trigger) => /\bBEGIN\b/i.exec(trigger)?.[0] === 'BEGIN');

/** Small backups of earlier versions that have the same data twice: `data.json` of Tech for the app, and the whole database. */
const EXAMPLES = 'src/data/earlier-versions';
const examples = await Promise.all(
  readdirSync(EXAMPLES)
    .filter((file) => file.endsWith('.zip'))
    .map(async (file) => {
      const entries = await openZip(new Blob([readFileSync(`${EXAMPLES}/${file}`)]));
      const read = async (path: string) => (await entries.get(path)?.())?.text();
      return { file, data: await read('tech/data.json'), sql: await read('database.sql') };
    }),
);

type Records = WorkspaceSnapshot & { schemaVersion: number };

/**
 * What the user has stored is upgraded in two places: in the database by a migration here, and in backups, unsaved
 * changes and the history by the one in `src/contract/migrations.ts`. Both have to come to the same result.
 */
function compareBothUpgrades(
  example: { data: string; sql: string },
  migrations: readonly { file: string; sql: string }[],
  next: readonly Migration[] = [],
): void {
  const database = new DatabaseSync(':memory:');
  database.exec(example.sql);
  const applied = database.prepare('SELECT name FROM d1_migrations').all();
  const waiting = migrations.filter(({ file }) => !applied.some(({ name }) => name === file));
  apply(
    database,
    waiting.map(({ sql }) => sql),
  );
  const inDatabase = readRecords(database, readWorkspaces(database)[0]!.id);

  const { schemaVersion, ...data } = JSON.parse(example.data) as Records;
  const upgraded = migrateSnapshot(
    migrateSnapshot(data, schemaVersion),
    currentSchemaVersion(),
    next,
  );
  const inBackup = { ...upgraded, ...upgraded.collections };

  for (const table of PARENTS_FIRST) {
    // Where the file is in the archive is no property of a record.
    const inOrder = (records: readonly { id: string }[]) =>
      records
        .map((record) => ({ ...record, path: undefined }))
        .toSorted((a, b) => (a.id < b.id ? -1 : 1));
    expect(
      inOrder(readStored(inDatabase, table)),
      `${table}: what the database makes of old data (received), and what a backup makes of it (expected)`,
    ).toStrictEqual(inOrder(inBackup[table]));
  }
}

/**
 * The version before has to understand what the new one stores: that is what makes it possible to take back a change without
 * losing what was written since (docs/maintenance.md). So a changed meaning is a new property, and the old one stays.
 */
function expectOnlyAdditions(example: { data: string }, next: readonly Migration[] = []): void {
  const { schemaVersion, ...data } = JSON.parse(example.data) as Records;
  const upgraded = migrateSnapshot(
    migrateSnapshot(data, schemaVersion),
    currentSchemaVersion(),
    next,
  );
  const [before, after] = [data, upgraded].map((all) => ({ ...all, ...all.collections }));
  for (const table of PARENTS_FIRST) {
    const records = before![table] ?? [];
    const ids = new Set(records.map(({ id }) => id));
    expect(
      after![table].filter(({ id }) => ids.has(id)),
      `${table}: what is stored may only grow`,
    ).toMatchObject(records);
  }
}

describe('migrations', () => {
  it('are not changed any more once they were applied', () => {
    const present = files.map((file, index) => [
      file,
      createHash('sha256').update(released[index]!).digest('hex'),
    ]);
    expect(Object.fromEntries(present)).toEqual(CHECKSUMS);
  });

  describe('and those of the data format', () => {
    const complete = examples.flatMap(({ file, data, sql }) =>
      data && sql ? [{ file, data, sql }] : [],
    );
    const all = files.map((file, index) => ({ file, sql: released[index]! }));

    it.each(complete)('come to the same result with $file', (example) => {
      compareBothUpgrades(example, all);
    });

    it('are tried with a database of every version', () => {
      const count = currentSchemaVersion() - FIRST_SCHEMA_VERSION + 1;
      const versions = Array.from({ length: count }, (_, index) => FIRST_SCHEMA_VERSION + index);
      const found = complete.map(({ data }) => (JSON.parse(data) as Records).schemaVersion);
      expect(new Set(found)).toEqual(new Set(versions));
    });

    it.each(complete)('only add something to $file', (example) => {
      expectOnlyAdditions(example);
    });

    it.each(complete)('are let through by a release that has the database of $file', ({ sql }) => {
      const database = new DatabaseSync(':memory:');
      database.exec(sql);
      const applied = database.prepare('SELECT name FROM d1_migrations').all();
      const waiting = all.filter(({ file }) => !applied.some(({ name }) => name === file));
      for (const { file, sql: next } of waiting) {
        applyWithoutLoss(database, { name: file, sql: next });
      }
    });

    it('may add a property, and not change or rename one', () => {
      const change = (concepts: (record: object) => object): Migration[] => [
        { version: currentSchemaVersion() + 1, description: 'A change', tables: { concepts } },
      ];
      const [example] = complete;
      const refused = /concepts: what is stored may only grow/;
      expectOnlyAdditions(
        example!,
        change((concept) => ({ source: '', ...concept })),
      );
      expect(() =>
        expectOnlyAdditions(
          example!,
          change((concept) => ({ ...concept, status: 'open' })),
        ),
      ).toThrow(refused);
      expect(() =>
        expectOnlyAdditions(
          example!,
          change(({ missed, ...concept }: { missed?: string }) => ({ ...concept, gaps: missed })),
        ),
      ).toThrow(refused);
    });

    it('cannot change something in one place only', () => {
      const sql = "UPDATE concepts SET status = 'open' WHERE status = 'learning';";
      const withDatabase = [...all, { file: 'next.sql', sql }];
      const inFormat: Migration[] = [
        {
          version: currentSchemaVersion() + 1,
          description: 'Concepts to learn are called open',
          tables: {
            concepts: (concept: { status?: string }) =>
              concept.status === 'learning' ? { ...concept, status: 'open' } : concept,
          },
        },
      ];
      const [example] = complete;
      expect(() => compareBothUpgrades(example!, withDatabase, inFormat)).not.toThrow();
      expect(() => compareBothUpgrades(example!, withDatabase)).toThrow(/^concepts: /);
      expect(() => compareBothUpgrades(example!, all, inFormat)).toThrow(/^concepts: /);
    });
  });

  it('have triggers that Cloudflare understands', () => {
    expect(released.join('\n')).toMatch(/CREATE TRIGGER/);
    expect(released.every(hasTriggersForCloudflare)).toBe(true);
    const trigger = 'CREATE TRIGGER t AFTER DELETE ON files BEGIN SELECT 1; END;';
    expect(hasTriggersForCloudflare(trigger)).toBe(true);
    expect(hasTriggersForCloudflare(trigger.toLowerCase())).toBe(false);
    expect(hasTriggersForCloudflare(trigger.replace('BEGIN ', 'BEGIN\r\n'))).toBe(false);
  });

  it('keep everything that was in the database before', () => {
    tryWithData(released);
  });

  const add = 'ALTER TABLE topics ADD COLUMN icon TEXT;';
  const rebuild = (select: string) => `
    CREATE TABLE new_settings (name TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL) STRICT;
    INSERT INTO new_settings SELECT ${select} FROM settings;
    DROP TABLE settings;
    ALTER TABLE new_settings RENAME TO settings;`;

  it('may add something', () => {
    expect(() => tryWithData([...released, add, rebuild('name, value, updated_at')])).not.toThrow();
  });

  it('may only take away what they name', () => {
    const drop = 'DROP TABLE known_browsers;';
    expect(() => tryWithData([...released, drop])).toThrow(
      'The next one loses or changes the table known_browsers',
    );
    const named = `-- loses: known_browsers, concepts.missed\n${drop}
      ALTER TABLE concepts DROP COLUMN missed;`;
    expect(() => tryWithData([...released, named])).not.toThrow();
  });

  it('give Tech and Life what the app gives them as well', () => {
    const database = new DatabaseSync(':memory:');
    apply(database, released);
    const workspaces = readWorkspaces(database);
    expect(workspaces.map(({ status }) => status).toSorted()).toEqual(['current', 'current-life']);
    for (const { id, status } of workspaces) {
      const records = readRecords(database, id);
      const start = STARTING_RECORDS[status === 'current' ? 'tech' : 'life'];
      for (const table of PARENTS_FIRST) {
        const expected: readonly { id: string }[] =
          table in start ? start[table as keyof typeof start] : [];
        const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : 1);
        expect(readStored(records, table).toSorted(byId), `${table} of ${status}`).toEqual(
          expected.toSorted(byId),
        );
      }
    }
  });

  it('leave a database in which the version before can still delete everything', () => {
    // It does not know a table that is new, and the database refuses to delete what somebody still refers to. Leave out REFERENCES, which
    // only the rules in `src/domain` look after then. If that is impossible, say in docs/database.md what does not work after going back.
    expect(newReferences(released)).toEqual([]);
  });

  it.each([
    ['removes rows', 'DELETE FROM practice_results WHERE previous_rating IS NULL;'],
    ['mixes up columns', rebuild('name, updated_at, value')],
    ['removes a column', 'ALTER TABLE relationships DROP COLUMN note;'],
    ['leaves references to nothing', 'PRAGMA defer_foreign_keys = ON; DELETE FROM topics;'],
  ])('are refused when one %s', (_, sql) => {
    expect(() => tryWithData([...released, add, sql])).toThrow();
  });
});
