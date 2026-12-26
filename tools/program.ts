import { parseArgs } from 'node:util';
import { Refusal, type Command, type Report } from './command.ts';
import { backup } from './commands/backup.ts';
import { cleanFiles } from './commands/clean-files.ts';
import { compare } from './commands/compare.ts';
import { createKey } from './commands/create-key.ts';
import { dev } from './commands/dev.ts';
import { health } from './commands/health.ts';
import { integrity } from './commands/integrity.ts';
import { migrations } from './commands/migrations.ts';
import { password } from './commands/password.ts';
import { restore } from './commands/restore.ts';
import { schema } from './commands/schema.ts';
import { start } from './commands/start.ts';
import { stats } from './commands/stats.ts';
import { verify } from './commands/verify.ts';
import { DamagedDatabase, isDamage } from './data/damage.ts';

const COMMANDS: readonly Command[] = [
  start,
  dev,
  health,
  stats,
  schema,
  migrations,
  integrity,
  compare,
  backup,
  verify,
  restore,
  cleanFiles,
  password,
  createKey,
];

/** Reliable for scripts and agents. `docs/maintenance.md` explains them. */
const FINE = 0;
const NOT_FINE = 1;
const NOT_DONE = 2;

const print = (text: string): void => void process.stdout.write(`${text}\n`);

/** Runs one command and returns its exit code. */
export async function runTool([name, ...rest]: readonly string[]): Promise<number> {
  const command = COMMANDS.find((candidate) => candidate.name === name);
  if (!command) {
    const isAsking = name === undefined || ['help', '--help', '-h'].includes(name);
    if (!isAsking) print(`There is no command “${name}”.\n`);
    print(describeAll());
    return isAsking ? FINE : NOT_DONE;
  }
  const wantsJson = rest.includes('--json');
  try {
    const parsed = parseArgs({
      args: rest,
      options: {
        ...command.options,
        json: { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
      },
      allowPositionals: command.usage !== undefined,
    });
    const { positionals } = parsed;
    const values: Record<string, unknown> = parsed.values;
    if (values.help) {
      print(describe(command));
      return FINE;
    }
    const report = await command.run({
      words: positionals,
      option: (option) => values[option] as string | undefined,
      has: (option) => values[option] === true,
    });
    if (report) show(report, wantsJson);
    return !report || report.isFine ? FINE : NOT_FINE;
  } catch (reason) {
    const error = explain(reason);
    const isUsage = String((error as { code?: string }).code).startsWith('ERR_PARSE_ARGS');
    const isExpected = isUsage || error instanceof Refusal;
    const { message, stack } = error as Error;
    if (wantsJson) print(JSON.stringify({ error: message }, null, 2));
    else console.error(isExpected ? message : (stack ?? message));
    if (isUsage) console.error(`\n${describe(command)}`);
    return NOT_DONE;
  }
}

/** Says in plain words what happens to every computer some day, whichever command notices it. */
export function explain(error: unknown): unknown {
  const { message } = error as Error;
  if (isDamage(error)) return new DamagedDatabase('with this data', message);
  // Node, SQLite and the bundler have no code in common.
  if (/ENOSPC|no space left on device|disk is full/i.test(message)) {
    return new Refusal(
      'The disk is full. What was there before is unchanged. Make room, and run the command again. “df -h . /tmp /mnt/c” shows how much is free, in WSL also on the disk of Windows.',
    );
  }
  return error;
}

const show = ({ isFine, text, data }: Report, wantsJson: boolean): void =>
  print(wantsJson ? JSON.stringify({ isFine, ...data }, null, 2) : text);

function describe({ name, usage = '', summary, help }: Command): string {
  return `npm run tool -- ${[name, usage, '[options]'].filter(Boolean).join(' ')}\n\n${summary}\n\n${help.trimEnd()}

  --json              The result for programs, with "npm run --silent tool -- ${name} --json"

Exit code: 0 everything is fine, 1 something is wrong or different, 2 the command could not do its work.`;
}

function describeAll(): string {
  const width = Math.max(...COMMANDS.map(({ name }) => name.length));
  const list = COMMANDS.map(({ name, summary }) => `  ${name.padEnd(width)}  ${summary}`);
  return `npm run tool -- <command> [options]\n\n${list.join('\n')}

"npm run tool -- <command> --help" explains a command. Everything else: docs/maintenance.md`;
}
