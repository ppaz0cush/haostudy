import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describeVerification, isGood } from '../backup/describe.ts';
import { verify as verifyBackup } from '../backup/verify.ts';
import { Refusal, type Command } from '../command.ts';

export const verify: Command = {
  name: 'verify',
  usage: '<backup>',
  summary: 'Checks a backup completely, and restores it on trial',
  help: `Compares every file with its checksum, restores the backup into a temporary folder, once from SQL and once from JSON, and
compares both. Accepts what the command “backup” writes and what Settings downloads, also unpacked. Changes nothing.`,
  async run({ words: [backup] }) {
    if (!backup) throw new Refusal('Name a backup: verify <backup>');
    const path = resolve(backup);
    if (!existsSync(path)) throw new Refusal(`${path} does not exist.`);
    const verification = await verifyBackup(path);
    return {
      isFine: isGood(verification),
      text: `${path}\n\n${describeVerification(verification)}`,
      data: verification,
    };
  },
};
