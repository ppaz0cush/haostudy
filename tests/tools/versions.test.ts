import { spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, onTestFinished } from 'vitest';
import { git } from '../build/temporary-repository.ts';
import { temporaryFolder } from './temporary-data.ts';

const REPOSITORY = fileURLToPath(new URL('../..', import.meta.url));
/** Everything that runs before a library can be loaded. */
const LAUNCHER = [
  'cli.ts',
  'command.ts',
  'libraries.ts',
  'ports.ts',
  'text.ts',
  'data/home.ts',
  'data/lock.ts',
  'data/copies.ts',
  ...readdirSync(join(REPOSITORY, 'tools/versions')).map((name) => `versions/${name}`),
];

/** Instead of the app, which would take a minute: notes what it was asked, and fails or asks where the test says so. */
const APP = `
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout } from 'node:timers/promises';
import { takeLock } from './data/lock.ts';
import { createUpdater } from './versions/update.ts';
const { name, fails, waits } = JSON.parse(readFileSync(new URL('../version.json', import.meta.url), 'utf8'));
const valueOf = (words, option) => words[words.indexOf(option) + 1];
const say = (event) => appendFileSync(process.env.EVENTS, JSON.stringify({ name, ...event }) + '\\n');
const hasSaid = (step) => existsSync(process.env.EVENTS)
  && readFileSync(process.env.EVENTS, 'utf8').includes(JSON.stringify({ name, step }));
const fail = (text) => { console.error(text); return 2; };
process.on('disconnect', () => process.exit(1));
async function runTool([command, ...words]) {
  if (command !== 'start') return say({ command, words, cwd: process.cwd() }), 0;
  const [data, app] = [valueOf(words, '--data'), valueOf(words, '--app')];
  const isTrial = words.includes('--trial');
  if (!takeLock({ path: data })) return console.log('running already'), 0;
  if (!existsSync(app)) {
    if (waits === 'building' && !hasSaid('building')) { say({ step: 'building' }); await setTimeout(60_000); }
    if (fails === 'building') return fail('A file is missing');
    mkdirSync(app);
  }
  const db = new DatabaseSync(join(data, 'state/v3/d1/notes.sqlite'));
  db.exec("UPDATE notes SET text = text || ' and ' || '" + name + "'");
  if (fails === 'migration') return fail('The database could not be updated');
  if (fails === 'data' && !isTrial) {
    db.exec("CREATE TABLE IF NOT EXISTS d1_migrations (name TEXT); INSERT INTO d1_migrations VALUES ('0002')");
    if (waits === 'migrated' && !hasSaid('migrated')) { say({ step: 'migrated' }); await setTimeout(60_000); }
    return fail('This data is different');
  }
  db.close();
  say({ step: 'started', isTrial, hasImages: existsSync(join(data, 'state/v3/r2/image')) });
  if (isTrial) return 0;
  const updater = createUpdater(data);
  process.send?.('running');
  const wish = JSON.parse(process.env.WISHES)[name];
  if (!wish || hasSaid(wish)) return say({ status: await updater?.status() }), 0;
  say({ step: wish });
  await updater[wish]();
  let hasChanged = false;
  void updater.isChanged.then(() => (hasChanged = true));
  while (!hasChanged && (await updater.status()).isChanging) await setTimeout(50);
  if (!hasChanged) say({ status: await updater.status() });
  return 0;
}
export const loadTypeScript = async () => ({ runTool });
`;

interface Version {
  name: string;
  fails?: 'building' | 'migration' | 'data';
  /** Only the first time, for being killed there. */
  waits?: 'building' | 'migrated';
}

