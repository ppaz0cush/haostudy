import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { isatty } from 'node:tty';
import { Refusal } from './command.ts';

/** Whether a person can answer. Otherwise a program or a schedule runs the command. */
export const isAnyoneThere = (): boolean => isatty(process.stdin.fd);

export async function isConfirmed(question: string): Promise<boolean> {
  const terminal = createInterface({ input: process.stdin, output: process.stderr });
  try {
    return (await terminal.question(`${question} (yes/no) `)).trim().toLowerCase() === 'yes';
  } finally {
    terminal.close();
  }
}

/** Never shows what is typed. A program sends it as a line of its input, so that it is in no list of commands. */
export async function askForSecret(question: string): Promise<string> {
  const isTyped = isAnyoneThere();
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const input = createInterface({ input: process.stdin, output: silent, terminal: isTyped });
  const lines = input[Symbol.asyncIterator]();
  const ask = async (text: string): Promise<string> => {
    if (isTyped) process.stderr.write(text);
    const line = await lines.next();
    if (isTyped) process.stderr.write('\n');
    return line.done ? '' : line.value;
  };
  try {
    const secret = await ask(`${question} (it stays invisible): `);
    if (isTyped && (await ask('The same again: ')) !== secret) {
      throw new Refusal('The two are not the same. Nothing was changed.');
    }
    return secret;
  } finally {
    input.close();
  }
}
