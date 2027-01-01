import { readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { prepareConfiguration } from '../../tools/release/configuration.ts';
import { createProduction } from '../../tools/release/production.ts';
import { release } from '../../tools/release/release.ts';
import { readDatabaseId, readSettings } from '../../tools/release/settings.ts';
import { AddressError } from '../../tools/release/smoke-test.ts';
import { explainFailure, withoutPrivateParts } from '../../tools/release/wrangler.ts';

const COMMIT = '0123456789abcdef0123456789abcdef01234567';
const FIRST = '0001_initial.sql';
const SECOND = '0002_more.sql';
const DATABASE_ID = '6d0fbb0e-7ab0-4c47-a7f2-7e7b0a1b2c3d';
const variables = {
  CLOUDFLARE_API_TOKEN: 'token',
  CLOUDFLARE_ACCOUNT_ID: 'account',
  HAOSTUDY_DATABASE_ID: DATABASE_ID,
  HAOSTUDY_URL: 'https://haostudy.somebody.workers.dev',
};

describe('the settings of a release', () => {
  it('are refused with everything that is missing', () => {
    expect(() => readSettings({ GITHUB_ACTIONS: 'true', CLOUDFLARE_API_TOKEN: ' ' })).toThrow(
      /CLOUDFLARE_API_TOKEN is missing[^]*CLOUDFLARE_ACCOUNT_ID is missing[^]*HAOSTUDY_DATABASE_ID is missing[^]*HAOSTUDY_URL is missing/,
    );
  });

  it('need no token where somebody has signed in', () => {
    const { CLOUDFLARE_API_TOKEN: _, ...others } = variables;
    expect(readSettings(others).databaseId).toBe(DATABASE_ID);
    expect(() => readSettings({ GITHUB_ACTIONS: 'true', ...others })).toThrow('TOKEN is missing');
  });

  it('are refused with the placeholder from wrangler.jsonc', () => {
    const placeholder = /"database_id": "([^"]+)"/.exec(readFileSync('wrangler.jsonc', 'utf8'))![1];
    expect(() => readSettings({ ...variables, HAOSTUDY_DATABASE_ID: placeholder })).toThrow(
      'HAOSTUDY_DATABASE_ID is not the number of a database',
    );
  });

  it('are refused with an address without encryption, with a path, or beside which Render has none', () => {
    for (const HAOSTUDY_URL of [
      'http://haostudy.somebody.workers.dev',
      'https://haostudy.somebody.workers.dev/topics',
      'https://haostudy.example',
    ]) {
      expect(() => readSettings({ ...variables, HAOSTUDY_URL })).toThrow('HAOSTUDY_URL has to');
    }
  });
});

describe('the settings of a backup', () => {
  it('do not need the address of the app', () => {
    const { HAOSTUDY_URL: _, ...access } = variables;
    expect(readDatabaseId(access)).toBe(DATABASE_ID);
    expect(() => readDatabaseId({})).toThrow('HAOSTUDY_DATABASE_ID is missing');
  });
});

describe('the configuration of a release', () => {
  const built = {
    name: 'haostudy',
    vars: { ENVIRONMENT: 'production' },
    d1_databases: [{ binding: 'DB', database_id: '00000000-0000-0000-0000-000000000000' }],
    workers_dev: false,
  };
  const settings = readSettings(variables);

  it('has the real database, only one address, and says where Render has its own', () => {
    expect(prepareConfiguration(built, settings)).toMatchObject({
      vars: { ENVIRONMENT: 'production', RENDER_ADDRESS: 'https://render.somebody.workers.dev' },
      d1_databases: [{ binding: 'DB', database_id: DATABASE_ID }],
      workers_dev: true,
      preview_urls: false,
    });
  });

  it('is refused for a build in which the first visitor chooses the password', () => {
    for (const vars of [{ ENVIRONMENT: 'local' }, undefined]) {
      expect(() => prepareConfiguration({ ...built, vars }, settings)).toThrow('local server');
    }
  });
});