function temporaryProject() {
  const { path } = temporaryFolder();
  const project = join(path, 'project');
  const home = join(path, 'home');
  const log = join(path, 'events');
  const write = (file: string, content: string) => {
    mkdirSync(dirname(join(project, file)), { recursive: true });
    writeFileSync(join(project, file), content);
  };
  for (const file of LAUNCHER) {
    mkdirSync(dirname(join(project, 'tools', file)), { recursive: true });
    cpSync(join(REPOSITORY, 'tools', file), join(project, 'tools', file));
  }
  write('tools/typescript.ts', APP);
  write('library/package.json', '{ "name": "library", "version": "1.0.0" }');
  const described = { name: 'p', version: '1.0.0', dependencies: { library: 'file:library' } };
  write('package.json', JSON.stringify({ ...described, type: 'module' }));
  write('.gitignore', 'node_modules\n');
  const packages = {
    '': described,
    library: { version: '1.0.0' },
    'node_modules/library': { resolved: 'library', link: true },
  };
  write('package-lock.json', JSON.stringify({ ...described, lockfileVersion: 3, packages }));
  git(project, 'init', '--quiet', '--initial-branch=main');

  const commit = (version: Version): string => {
    write('version.json', JSON.stringify(version));
    git(project, 'add', '--all');
    git(project, 'commit', '--quiet', '--message', `feat: ${version.name}`);
    return git(project, 'rev-parse', 'HEAD').stdout.trim();
  };
  const notes = join(home, 'state/v3/d1/notes.sqlite');
  mkdirSync(dirname(notes), { recursive: true });
  mkdirSync(join(home, 'state/v3/r2'));
  writeFileSync(join(home, 'state/v3/r2/image'), 'an image');
  const db = new DatabaseSync(notes);
  db.exec("CREATE TABLE notes (text TEXT); INSERT INTO notes VALUES ('Mine')");
  db.close();

  /** What the user clicks as soon as a version is there. */
  let wishes: Record<string, 'update' | 'goBack'> = {};
  const open = (...words: string[]) => {
    const tool = spawn(
      process.execPath,
      ['--disable-warning=ExperimentalWarning', 'tools/cli.ts', ...words],
      {
        cwd: project,
        env: {
          ...process.env,
          HAOSTUDY_DATA: home,
          EVENTS: log,
          WISHES: JSON.stringify(wishes),
        },
      },
    );
    let said = '';
    tool.stdout.on('data', (text: Buffer) => (said += String(text)));
    tool.stderr.on('data', (text: Buffer) => (said += String(text)));
    onTestFinished(() => void tool.kill('SIGKILL'));
    return { tool, ended: once(tool, 'close').then(([code]) => ({ code: code as number, said })) };
  };
  const events = () =>
    existsSync(log)
      ? readFileSync(log, 'utf8')
          .trim()
          .split('\n')
          .map((line) => JSON.parse(line) as Record<string, unknown>)
      : [];
  return {
    project,
    home,
    write,
    commit,
    open,
    run: (...words: string[]) => open(...words).ended,
    readNotes: () => {
      const file = new DatabaseSync(notes, { readOnly: true });
      const { text } = file.prepare('SELECT text FROM notes').get()!;
      file.close();
      return text;
    },
    /** What has happened, without how the app describes itself. */
    events: () => events().filter((event) => !('status' in event)),
    status: () => events().findLast((event) => 'status' in event)?.status,
    wish: (all: typeof wishes) => {
      wishes = all;
    },
    versions: () =>
      readdirSync(join(home, 'versions'), { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name),
  };
}

const started = (name: string) => [
  { name, step: 'started', isTrial: true, hasImages: false },
  { name, step: 'started', isTrial: false, hasImages: true },
];

describe('starting with the data of the user', () => {
  it('tries a finished version with a copy first, and builds it only once', async () => {
    const user = temporaryProject();
    user.commit({ name: 'one' });
    expect(await user.run('start')).toMatchObject({ code: 0 });
    expect(user.events()).toEqual(started('one'));
    expect(user.readNotes()).toBe('Mine and one');
    await user.run('start');
    expect(user.events()).toEqual([...started('one'), started('one')[1]]);
    expect(readdirSync(join(user.home, 'versions', user.versions()[0]!)).toSorted()).toEqual([
      'app',
      'code',
      'ready',
    ]);
  });

  it('uses nothing of what somebody is working on', async () => {
    const user = temporaryProject();
    user.commit({ name: 'finished' });
    user.write('version.json', JSON.stringify({ name: 'not committed' }));
    user.write('server/migrations/0002_half.sql', 'DROP TABLE notes');
    const changed = await user.run('start');
    expect(changed.said).toContain('(uncommitted changes). It starts without that');
    git(user.project, 'switch', '--quiet', '--create', 'idea');
    user.commit({ name: 'on another branch' });
    expect((await user.run('start')).said).toContain('(branch “idea”)');
    expect(user.events()).toEqual([...started('finished'), started('finished')[1]]);
    expect(existsSync(join(user.home, 'versions', user.versions()[0]!, 'code/server'))).toBe(false);
  });

  it('uses “main” from before a merge that is not finished', async () => {
    const user = temporaryProject();
    user.commit({ name: 'base' });
    git(user.project, 'switch', '--quiet', '--create', 'idea');
    user.commit({ name: 'theirs' });
    git(user.project, 'switch', '--quiet', 'main');
    user.commit({ name: 'finished' });
    expect(git(user.project, 'merge', 'idea').status).not.toBe(0);
    const { said } = await user.run('start');
    expect(said).toContain('(a merge that is not finished, uncommitted changes)');
    expect(user.events()).toEqual(started('finished'));
  });

  it.each(['building', 'migration'] as const)(
    'goes on with the last version when %s fails, with the data as it was',
    async (fails) => {
      const user = temporaryProject();
      const good = user.commit({ name: 'good' });
      await user.run('start');
      user.commit({ name: 'bad', fails });
      const { code, said } = await user.run('start', '--update');
      expect(code).toBe(0);
      expect(said).toContain('The newest version cannot be used, so HaoStudy starts with the last');
      expect(said).toMatch(/A file is missing|The database could not be updated/);
      expect(user.events()).toEqual([...started('good'), started('good')[1]]);
      expect(user.readNotes()).toBe('Mine and good and good');
      // The next good one replaces what is left of it.
      const better = user.commit({ name: 'better' });
      await user.run('start', '--update');
      expect(user.events().slice(3)).toEqual(started('better'));
      expect(user.versions().toSorted()).toEqual([good, better].toSorted());
    },
  );

  it('opens nothing when there is no version that works', async () => {
    const user = temporaryProject();
    user.commit({ name: 'bad', fails: 'migration' });
    const { code, said } = await user.run('start');
    expect([code, said]).toEqual([2, expect.stringContaining('could not be updated')]);
    expect(user.readNotes()).toBe('Mine');
    git(user.project, 'rm', '--quiet', '-r', 'tools/versions', '--cached');
    git(user.project, 'commit', '--quiet', '--message', 'feat: from long ago');
    expect((await user.run('start')).said).toContain('is still a version that cannot run on its');
    git(user.project, 'branch', '--move', 'master');
    expect((await user.run('start')).said).toContain('has no branch “main”');
    expect(user.events()).toEqual([]);
  });

  it('begins again after it was killed in the middle, and refuses a second start meanwhile', async () => {
    const user = temporaryProject();
    user.commit({ name: 'slow', waits: 'building' });
    const first = user.open('start');
    await expect
      .poll(user.events, { timeout: 60_000 })
      .toEqual([{ name: 'slow', step: 'building' }]);
    expect((await user.run('start')).said).toContain('is just being prepared');
    first.tool.kill('SIGKILL');
    await first.ended;
    user.commit({ name: 'quick' });
    await user.run('start');
    expect(user.events().slice(1)).toEqual(started('quick'));
    expect(user.versions()).toHaveLength(1);
  });

  it('keeps the libraries of a version apart from those of the project', async () => {
    const user = temporaryProject();
    const one = user.commit({ name: 'one' });
    await user.run('start');
    user.write('node_modules/library/changed-by-hand', '');
    const two = user.commit({ name: 'two' });
    await user.run('start', '--update');
    const [first, second] = [one, two].map((commit) =>
      join(user.home, 'versions', commit, 'code/node_modules/.package-lock.json'),
    );
    // The same file twice, so a version needs no space for libraries that have not changed.
    expect(statSync(second!).ino).toBe(statSync(first!).ino);
    rmSync(join(user.project, 'node_modules'), { recursive: true, force: true });
    expect(await user.run('start')).toMatchObject({ code: 0 });
  });
});

describe('changing the version while the app is running', () => {
  /** An app that is used already, and what the user clicks in it. */
  async function used(wishes: Parameters<ReturnType<typeof temporaryProject>['wish']>[0]) {
    const user = temporaryProject();
    const one = user.commit({ name: 'one' });
    await user.run('start');
    user.wish(wishes);
    return { ...user, one };
  }
  const inUse = (home: string) =>
    JSON.parse(readFileSync(join(home, 'versions/in-use.json'), 'utf8')) as Record<string, unknown>;

  it('only says what is new until the user wants it', async () => {
    const user = await used({});
    user.commit({ name: 'you can do more' });
    git(user.project, 'commit', '--allow-empty', '--quiet', '--message', 'fix(boards)!: no gaps');
    git(user.project, 'commit', '--allow-empty', '--quiet', '--message', 'chore: tidy up');
    const { said } = await user.run('start');
    expect(said).toContain('There is a new version. The app shows what is in it');
    expect(user.events()).toEqual([...started('one'), started('one')[1]]);
    expect(user.status()).toMatchObject({
      current: user.one,
      newest: {
        news: [
          { kind: 'fix', text: 'no gaps' },
          { kind: 'feat', text: 'you can do more' },
        ],
        isDeclined: false,
      },
      before: null,
      problem: null,
    });
  });

  it('starts the new version in the place of the other one, and goes back to that', async () => {
    const user = await used({ one: 'update', two: 'goBack' });
    const two = user.commit({ name: 'two' });
    expect(await user.run('start')).toMatchObject({ code: 0 });
    expect(user.events().slice(2)).toEqual([
      started('one')[1],
      { name: 'one', step: 'update' },
      ...started('two'),
      { name: 'two', step: 'goBack' },
      ...started('one'),
    ]);
    expect(user.readNotes()).toBe('Mine and one and one and two and one');
    // It stays available, but is not announced again.
    expect(user.status()).toMatchObject({
      current: user.one,
      newest: { commit: two, isDeclined: true },
      before: null,
    });
    expect(inUse(user.home)).toEqual({
      project: user.project,
      current: user.one,
      before: two,
      left: two,
    });
    user.commit({ name: 'three' });
    await user.run('start');
    expect(user.status()).toMatchObject({ newest: { isDeclined: false } });
  });

  it('does not go back when the update has changed what is stored', async () => {
    const user = await used({ one: 'update', two: 'goBack' });
    user.write('server/migrations/0002_more.sql', 'SELECT 1');
    const two = user.commit({ name: 'two' });
    await user.run('start');
    expect(user.status()).toMatchObject({
      current: two,
      before: { isCompatible: false },
      isChanging: false,
    });
    expect(inUse(user.home)).toMatchObject({ current: two });
  });

  it.each(['building', 'migration'] as const)(
    'leaves the app alone when %s fails',
    async (fails) => {
      const user = await used({ one: 'update' });
      user.commit({ name: 'bad', fails });
      await user.run('start');
      expect(user.events().slice(2)).toEqual([started('one')[1], { name: 'one', step: 'update' }]);
      expect(user.status()).toMatchObject({
        current: user.one,
        isChanging: false,
        problem: {
          reason: expect.stringMatching(/A file is missing|The database could not be updated/),
        },
      });
      expect(user.readNotes()).toBe('Mine and one and one');
    },
  );

  it('brings the data back when the new version fails only with the data itself', async () => {
    const user = await used({ one: 'update' });
    const bad = user.commit({ name: 'bad', fails: 'data' });
    const { ino } = statSync(join(user.home, 'state/v3/d1/notes.sqlite'));
    expect(await user.run('start')).toMatchObject({ code: 0 });
    expect(user.events().slice(4)).toEqual([started('bad')[0], started('one')[1]]);
    expect(user.readNotes()).toBe('Mine and one and one and one');
    expect(user.status()).toMatchObject({
      current: user.one,
      problem: { reason: expect.stringContaining('This data is different') },
    });
    // What was replaced is still there, as the same file and not as a copy: the disk may be full.
    const [replaced] = readdirSync(join(user.home, 'replaced'));
    const file = join(user.home, 'replaced', replaced!, 'state/v3/d1/notes.sqlite');
    expect(statSync(file).ino).toBe(ino);
    expect(existsSync(join(user.home, 'versions', bad))).toBe(false);
  });

  it('brings the data back also when everything was killed in the middle', async () => {
    const user = await used({ one: 'update' });
    user.commit({ name: 'bad', fails: 'data', waits: 'migrated' });
    const first = user.open('start');
    await expect
      .poll(() => user.events().at(-1), { timeout: 60_000 })
      .toEqual({ name: 'bad', step: 'migrated' });
    first.tool.kill('SIGKILL');
    await first.ended;
    expect(user.readNotes()).toBe('Mine and one and one and bad');
    await user.run('start');
    expect(user.events().at(-1)).toEqual(started('one')[1]);
    expect(user.readNotes()).toBe('Mine and one and one and one');
  });
});

describe('commands for the data of the user', () => {
  it('run with the version in use, and with the project where another place is named', async () => {
    const user = temporaryProject();
    user.commit({ name: 'finished' });
    await user.run('start');
    user.write('version.json', JSON.stringify({ name: 'half finished' }));
    await user.run('restore', 'backup.zip');
    // Installed by whoever works in the project.
    cpSync(
      join(user.home, 'versions', user.versions()[0]!, 'code/node_modules'),
      join(user.project, 'node_modules'),
      { recursive: true, verbatimSymlinks: true },
    );
    await user.run('restore', 'backup.zip', '--data', 'elsewhere');
    await user.run('migrations');
    expect(user.events().slice(2)).toMatchObject([
      { name: 'finished', command: 'restore', words: ['backup.zip'], cwd: user.project },
      { name: 'half finished', command: 'restore' },
      { name: 'half finished', command: 'migrations' },
    ]);
  });
});
