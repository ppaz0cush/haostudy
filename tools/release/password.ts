import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { createPasswordSql } from './password-sql.ts';

/**
 * Sets the first password of the published app, or a new one when it was forgotten. A published server never lets a
 * password be chosen in the browser, because whoever finds the address first could do that. This runs on the computer of
 * the user and sends nothing anywhere: what it prints has to be entered at Cloudflare. See docs/deployment.md.
 */
/** As in the app (src/data/account.ts). */
const MIN_LENGTH = 12;

const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
const terminal = createInterface({ input: process.stdin, output: silent, terminal: true });
const lines = terminal[Symbol.asyncIterator]();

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
} else {
  process.stderr.write(
    '\nIn the Cloudflare dashboard, open Storage & databases, D1, haostudy (or the restored database, if the app uses one), Console, paste these three lines and run them:\n\n',
  );
  process.stdout.write(`${await createPasswordSql(password)}\n`);
}
