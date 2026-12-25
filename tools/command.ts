import type { ParseArgsConfig } from 'node:util';

export interface Input {
  /** What comes after the name of the command, without the options. */
  words: readonly string[];
  /** The value of an option such as `--from`. */
  option: (name: string) => string | undefined;
  /** Whether an option without a value is there. */
  has: (name: string) => boolean;
}

export interface Report {
  /** Whether everything is as it should be. Decides about the exit code. */
  isFine: boolean;
  /** For people. */
  text: string;
  /** The same for programs (`--json`). */
  data: object;
}

export interface Command {
  name: string;
  /** What comes after the name, for example `<before> <after>`. */
  usage?: string;
  /** One line for the list of all commands. */
  summary: string;
  /** What `--help` says in addition. */
  help: string;
  options?: NonNullable<ParseArgsConfig['options']>;
  /** Returns nothing when it has already said everything, such as a server that was stopped. */
  run: (input: Input) => Promise<Report | void>;
}

/** Something that the user has to change first. Anything else that is thrown is a fault of the tools. */
export class Refusal extends Error {
  override name = 'Refusal';
}

/** Says how far a long command is, without disturbing what a program reads. */
export const tell = (text: string): void => void process.stderr.write(`${text}\n`);