const NOTE = 'CREATE TABLE notes (text TEXT); INSERT INTO notes';

/** Answers as Wrangler does, and remembers what it was asked. */
function fakeCloudflare({
  applied = [FIRST],
  failing = '',
  isHalfPublished = false,
  /** Those that are applied although the answer says that it failed. */
  appliedAnyway = [] as string[],
  /** Together with an empty `applied`, the settings name the wrong database. */
  isPublished = true,
  exports = ["VALUES ('as stored')"],
  /** What the version from before works with. */
  databaseBefore = DATABASE_ID,
} = {}) {
  const migrations = [...applied];
  const exported = [...exports];
  const database = new DatabaseSync(':memory:');
  database.exec(`${NOTE} VALUES ('as stored')`);
  let version = 'version-before';
  const asked: string[] = [];
  const wrangler = async (...args: string[]) => {
    const command = args.join(' ');
    asked.push(command);
    if (command.startsWith('deploy ') && isHalfPublished) version = 'version-after';
    if (command.startsWith('d1 migrations apply')) migrations.push(...appliedAnyway);
    if (failing && command.startsWith(failing)) throw new Error('Cloudflare said no');
    if (command.startsWith('deployments status')) {
      if (!isPublished) throw new Error('This Worker does not exist. [code: 10007]');
      return JSON.stringify({ versions: [{ version_id: version, percentage: 100 }] });
    }
    if (command.startsWith('versions view')) {
      return JSON.stringify({ resources: { bindings: [{ type: 'd1', id: databaseBefore }] } });
    }
    if (command.includes('time-travel')) return JSON.stringify({ bookmark: 'bookmark-before' });
    if (command.includes('sqlite_master')) {
      return JSON.stringify([{ results: migrations.length ? [{ name: 'd1_migrations' }] : [] }]);
    }
    if (command.includes('FROM d1_migrations')) {
      return JSON.stringify([{ results: migrations.map((name) => ({ name })) }]);
    }
    if (command.startsWith('d1 export')) {
      const notes = exported.length > 1 ? exported.shift()! : exported[0]!;
      await writeFile(args.at(-1)!, `BEGIN TRANSACTION; ${NOTE} ${notes}; COMMIT;`);
    }
    if (command.includes('AS bytes')) {
      const questions = args.at(-1)!.split(';\n');
      return JSON.stringify(questions.map((sql) => ({ results: database.prepare(sql).all() })));
    }
    return '';
  };
  return { wrangler, asked };
}

async function run(
  cloudflare: ReturnType<typeof fakeCloudflare>,
  {
    migrations = [FIRST, SECOND],
    sql = 'CREATE TABLE IF NOT EXISTS more (id INTEGER PRIMARY KEY);',
    checkServer = async () => {},
    publishRender = async () => {},
  } = {},
) {
  const told: string[] = [];
  const failure = await release({
    commit: COMMIT,
    migrations: migrations.map((name) => ({ name, sql })),
    startedAt: new Date('2027-01-02T03:04:05Z'),
    databaseId: DATABASE_ID,
    production: createProduction(cloudflare.wrangler, 0),
    checkServer: async () => {
      cloudflare.asked.push('smoke test');
      await checkServer();
    },
    publishRender: async () => {
      cloudflare.asked.push('render');
      await publishRender();
    },
    tell: (text) => told.push(text),
  }).then(
    () => null,
    (error: Error) => error.message,
  );
  const changes = cloudflare.asked
    .map((command) => command.split(' --')[0]!)
    .filter((command) => !/^(deployments|versions|d1 execute|d1 time-travel)/.test(command));
  return { told: told.join('\n'), failure, changes };
}

