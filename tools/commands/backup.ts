import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { formatSize, plural } from '@/shared/lib/format';
import { describeVerification, isGood } from '../backup/describe.ts';
import { noteBackup } from '../backup/last-backup.ts';
import { makeBackup } from '../backup/make.ts';
import { findReplaced } from '../backup/tidy.ts';
import { Refusal, type Command } from '../command.ts';
import { dataFolderAt } from '../data/folder.ts';
import { PLACES, withSource } from '../places.ts';
import type { Source } from '../stored/source.ts';

export const backup: Command = {
  name: 'backup',
  summary: 'Writes everything into one archive that needs neither the app nor Cloudflare',
  help: `The app can be running. The archive is restored on trial before it gets its name. When something is wrong with it, its name
ends with “-with-problems”. docs/backup.md says what is in it, and how to make copies automatically.

  --from <place>      What to back up
  --to <folder>       Where to put it. Otherwise the folder “backups” next to the data
  --tidy              Afterwards deletes older backups in that folder, except for the last one of each of 7 days, 5 weeks
                      and 12 months. Use a folder of its own for each place

${PLACES}`,
  options: { from: { type: 'string' }, to: { type: 'string' }, tidy: { type: 'boolean' } },
  run({ option, has }) {
    // What is saved while the backup is made may be missing in it.
    const at = new Date().toISOString();
    return withSource(option('from'), async (source) => {
      const { file, size, verification } = await makeBackup(
        source,
        folderFor(source, option('to')),
      );
      const isUsable = verification.problems.length === 0;
      if (isUsable && source.home !== null) {
        noteBackup(source.home, { at, file });
        await source.tellApp?.(at);
      }
      const removed = isUsable && has('tidy') ? tidy(dirname(file)) : [];
      return {
        isFine: isGood(verification),
        text: [
          `${file}  ${formatSize(size)}`,
          describeVerification(verification),
          ...(removed.length > 0
            ? [`${plural(removed.length, 'older backup')} deleted:\n  ${removed.join('\n  ')}`]
            : []),
        ].join('\n\n'),
        data: { file, size, removed, verification },
      };
    });
  },
};

function folderFor({ home }: Source, chosen: string | undefined): string {
  if (chosen?.endsWith('.zip')) {
    throw new Refusal('--to names the folder. The archive gets its name from the time.');
  }
  if (chosen !== undefined) return resolve(chosen);
  if (home === null) throw new Refusal('Say where the backup should be: --to <folder>');
  mkdirSync(home, { recursive: true, mode: 0o700 });
  return dataFolderAt(home).backups;
}

function tidy(folder: string): string[] {
  const replaced = findReplaced(readdirSync(folder));
  for (const name of replaced) rmSync(join(folder, name));
  return replaced;
}
