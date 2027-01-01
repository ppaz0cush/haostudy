import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

/**
 * What a release needs to know. In GitHub, all of it are secrets of the environment "production". On the computer of the
 * user it is in `FILE`, outside of the project: the repository is public, and the address is nobody's business.
 */
export interface Settings {
  databaseId: string;
  address: URL;
}

const FILE = join(homedir(), '.config/haostudy/website.env');

/** Call it before the settings are read. What is set already stays. */
export function loadSettings(): void {
  if (!process.env.GITHUB_ACTIONS && existsSync(FILE)) process.loadEnvFile(FILE);
}

const TOKEN = {
  CLOUDFLARE_API_TOKEN: 'the key with which Cloudflare lets this script in',
};
const DATABASE = {
  CLOUDFLARE_ACCOUNT_ID: 'the number of your Cloudflare account',
  HAOSTUDY_DATABASE_ID: 'the number of the production database',
};
const ADDRESS = {
  HAOSTUDY_URL: 'the address of the app, for example https://haostudy.your-name.workers.dev',
};

type Variables = Readonly<Record<string, string | undefined>>;

/** The placeholder in `wrangler.jsonc` consists of zeros. */
export const isDatabaseId = (text: string): boolean =>
  /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/.test(text) && /[1-9a-f]/.test(text);

/** A domain of one's own can only be a second address: the links of Render are beside this one (configuration.ts), and have to last. */
const isAddress = (text: string): boolean =>
  /^https:\/\/[a-z\d-]+\.[a-z\d-]+\.workers\.dev\/?$/i.test(text);

const valueOf = (variables: Variables, name: string): string => variables[name]?.trim() ?? '';

export function readSettings(variables: Variables): Settings {
  requireAll(variables, { ...DATABASE, ...ADDRESS });
  return {
    databaseId: valueOf(variables, 'HAOSTUDY_DATABASE_ID').toLowerCase(),
    address: new URL(valueOf(variables, 'HAOSTUDY_URL')),
  };
}

/** For a backup, which does not need the app. */
export function readDatabaseId(variables: Variables): string {
  requireAll(variables, DATABASE);
  return valueOf(variables, 'HAOSTUDY_DATABASE_ID').toLowerCase();
}

/** Fails with everything that is wrong at once, so that nobody has to try again for each of them. */
function requireAll(variables: Variables, purposes: Readonly<Record<string, string>>): void {
  // On a computer, Wrangler uses the account that somebody has signed in to with "wrangler login".
  const needed = variables.GITHUB_ACTIONS ? { ...TOKEN, ...purposes } : purposes;
  const problems = Object.entries(needed).flatMap(([name, purpose]) => {
    const value = valueOf(variables, name);
    if (!value) return [`${name} is missing: ${purpose}`];
    if (name === 'HAOSTUDY_DATABASE_ID' && !isDatabaseId(value.toLowerCase())) {
      return [`${name} is not the number of a database`];
    }
    if (name === 'HAOSTUDY_URL' && !isAddress(value)) {
      return [`${name} has to look like https://haostudy.your-name.workers.dev`];
    }
    return [];
  });
  if (problems.length === 0) return;
  const list = problems.map((problem) => `  - ${problem}`).join('\n');
  throw new Error(
    `This is not set up completely:\n${list}\nWhere to find and enter them: docs/deployment-setup.md`,
  );
}
