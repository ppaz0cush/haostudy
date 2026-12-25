import { cpSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Command } from '../command.ts';
import { databaseIn } from '../data/folder.ts';
import { applyMigrations, readMigrations } from '../data/migrations.ts';
import { compare, type Comparison } from '../stored/compare.ts';
import { PLACES, withSource } from '../places.ts';
import { describeComparison } from '../stored/describe.ts';
import { findSchemaDifferences } from '../stored/schema.ts';
import { sourceFrom, temporaryFolder, type Source } from '../stored/source.ts';

export const migrations: Command = {
  name: 'migrations',
  summary: 'Which migrations were applied, and what the waiting ones would do',
  help: `When migrations are waiting, they are tried on a copy, which is then compared with the data. Nothing is changed.
"npm start" and "npm run dev" apply them.

  --from <place>      Which database

${PLACES}`,
  options: { from: { type: 'string' } },
  run: ({ option }) =>
    withSource(option('from'), async (source) => {
      const { applied, waiting, unknown } = readMigrations(source.db);
      const trial = waiting.length > 0 ? await tryMigrations(source) : null;
      const changedByHand = waiting.length === 0 ? findSchemaDifferences(source.db).all : [];
      const text = [
        source.description,
        `Applied:\n${applied.map(({ name, at }) => `  ${name}  ${at} UTC`).join('\n') || '  none'}`,
        waiting.length > 0
          ? `Waiting:\n${waiting.map((name) => `  ${name}`).join('\n')}`
          : 'None is waiting.',
        ...(unknown.length > 0
          ? [`PROBLEM: applied by a newer version of the app: ${unknown.join(', ')}`]
          : []),
        ...(changedByHand.length > 0
          ? [`PROBLEM: not as the migrations have made it: ${changedByHand.join(', ')}`]
          : []),
        ...(trial ? [`Tried on a copy, before and after:\n${describeComparison(trial)}`] : []),
      ].join('\n\n');
      return {
        isFine: unknown.length + changedByHand.length === 0 && trial?.isSame !== false,
        text,
        data: { applied, waiting, unknown, changedByHand, trial },
      };
    }),
};

/** Fails when a migration does. */
async function tryMigrations(source: Source): Promise<Comparison> {
  const temporary = temporaryFolder();
  try {
    const file = databaseIn(temporary.path);
    mkdirSync(dirname(file), { recursive: true });
    cpSync(source.file, file);
    await applyMigrations(temporary.path);
    const after = sourceFrom('after', file, source, async () => {});
    try {
      return await compare(source, after, 'everything');
    } finally {
      await after.close();
    }
  } finally {
    temporary.remove();
  }
}
