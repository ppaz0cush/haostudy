import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

/** Where the user's data is. Without any library, because `tools/versions` needs it before one can be loaded. */
export const userFolder = (): string =>
  resolve(process.env.HAOSTUDY_DATA ?? join(homedir(), '.haostudy'));
