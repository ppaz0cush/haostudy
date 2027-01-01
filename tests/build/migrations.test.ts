import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import {
  currentSchemaVersion,
  migrateSnapshot,
  PARENTS_FIRST,
  type Migration,
  type TableName,
  type WorkspaceSnapshot,
} from '@/contract';
import { openZip } from '@/data/zip';
import { applyWithoutLoss } from '../../tools/release/try-migrations';
import { readRecords, readStored, readWorkspaces } from '../../tools/stored/records';

const files = readdirSync('server/migrations').toSorted();
const released = files.map((file) => readFileSync(`server/migrations/${file}`, 'utf8'));

/**
 * Every migration with its checksum. A database that has applied one never sees what is changed in it later: the app would
 * start, and every request would fail. So once a file is on `main` or was used with real data, never change it, and write a
 * new one instead. A new one is added here, and as long as only you have used it, you may correct it and its checksum.
 */
const CHECKSUMS = {
  '0001_initial.sql': '2570ba99e3318d74ad03700d4bacf61f1f854a18f6032ae8d1e9dc8f1c09fac9',
  '0002_search_texts.sql': 'a838cd5a8ee309b2c36409f7d25be34022e8bd1771036cd60d005c70f7fa5774',
  '0003_templates.sql': '1abe31f3787564a35ed54af245859073b7b1e401bd960524d82b96ccf6719ee4',
  '0004_interview.sql': '6e5b64fff48230d19f664f85d6aed150f7745e697e07754d500b33a2d12ae151',
  '0005_link_match.sql': 'd887e4a0940b0ad6e5f55d9ed7265ae77975f53997967e59d19e65b972349f7c',
  '0006_advanced_filter.sql': '101e47453ee9dcfdfabd6f9dc8c179b616cc93797e42fe0386ce8ee077c49352',
  '0007_subpages.sql': '08a65fe879b03e8c269ff57773f5c62136a745134936c316c1f674ab048dfc70',
  '0008_first_views.sql': 'c5782776fcb99fe5b5f11533114b16d00a70465e8f542c8cb0af775bc4eb89fb',
  '0009_ai_connections.sql': 'ee3e879f52dd32c42af3e10cd92b118d10e221de1308f187a57b7944715fc84e',
  '0011_ai_activity.sql': '55dc5437fd317352aff4427b9b88fa56774331d72b13bfe7cb99ba01072cb654',
  '0012_who_has_undone.sql': 'ecfa2b7b80cf5af7dc2b370d4db152996910b578f9f5361b610f452781401c3f',
  '0013_board_priority.sql': 'b2e06fd778a88ce1b3480eec4987b38a580b88cbd570d3007f700b1d210c4d2a',
  '0014_board_frames.sql': '412f3590a8429cd5c2df59882a800505ddf1862b0932696708c8a05e6a2b11d2',
  '0015_board_drawings.sql': '76025b192e390ed24e6e843587a4109b7637f38e6a5d1abf33f07678aa34a211',
  '0016_draft.sql': '01eeb07f6db1c424574db832a03f153c422fd2dbac9a350f73014ec492ebd140',
  '0017_view_display.sql': 'b2afef2dbf4d7b10fbcfe6a6160edb5fdac275b42951f9026b929c8e2a32bfdb',
  '0018_render.sql': '77a12de54359b19371c7412c73b62fe69307abdba78ea841a5e908315ea5c211',
  '0019_wiki.sql': '96b22819bf0f8d52d15b0da3f8831ed5a5406336093bec30f97ca0518461bd37',
  '0020_dates_and_template_topics.sql':
    'cdf2a207245797d44fc88e4229085a5400361dae0303563f0f960ba7b46df4f3',
  '0021_mindmaps.sql': '97141d7f12e72b4b87a1a3bef44529370d89be070dcf3b3f1da04cf6036ce2c9',
  '0022_one_model.sql': '3fcc0265d0a18227bd3f917c8934b99e9284d2b0eca54b0b47cdb1a559468307',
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

/** Small backups of earlier versions that have the same data twice: `data.json` for the app, and the whole database. */
const EXAMPLES = 'src/data/earlier-versions';
const examples = await Promise.all(
  readdirSync(EXAMPLES)
    .filter((file) => file.endsWith('.zip'))
    .map(async (file) => {
      const entries = await openZip(new Blob([readFileSync(`${EXAMPLES}/${file}`)]));
      const read = async (path: string) => (await entries.get(path)?.())?.text();
      return { file, data: await read('data.json'), sql: await read('database.sql') };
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
/**
 * What was given up for good although data is only supposed to grow, because nobody had ever used it and the user asked for
 * it: the links to other websites (version 14). Add nothing here that has a value in anybody's data.
 */
const GIVEN_UP: { readonly [K in TableName]?: readonly string[] } = {
  concepts: ['references'],
  questions: ['references'],
};

function expectOnlyAdditions(example: { data: string }, next: readonly Migration[] = []): void {
  const { schemaVersion, ...data } = JSON.parse(example.data) as Records;
  const upgraded = migrateSnapshot(
    migrateSnapshot(data, schemaVersion),
    currentSchemaVersion(),
    next,
  );
  const [before, after] = [data, upgraded].map((all) => ({ ...all, ...all.collections }));
  for (const table of PARENTS_FIRST) {
    const givenUp = GIVEN_UP[table] ?? [];
    const records = (before![table] ?? []).map(
      (record) =>
        Object.fromEntries(
          Object.entries(record).filter(([name]) => !givenUp.includes(name)),
        ) as typeof record,
    );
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

    it('are tried with a database of every version since there is one', () => {
      const versions = Array.from({ length: currentSchemaVersion() - 5 }, (_, index) => index + 6);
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
      const change = (questions: (record: object) => object): Migration[] => [
        { version: currentSchemaVersion() + 1, description: 'A change', tables: { questions } },
      ];
      const [example] = complete;
      const refused = /questions: what is stored may only grow/;
      expectOnlyAdditions(
        example!,
        change((question) => ({ askedBy: '', ...question })),
      );
      expect(() =>
        expectOnlyAdditions(
          example!,
          change((question) => ({ ...question, status: 'open' })),
        ),
      ).toThrow(refused);
      expect(() =>
        expectOnlyAdditions(
          example!,
          change(({ note, ...question }: { note?: string }) => ({ ...question, remark: note })),
        ),
      ).toThrow(refused);
    });

    it('cannot change something in one place only', () => {
      const sql = "UPDATE questions SET status = 'open' WHERE status = 'new';";
      const withDatabase = [...all, { file: 'next.sql', sql }];
      const inFormat: Migration[] = [
        {
          version: currentSchemaVersion() + 1,
          description: 'New questions are called open',
          tables: {
            questions: (question: { status?: string }) =>
              question.status === 'new' ? { ...question, status: 'open' } : question,
          },
        },
      ];
      const [example] = complete;
      expect(() => compareBothUpgrades(example!, withDatabase, inFormat)).not.toThrow();
      expect(() => compareBothUpgrades(example!, withDatabase)).toThrow(/^questions: /);
      expect(() => compareBothUpgrades(example!, all, inFormat)).toThrow(/^questions: /);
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
    const drop = 'DROP TABLE concept_references;';
    expect(() => tryWithData([...released, drop])).toThrow(
      'The next one loses or changes the table concept_references',
    );
    const named = `-- loses: concept_references, questions.difficulty\n${drop}
      ALTER TABLE questions DROP COLUMN difficulty;`;
    expect(() => tryWithData([...released, named])).not.toThrow();
  });

  it('give the Wiki a workspace of its own, which the version before never takes for the main one', () => {
    const statuses = (database: DatabaseSync, condition: string) =>
      database
        .prepare(`SELECT status FROM workspaces WHERE ${condition} ORDER BY status`)
        .all()
        .map(({ status }) => String(status));
    const example = examples.find(({ file, sql }) => sql && file.includes('18'))!;
    const database = new DatabaseSync(':memory:');
    database.exec(example.sql!);
    const applied = database.prepare('SELECT name FROM d1_migrations').all();
    const wiki = files.indexOf('0019_wiki.sql');
    const before = released.filter(
      (_, index) => index < wiki && !applied.some(({ name }) => name === files[index]),
    );
    apply(database, before);
    const present = statuses(database, 'true');
    expect(present).toEqual(expect.arrayContaining(['current', 'draft-current']));
    applyWithoutLoss(database, { name: files[wiki]!, sql: released[wiki]! });

    expect(statuses(database, 'true')).toEqual([...present, 'current-wiki'].toSorted());
    // This is how that version looks for the main workspace and Draft.
    expect(statuses(database, "status LIKE '%current'")).toEqual(['current', 'draft-current']);
    // What reads the records only knows the newest tables.
    apply(database, released.slice(wiki + 1));
    const { id } = readWorkspaces(database).find(({ status }) => status === 'current-wiki')!;
    const records = readRecords(database, id);
    expect(PARENTS_FIRST.filter((table) => readStored(records, table).length > 0)).toEqual([]);
    const second = `INSERT INTO workspaces (id, status, revision, head, log_revision, log_head, created_at)
      SELECT 'wsp_2', status, 1, 'a', 1, 'a', created_at FROM workspaces WHERE id = '${id}'`;
    expect(() => database.exec(second)).toThrow('UNIQUE');
  });

  it('give Tech and Life workspaces of their own, with kinds of line, and leave the others as they are', () => {
    const database = new DatabaseSync(':memory:');
    const added = files.indexOf('0022_one_model.sql');
    apply(database, released.slice(0, added));
    const others = () =>
      database
        .prepare(
          "SELECT id, status, revision, head FROM workspaces WHERE status NOT LIKE '%-tech' AND status NOT LIKE '%-life' ORDER BY id",
        )
        .all();
    const before = others();
    applyWithoutLoss(database, { name: files[added]!, sql: released[added]! });
    expect(others()).toEqual(before);

    const kindsIn = (status: string) =>
      database
        .prepare(
          `SELECT t.id FROM relationship_types t JOIN workspaces w ON w.id = t.workspace_id
           WHERE w.status = ? ORDER BY t.sort_order`,
        )
        .all(status)
        .map(({ id }) => String(id));
    expect(kindsIn('current-life')).toEqual(kindsIn('draft-current'));
    expect(kindsIn('current-tech')).toEqual([...kindsIn('draft-current'), 'rlt_asks-about']);
    // Both versions before look for their main workspace like this.
    for (const old of ["status = 'current'", "status LIKE '%current'"]) {
      const found = database.prepare(`SELECT status FROM workspaces WHERE ${old}`).all();
      expect(found.map(({ status }) => status)).toEqual(
        old.includes('LIKE') ? ['draft-current'] : [],
      );
    }
    for (const space of ['tech', 'life']) {
      expect(() =>
        database.exec(
          `INSERT INTO workspaces (id, status, revision, head, log_revision, log_head, created_at)
           VALUES ('wsp_2', 'current-${space}', 1, 'a', 1, 'a', '')`,
        ),
      ).toThrow('UNIQUE');
    }
  });

  it('leave a database in which the version before can still delete everything', () => {
    // It does not know a table that is new, and the database refuses to delete what somebody still refers to. Leave out REFERENCES, as `board_frames`
    // does. If that is impossible, say in docs/database.md what does not work after going back.
    expect(newReferences(released)).toEqual([
      'attempts -> documents',
      'attempts -> question_reviews',
      'attempts -> questions',
      'attempts -> workspaces',
      'board_drawings -> drawings',
      'question_references -> questions',
      'subpages -> workspaces',
      'templates -> documents',
      'templates -> workspaces',
    ]);
  });

  it.each([
    ['removes rows', 'DELETE FROM question_reviews WHERE previous_confidence IS NULL;'],
    ['mixes up columns', rebuild('name, updated_at, value')],
    ['removes a column', 'ALTER TABLE questions DROP COLUMN note;'],
    ['leaves references to nothing', 'PRAGMA defer_foreign_keys = ON; DELETE FROM topics;'],
  ])('are refused when one %s', (_, sql) => {
    expect(() => tryWithData([...released, add, sql])).toThrow();
  });
});
