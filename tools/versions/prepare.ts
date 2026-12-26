import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { copyDatabase } from '../data/copies.ts';
import { findFreePort } from '../ports.ts';
import { copyCommit } from './project.ts';
import { runQuietly } from './run.ts';
import { versionAt, versionsIn, type Version } from './store.ts';

const remove = (path: string) => rmSync(path, { recursive: true, force: true });

/**
 * Makes a version that can be used: exactly what was committed, its own libraries, and the app that is built from both.
 * It counts only after it has started with a copy of the user's data. Neither the data nor the version in use is
 * touched, so this can fail or be stopped at any point.
 */
export async function prepareVersion(
  home: string,
  project: string,
  commit: string,
): Promise<Version> {
  const version = versionAt(home, commit);
  if (!existsSync(version.ready)) {
    // Left by an attempt that was stopped.
    remove(version.folder);
    mkdirSync(version.folder, { recursive: true, mode: 0o700 });
    await copyCommit(project, commit, version.code);
    await addLibraries(home, version);
  }
  await tryVersion(home, version);
  writeFileSync(version.ready, '');
  return version;
}

/**
 * Not those of the project: an agent may be replacing them at this moment, or have changed one by hand. npm takes them
 * from its own store on this computer, where the agent who added a library has left it.
 */
async function addLibraries(home: string, { code }: Version): Promise<void> {
  const lock = (folder: string) => readFileSync(join(folder, 'package-lock.json'), 'utf8');
  const others = readdirSync(versionsIn(home))
    .map((name) => versionAt(home, name))
    .filter(({ ready }) => existsSync(ready));
  const same = others.find((other) => lock(other.code) === lock(code));
  if (same) {
    // 1 GB that is the same twice needs no space. npm never changes a file, it only replaces it.
    await runQuietly(code, 'cp', '-al', join(same.code, 'node_modules'), code);
    return;
  }
  // Only for the first version there is no other to go on with, so npm may load what it does not have.
  const from = others.length > 0 ? '--offline' : '--prefer-offline';
  await runQuietly(code, 'npm', 'ci', from, '--include=dev', '--no-audit', '--no-fund');
}

/** The whole start of that version, with its migrations, but with a copy of the data. It also builds the app. */
async function tryVersion(home: string, { code, app, trial }: Version): Promise<void> {
  remove(trial);
  try {
    const state = join(home, 'state');
    const files = existsSync(state)
      ? readdirSync(state, { recursive: true, encoding: 'utf8' }).map((name) => join(state, name))
      : [];
    // The content of images is left out: the start does not read it, and it can be large.
    for (const file of files.filter((name) => name.endsWith('.sqlite'))) {
      await copyDatabase(file, join(trial, relative(home, file)));
    }
    mkdirSync(trial, { recursive: true });
    const port = String(await findFreePort());
    const words = ['start', '--data', trial, '--port', port, '--app', app, '--trial'];
    await runQuietly(code, process.execPath, ...toolOf(code), ...words);
  } finally {
    remove(trial);
  }
}

export const toolOf = (code: string): string[] => [
  '--disable-warning=ExperimentalWarning',
  join(code, 'tools/cli.ts'),
];
