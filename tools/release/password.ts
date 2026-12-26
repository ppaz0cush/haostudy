import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { withDatabase } from './database.ts';
import { createPasswordSql } from './password-sql.ts';
import { loadSettings, readDatabaseId } from './settings.ts';

/**
 * Sets the first password of the published app, or a new one when it was forgotten. A published server never lets a
 * password be chosen in the browser, because whoever finds the address first could do that. The password itself never
 * leaves this computer. Where nobody is signed in to Cloudflare, this prints what has to be entered there. See
 * docs/deployment.md.
 */
/** As in the app (src/data/account.ts). */
const MIN_LENGTH = 12;

const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
const terminal = createInterface({ input: process.stdin, output: silent, terminal: true });
const lines = terminal[Symbol.asyncIterator]();

function canReachDatabase(): boolean {
  loadSettings();
  return process.env.HAOSTUDY_DATABASE_ID !== undefined;
}

async function askSilently(question: string): Promise<string> {
  process.stderr.write(question);
  const { value } = (await lines.next()) as { value?: string };
  process.stderr.write('\n');
  return value ?? '';
}

const password = await askSilently('New password for the published app (it stays invisible): ');
const problem =
  password.length < MIN_LENGTH
    ? `The password needs at least ${MIN_LENGTH} characters.`
    : (await askSilently('The same again: ')) !== password
      ? 'The two are not the same.'
      : null;
terminal.close();

if (problem) {
  console.error(`${problem} Nothing was changed.`);
  process.exitCode = 1;
} else if (canReachDatabase()) {
  const sql = await createPasswordSql(password);
  await withDatabase(readDatabaseId(process.env), (production) => production.setPassword(sql));
  process.stderr.write('\nThe password is set. Every browser has to sign in with it.\n');
} else {
  process.stderr.write(
    '\nIn the Cloudflare dashboard, open Storage & databases, D1, haostudy (or the restored database, if the app uses one), Console, paste these three lines and run them:\n\n',
  );
  process.stdout.write(`${await createPasswordSql(password)}\n`);
}
