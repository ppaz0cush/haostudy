import { execFile } from 'node:child_process';
import { isAbsolute, normalize } from 'node:path';
import { promisify } from 'node:util';
import { Refusal } from '../command.ts';

const convert = async (direction: '-u' | '-w', path: string): Promise<string> =>
  (await promisify(execFile)('wslpath', [direction, path])).stdout.trim();

/** The user copies a path from the Explorer of Windows. */
export async function readPath(written: string): Promise<string> {
  // The Explorer puts quotation marks around it when asked to copy it.
  const path = written.trim().replace(/^"(.*)"$/, '$1');
  if (/^([a-z]:[\\/]|\\\\)/i.test(path)) {
    return convert('-u', path).catch(() => {
      throw new Refusal(`${path} cannot be found from here.`);
    });
  }
  if (isAbsolute(path)) return normalize(path);
  throw new Refusal('Name the whole folder, from the drive on: C:\\Users\\…');
}

/** The path that the Explorer of Windows understands, or else that of this computer. */
export const showPath = (path: string): Promise<string> => convert('-w', path).catch(() => path);
