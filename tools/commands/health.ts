import { existsSync } from 'node:fs';
import { formatSize, plural } from '@/shared/lib/format';
import { describeCounts } from '../backup/describe.ts';
import { readLastBackup } from '../backup/last-backup.ts';
import type { Command } from '../command.ts';
import { askWhoIsThere } from '../data/address.ts';
import { DamagedDatabase, findDamageIn } from '../data/damage.ts';
import { dataFolderAt } from '../data/folder.ts';
import { takeLock } from '../data/lock.ts';
import { hasTable, readMigrations } from '../data/migrations.ts';
import { PLACES, withSource } from '../places.ts';
import { APP_PORT, choosePort } from '../ports.ts';
import type { Source } from '../stored/source.ts';
import { homeOf, isAddress, serverAt } from '../stored/remote.ts';
import { findSchemaDifferences } from '../stored/schema.ts';
import { readStatistics } from '../stored/statistics.ts';
import { countAll } from '../stored/tables.ts';

interface Check {
  name: string;
  isFine: boolean;
  text: string;
}

const DAY = 24 * 60 * 60 * 1000;
const LONGEST_WITHOUT_BACKUP = 7;
/** Early enough to do something about it. */
const NEARLY_FULL = 0.8;

export const health: Command = {
  name: 'health',
  summary: 'Whether the app and its data are in order. The first thing to look at',
  help: `Takes a few seconds and changes nothing. A last backup from more than ${LONGEST_WITHOUT_BACKUP} days ago counts as a problem.
"integrity" looks at every record and every file.

  --from <place>      Which data. For an address, only whether the app answers there, which needs no key
  --port <number>     Where the app should answer. Otherwise PORT, or ${APP_PORT}

${PLACES}`,
  options: { from: { type: 'string' }, port: { type: 'string' } },
  async run({ option }) {
    const from = option('from');
    const checks =
      from !== undefined && isAddress(from)
        ? await checkServer(serverAt(from))
        : await checkData(from, `http://localhost:${choosePort(option('port'), APP_PORT)}`);
    return {
      isFine: checks.every(({ isFine }) => isFine),
      text: checks
        .map(({ name, isFine, text }) => `${isFine ? 'OK      ' : 'PROBLEM '} ${name}: ${text}`)
        .join('\n'),
      data: { checks },
    };
  },
};

/** Asks only what everybody may ask, so it needs no key and does not read all data. */
async function checkServer(server: string): Promise<Check[]> {
  const answer = await askWhoIsThere(server);
  const isHaoStudy = typeof answer === 'object' && answer !== null;
  return [
    {
      name: 'App',
      isFine: isHaoStudy,
      text: isHaoStudy
        ? `It is running at ${server}, version ${answer.commit}.`
        : `HaoStudy does not answer at ${server}.`,
    },
    checkLastBackup(homeOf(server)),
  ];
}

const checkData = (place: string | undefined, address: string): Promise<Check[]> =>
  withSource(place, (source) => checkAll(source, address)).catch((error: unknown) => {
    if (!(error instanceof DamagedDatabase)) throw error;
    return [{ name: 'Database', isFine: false, text: error.message }];
  });

async function checkAll(source: Source, address: string): Promise<Check[]> {
  const { db, home } = source;
  return [
    ...(home === null ? [] : [await checkApp(home, address)]),
    checkDatabase(source),
    checkMigrations(source),
    // Before the first migration there is nothing to measure.
    ...(hasTable(db, 'files') ? [checkLimits(source)] : []),
    ...(home === null ? [] : [checkLastBackup(home)]),
  ];
}

async function checkApp(home: string, address: string): Promise<Check> {
  const name = 'App';
  const release = takeLock(dataFolderAt(home));
  if (release) {
    release();
    return { name, isFine: true, text: 'It is not running.' };
  }
  const answer = await askWhoIsThere(address);
  return typeof answer === 'object' && answer
    ? { name, isFine: true, text: `It is running at ${address}, version ${answer.commit}.` }
    : {
        name,
        isFine: false,
        text: `Something is using the data, but HaoStudy does not answer at ${address}. Is it at another port (--port)?`,
      };
}

function checkDatabase({ db, description }: Source): Check {
  const [damage] = findDamageIn(db, 'quick_check');
  if (damage) throw new DamagedDatabase(`in ${description}`, damage);
  return {
    name: 'Database',
    isFine: true,
    text: `${description} can be read, and contains ${describeCounts(countAll(db))}.`,
  };
}

function checkMigrations({ db }: Source): Check {
  const { applied, waiting, unknown } = readMigrations(db);
  const name = 'Migrations';
  if (unknown.length > 0) {
    return {
      name,
      isFine: false,
      text: `A newer version has written the data: ${unknown.join(', ')}`,
    };
  }
  if (waiting.length > 0) {
    return { name, isFine: true, text: `The next start applies ${waiting.join(', ')}.` };
  }
  const { all: different } = findSchemaDifferences(db);
  return {
    name,
    isFine: different.length === 0,
    text:
      different.length > 0
        ? `The database is not as the migrations make it: ${different.join(', ')}. docs/maintenance.md explains what to do, in “It refuses to start”.`
        : `${plural(applied.length, 'migration')} applied, none is waiting.`,
  };
}

function checkLimits({ db }: Source): Check {
  const [fullest] = readStatistics(db).limits.toSorted(
    (a, b) => b.used / b.limit - a.used / a.limit,
  );
  const { name: what, used, limit } = fullest!;
  return {
    name: 'Free plan of Cloudflare',
    isFine: used < NEARLY_FULL * limit,
    text: `Closest to its limit is “${what}”, with ${formatSize(used)} of ${formatSize(limit)}.`,
  };
}

function checkLastBackup(home: string): Check {
  const name = 'Last backup';
  const last = readLastBackup(home);
  if (!last) {
    return { name, isFine: false, text: 'There is none. “npm run tool -- backup” makes one.' };
  }
  const days = Math.floor((Date.now() - Date.parse(last.at)) / DAY);
  if (!existsSync(last.file)) {
    return { name, isFine: false, text: `${last.file} is not there any more.` };
  }
  return {
    name,
    isFine: days <= LONGEST_WITHOUT_BACKUP,
    text: `${days < 1 ? 'Less than a day' : plural(days, 'day')} ago: ${last.file}`,
  };
}