describe('a release', () => {
  it('makes a backup before it changes anything, and looks at the result', async () => {
    const cloudflare = fakeCloudflare();
    const { told, failure, changes } = await run(cloudflare);
    expect(failure).toBeNull();
    const at = (command: string) =>
      cloudflare.asked.findIndex((asked) => asked.startsWith(command));
    // The user may write while the database is copied, and going back must not remove that.
    expect(at('d1 time-travel')).toBeGreaterThan(at('r2 object put'));
    expect(at('d1 time-travel')).toBeLessThan(at('d1 migrations apply'));
    expect(changes).toEqual([
      'd1 export haostudy',
      'r2 object put haostudy-backups/before-release/2027-01-02T03-04-05-0123456.sql.gz',
      'd1 migrations apply haostudy',
      'deploy',
      'smoke test',
      'render',
    ]);
    expect(told).toContain('version-before');
    expect(told).toContain('bookmark-before');
    expect(told).toContain('(tables: 1, rows: 1)');
  });

  it('copies the database again when the user has saved something at the same time', async () => {
    // He goes on writing for a while, because nobody has told him about the release.
    const exports = [...Array<string>(9).fill("VALUES ('before')"), "VALUES ('as stored')"];
    const { failure, changes } = await run(fakeCloudflare({ exports }));
    expect(failure).toBeNull();
    expect(changes.filter((change) => change === 'd1 export haostudy')).toHaveLength(10);
  });

  it('changes nothing when the backup is not the same as the database', async () => {
    const { failure, changes } = await run(fakeCloudflare({ exports: ["VALUES ('as stor')"] }));
    expect(failure).toContain('not the same as the database, in: notes');
    expect(new Set(changes)).toEqual(new Set(['d1 export haostudy']));
  });

  it('tries what is new with a copy first, and changes nothing when something would be lost', async () => {
    const tried = await run(fakeCloudflare());
    expect(tried.told).toContain('Tried with a copy of the data: everything in it is still there');
    for (const [sql, reason] of [
      ["UPDATE notes SET text = 'as I like it';", 'loses or changes 1 rows of notes.'],
      ['CREATE TABLE notes (id INTEGER PRIMARY KEY);', 'cannot be applied: table notes already'],
    ] as const) {
      const { failure, changes } = await run(fakeCloudflare(), { sql });
      expect(failure).toContain(`${SECOND} ${reason}`);
      expect(failure).toContain('This happened with a copy of the data. Nothing was changed.');
      expect(changes.at(-1)).toContain('r2 object put');
    }
  });

  it('needs no backup of an empty database', async () => {
    const { failure, changes } = await run(fakeCloudflare({ applied: [], isPublished: false }));
    expect(failure).toBeNull();
    expect(changes).toEqual(['d1 migrations apply haostudy', 'deploy', 'smoke test', 'render']);
  });

  it('changes nothing when the backup fails', async () => {
    for (const failing of ['d1 export', 'r2 object put']) {
      const { failure, changes } = await run(fakeCloudflare({ failing }));
      expect(failure).toContain('Cloudflare said no');
      expect(changes.at(-1)).toMatch(failing);
    }
  });

  it('changes nothing when it cannot find out what runs now', async () => {
    const { failure, changes } = await run(fakeCloudflare({ failing: 'deployments status' }));
    expect(failure).toContain('Cloudflare said no');
    expect(changes).toEqual([]);
  });

  it('refuses a version that is older than the data', async () => {
    const cloudflare = fakeCloudflare({ applied: [FIRST, SECOND] });
    const { failure, changes } = await run(cloudflare, { migrations: [FIRST] });
    expect(failure).toContain(`already has ${SECOND}. Nothing was changed.`);
    expect(changes).toEqual([]);
  });

  it('refuses an empty database when the app was published before', async () => {
    const wrongDatabase = fakeCloudflare({ applied: [] });
    const { failure, changes } = await run(wrongDatabase);
    expect(failure).toContain('this database is empty. Nothing was changed.');
    expect(changes).toEqual([]);
  });

  it('does not publish after a failed migration, and says that the app runs as before', async () => {
    const { failure, changes } = await run(fakeCloudflare({ failing: 'd1 migrations apply' }));
    expect(changes.at(-1)).toBe('d1 migrations apply haostudy');
    expect(failure).toContain('Cloudflare said no');
    expect(failure).toContain(`${SECOND} failed, and nothing of it was applied`);
    expect(failure).toContain('not published, and the app runs as before');
  });

  it('names the migration that failed, and those before it that stay', async () => {
    const third = '0003_even-more.sql';
    const cloudflare = fakeCloudflare({ failing: 'd1 migrations apply', appliedAnyway: [SECOND] });
    const { failure } = await run(cloudflare, { migrations: [FIRST, SECOND, third] });
    expect(failure).toContain(`${third} failed`);
    expect(failure).toContain(`applied before it, and stays: ${SECOND}.`);
  });

  it('does not call a migration failed when only the answer got lost', async () => {
    const cloudflare = fakeCloudflare({ failing: 'd1 migrations apply', appliedAnyway: [SECOND] });
    const { failure, changes } = await run(cloudflare);
    expect(changes.at(-1)).toBe('d1 migrations apply haostudy');
    expect(failure).toContain('All migrations were applied, only the answer got lost.');
    expect(failure).toContain('Do not change their files, and start the release again.');
    expect(failure).not.toContain('When a migration fails');
  });

  it('finds out whether the new version runs when publishing fails', async () => {
    const before = await run(fakeCloudflare({ failing: 'deploy ' }));
    expect(before.changes.at(-1)).toBe('deploy');
    expect(before.failure).toContain('not published, and the app runs as before');
    const after = await run(fakeCloudflare({ failing: 'deploy ', isHalfPublished: true }));
    expect(after.failure).toContain('npx wrangler rollback version-before');
  });

  it('says how to go back when the published app does not work', async () => {
    const { failure } = await run(fakeCloudflare(), {
      checkServer: () => Promise.reject(new Error('The page has no script')),
    });
    expect(failure).toContain('The page has no script');
    expect(failure).toContain('npx wrangler rollback version-before --name haostudy');
    expect(failure).toContain('bookmark-before');
  });
});

