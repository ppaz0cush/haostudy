import { describeCounts } from '../backup/describe.ts';
import { restore as restoreSource } from '../backup/restore.ts';
import { Refusal, type Command } from '../command.ts';
import { userData } from '../data/folder.ts';
import { whileStopped } from '../data/while-stopped.ts';
import { readMigrations } from '../data/migrations.ts';
import { PLACES, withSource } from '../places.ts';
import { nameFiles } from '../stored/owners.ts';
import { countAll } from '../stored/tables.ts';

export const restore: Command = {
  name: 'restore',
  usage: '<place>',
  summary: 'Brings back a backup, a copy of the database, or data that was replaced',
  help: `Works only while the app is stopped. Everything is built next to the data, read back and compared first. What was there
before is moved to the folder “replaced” and never deleted. The password and the keys stay those of this installation.

  --data <folder>     Where to restore it. Otherwise HAOSTUDY_DATA, or ~/.haostudy
  --without-history   Uses only the present data of a backup (data.json), for example when database.sql is damaged. That is
                      only the main workspace: all others are empty afterwards
  --despite-damage    Restores a backup with damaged or missing files. They are listed

${PLACES}`,
  options: {
    data: { type: 'string' },
    'without-history': { type: 'boolean' },
    'despite-damage': { type: 'boolean' },
  },
  async run({ words: [place], option, has }) {
    if (!place) throw new Refusal('Name what to restore: restore <place>');
    const folder = userData(option('data'));
    return whileStopped(folder, () =>
      withSource(
        place,
        async (source) => {
          const { unknown } = readMigrations(source.db);
          if (unknown.length > 0) {
            throw new Refusal(
              `${source.description} was made by a newer version of HaoStudy (${unknown.join(', ')}). Use that version.`,
            );
          }
          const names = nameFiles(source);
          const result = await restoreSource(source, folder, has('despite-damage'));
          const missing = result.missingFiles.map(
            (sha256) => `${sha256.slice(0, 12)}… ${names.get(sha256) ?? '(used by no record)'}`,
          );
          return {
            isFine: missing.length === 0,
            text: [
              `${source.description} was restored to ${folder.path}: ${describeCounts(countAll(source.db))}. Everything was read back and compared.`,
              ...(source.contains === 'content'
                ? [
                    'It has only the main workspace. Draft, the Wiki, Tech and Life are empty now, because their backups are separate.',
                  ]
                : []),
              ...(missing.length > 0
                ? [`Files that could not be restored:\n  ${missing.join('\n  ')}`]
                : []),
              ...(result.hasLostAccess
                ? [
                    'The password of this installation could not be read, because its database is damaged. The one of the copy is valid now. If it has none, HaoStudy asks for a new one.',
                  ]
                : []),
              ...(result.replaced
                ? [
                    `What was there before is in ${result.replaced}. This brings it back:\n  npm run tool -- restore ${result.replaced}${option('data') ? ` --data ${folder.path}` : ''}`,
                  ]
                : []),
            ].join('\n\n'),
            data: { ...result, missingFiles: missing },
          };
        },
        {
          installation: folder,
          onlyPresent: has('without-history'),
          despiteDamage: has('despite-damage'),
        },
      ),
    );
  },
};
