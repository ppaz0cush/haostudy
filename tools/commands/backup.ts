import { resolve } from 'node:path';
import { formatSize } from '@/shared/lib/format';
import { describeVerification, isGood } from '../backup/describe.ts';
import { makeBackup } from '../backup/make.ts';
import { Refusal, type Command } from '../command.ts';
import { PLACES, withSource } from '../places.ts';

export const backup: Command = {
  name: 'backup',
  summary: 'Writes everything into one archive that needs neither the app nor Cloudflare',
  help: `The app can be in use. The archive is restored on trial before it gets its name. When something is wrong with it, its name
ends with “-with-problems”. docs/backup.md says what is in it.

  --from <place>      What to back up
  --to <folder>       Where to put it. The archive gets its name from the time

${PLACES}`,
  options: { from: { type: 'string' }, to: { type: 'string' } },
  run: ({ option }) => {
    const folder = option('to');
    if (folder === undefined || folder.endsWith('.zip')) {
      throw new Refusal('Name the folder in which the backup should be: --to <folder>');
    }
    return withSource(option('from'), async (source) => {
      const { file, size, verification } = await makeBackup(source, resolve(folder));
      return {
        isFine: isGood(verification),
        text: `${file}  ${formatSize(size)}\n\n${describeVerification(verification)}`,
        data: { file, size, verification },
      };
    });
  },
};
