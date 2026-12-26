import { existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** One finished version of HaoStudy, with everything that it needs to run without the folder of the project. */
export interface Version {
  commit: string;
  folder: string;
  /** Exactly what was committed, with the libraries that belong to it. */
  code: string;
  /** What was built from it. */
  app: string;
  /** Is there as soon as the version has started once with a copy of the data. */
  ready: string;
  /** That copy, while it is tried. */
  trial: string;
  /** The databases as they were before this version opened them for the first time. Only there until it has come up. */
  dataBefore: string;
}

export interface InUse {
  /** Where new versions come from. */
  project: string;
  current: string;
  /** The one that was used before. It stays, so that there is a way back. */
  before: string | null;
  /** What was noted here before the change to `current`. Only there until that has come up with the user's data. */
  previous?: InUse;
  /** Why the last change was undone. */
  failed?: Failure;
  /** The version that the user has gone back from. It is not announced again. */
  left?: string;
}

export interface Failure {
  commit: string;
  reason: string;
}

export const versionsIn = (home: string): string => join(home, 'versions');

export function versionAt(home: string, commit: string): Version {
  const folder = join(versionsIn(home), commit);
  const below = (name: string) => join(folder, name);
  return {
    commit,
    folder,
    code: below('code'),
    app: below('app'),
    ready: below('ready'),
    trial: below('trial'),
    dataBefore: below('data-before'),
  };
}

const noteIn = (home: string): string => join(versionsIn(home), 'in-use.json');

/** Null when no version has been used yet, or when somebody has deleted it. */
export function readInUse(home: string): InUse | null {
  if (!existsSync(noteIn(home))) return null;
  const inUse = JSON.parse(readFileSync(noteIn(home), 'utf8')) as InUse;
  return whatIsThere(home, inUse);
}

function whatIsThere(home: string, inUse: InUse): InUse | null {
  const isThere = (commit: string) => existsSync(versionAt(home, commit).ready);
  if (!isThere(inUse.current)) return inUse.previous ? whatIsThere(home, inUse.previous) : null;
  return { ...inUse, before: inUse.before && isThere(inUse.before) ? inUse.before : null };
}

export function writeInUse(home: string, inUse: InUse): void {
  const unfinished = `${noteIn(home)}.part`;
  writeFileSync(unfinished, `${JSON.stringify(inUse, null, 2)}\n`);
  renameSync(unfinished, noteIn(home));
}

/** Each takes up to 1 GB. Whatever is neither in use nor the way back can be made again from the project. */
export function removeOtherVersions(home: string, { current, before }: InUse): void {
  for (const { name } of readdirSync(versionsIn(home), { withFileTypes: true }).filter((entry) =>
    entry.isDirectory(),
  )) {
    if (name !== current && name !== before)
      rmSync(join(versionsIn(home), name), { recursive: true, force: true });
  }
}
