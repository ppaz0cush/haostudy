import { describeCounts } from '../backup/describe.ts';
import { restore as restoreSource } from '../backup/restore.ts';
import { Refusal, type Command } from '../command.ts';
import { dataFolderAt } from '../data/folder.ts';
import { readMigrations } from '../data/migrations.ts';
import { PLACES, withSource } from '../places.ts';
import { nameFiles } from '../stored/owners.ts';
import { countAll } from '../stored/tables.ts';

export const restore: Command = {
  name: 'restore',
  usage: '<place>',
  summary: 'Puts a backup into a new folder, with which "npm start" shows it',
  help: `Everything is read back and compared before it is there. It has no password: the app asks for a new one. Nothing
here changes the website. docs/backup.md says how a backup gets there.

  --data <folder>     Where to restore it. A new folder
  --without-history   Uses only the present data of a backup (data.json), for example when database.sql is damaged
  --despite-damage    Restores a backup with damaged or missing files. They are listed

${PLACES}`,
  options: {
    data: { type: 'string' },
    'without-history': { type: 'boolean' },
    'despite-damage': { type: 'boolean' },
  },
  async run({ words: [place], option, has }) {
    const data = option('data');
    if (!place || data === undefined) {
      throw new Refusal(
        'Name what to restore, and a new folder for it: restore <place> --data <folder>',
      );
    }
    const folder = dataFolderAt(data);
    return withSource(
      place,
      async (source) => {
        const { unknown } = readMigrations(source.db);
        if (unknown.length > 0) {
          throw new Refusal(
            `${source.description} was made by another version of HaoStudy (${unknown.join(', ')}). Use that version.`,
          );
        }
        const names = nameFiles(source);
        const { missingFiles } = await restoreSource(source, folder, has('despite-damage'));
        const missing = missingFiles.map(
          (sha256) => `${sha256.slice(0, 12)}… ${names.get(sha256) ?? '(used by no record)'}`,
        );
        return {
          isFine: missing.length === 0,
          text: [
            `${source.description} was restored to ${folder.path}: ${describeCounts(countAll(source.db))}. Everything was read back and compared.`,
            ...(missing.length > 0
              ? [`Files that could not be restored:\n  ${missing.join('\n  ')}`]
              : []),
            `This shows it:\n  npm start -- --data ${folder.path}`,
          ].join('\n\n'),
          data: { data: folder.path, missingFiles: missing },
        };
      },
      { onlyPresent: has('without-history'), despiteDamage: has('despite-damage') },
    );
  },
};