it('does not suggest to go back when only the links of Render do not work', async () => {
  const { failure } = await run(fakeCloudflare(), {
    publishRender: () => Promise.reject(new Error('Cloudflare said no')),
  });
  expect(failure).toContain('Cloudflare said no');
  expect(failure).toContain('HaoStudy itself is published and works as it should');
  expect(failure).not.toContain('rollback');
});

it('does not suggest to go back when only the address is wrong', async () => {
  const { failure, changes } = await run(fakeCloudflare(), {
    checkServer: () => Promise.reject(new AddressError()),
  });
  expect(changes.at(-1)).toBe('smoke test');
  expect(failure).toContain('The address of the app (HAOSTUDY_URL) does not exist');
  expect(failure).toContain('The new version is published');
  expect(failure).not.toContain('rollback');
});

it.each([
  ['Authentication error [code: 10000]\n    at throwFetchError (cli.js:1)', true],
  ['Unauthorized to access requested resource [code: 9109]\n    at async main (cli.js:2)', true],
  ['no such table: notes: SQLITE_ERROR [code: 7500]', false],
])('explains what is wrong with the token in “%s”', (said, isToken) => {
  const failure = explainFailure(['d1', 'export', 'haostudy', '--output', '/tmp/x'], said);
  expect(failure).toContain('"wrangler d1 export haostudy" failed');
  expect(failure.includes('The token is wrong, has expired, or lacks a permission')).toBe(isToken);
  expect(failure.includes('at ')).toBe(false);
  expect(failure.includes(said)).toBe(!isToken);
});

it('leaves out what must not be public from what Cloudflare says', () => {
  expect(
    withoutPrivateParts(
      'Download https://abc.r2.cloudflarestorage.com/x.sql?X-Amz-Signature=1 by a.b@example.com. See https://developers.cloudflare.com/d1/',
    ),
  ).toBe('Download (address) by (e-mail address). See https://developers.cloudflare.com/d1/');
});
