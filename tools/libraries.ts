import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

interface Lock {
  packages: Record<string, { version?: string; optional?: boolean; devOptional?: boolean }>;
}

/**
 * Whether the libraries are those that this version of the project names. After an update, `npm ci` is easily forgotten,
 * and the app would run in a combination that nobody has tested. npm notes in `node_modules` what it has installed.
 */
export function areLibrariesInstalled(project: string): boolean {
  const read = (file: string) =>
    (JSON.parse(readFileSync(join(project, file), 'utf8')) as Lock).packages;
  const note = 'node_modules/.package-lock.json';
  if (!existsSync(join(project, note))) return false;
  const installed = read(note);
  return Object.entries(read('package-lock.json')).every(([path, wanted]) => {
    const isProject = path === '';
    // Such as programs that were compiled for another system.
    const isOptional = wanted.optional === true || wanted.devOptional === true;
    const present = installed[path];
    return isProject || (present ? present.version === wanted.version : isOptional);
  });
}
