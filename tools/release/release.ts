import type { Production } from './production.ts';
import { AddressError } from './smoke-test.ts';
import { tryMigrations, type MigrationFile } from './try-migrations.ts';

export interface Plan {
  /** The complete name of the commit that was built. */
  commit: string;
  /** The files in `server/migrations` of this commit, in order. */
  migrations: readonly MigrationFile[];
  /** For the name of the backup. */
  startedAt: Date;
  production: Production;
  /** Fails when the published app does not work as it should. */
  checkServer: () => Promise<void>;
  /** Publishes the public address of Render, which belongs to another Worker, and looks whether it works. */
  publishRender: () => Promise<void>;
  tell: (text: string) => void;
}

/**
 * Brings one version of the app to the user. Each step only starts when the one before has worked, and when one fails,
 * the message says what is true now and how to go back.
 */
export async function release(plan: Plan): Promise<void> {
  const { commit, production, tell } = plan;
  const earlier = await production.currentVersion();
  const applied = await production.appliedMigrations();
  if (earlier && applied.length === 0) {
    throw new Error(
      'The app was published before, but this database is empty. HAOSTUDY_DATABASE_ID probably names another one. Nothing was changed.',
    );
  }
  const missing = findMissing(plan.migrations, applied);
  const waiting = missing.map(({ name }) => name);
  tell(earlier ? `Running until now: version ${earlier}` : 'This is the first release.');

  let bookmark: string | null = null;
  if (applied.length > 0) {
    const time = plan.startedAt.toISOString().slice(0, 19).replaceAll(':', '-');
    const backup = await production.backUp(`before-release/${time}-${commit.slice(0, 7)}`);
    tell(`Backup of the database: ${backup.path} (tables: ${backup.tables}, rows: ${backup.rows})`);
    if (missing.length > 0) {
      await orExplain(
        (async () => tryMigrations(backup.statements, missing))(),
        async () => 'This happened with a copy of the data. Nothing was changed.',
      );
      tell('Tried with a copy of the data: everything in it is still there afterwards.');
    }
    // Only now: copying can take minutes, and what the user writes meanwhile must not be missing after going back.
    bookmark = await production.bookmark();
    tell(`State of the database before the release, for Time Travel: ${bookmark}`);
  }

  if (waiting.length > 0) {
    await orExplain(production.applyMigrations(), async () =>
      describeMigrations(waiting, await production.appliedMigrations(), earlier),
    );
    tell(`Applied: ${waiting.join(', ')}`);
  } else {
    tell('The database needs no change.');
  }

  const { startUpTime } = await orExplain(
    production.deploy(`Commit ${commit.slice(0, 7)}`),
    async () =>
      // Cloudflare may already run the new version when a later part of the same step fails.
      (await production.currentVersion()) === earlier
        ? `The new version was not published${earlier ? ', and the app runs as before' : ''}. ${
            waiting.length > 0 ? 'The migrations stay: earlier versions can work with them. ' : ''
          }Start the release again when the cause is fixed.`
        : describeWayBack(earlier, bookmark),
  );
  tell(
    `Published: commit ${commit}${startUpTime ? `, whose server starts in ${startUpTime}` : ''}`,
  );

  await orExplain(plan.checkServer(), async (error) =>
    error instanceof AddressError
      ? 'The new version is published, and only its address is unknown. When the secret HAOSTUDY_URL is right, start the release again.'
      : describeWayBack(earlier, bookmark),
  );
  tell('The published app works as it should.');

  // Last, because it only passes on what strangers ask for, and the app has to be there for that.
  await orExplain(
    plan.publishRender(),
    async () =>
      'HaoStudy itself is published and works as it should, so there is no reason to go back. Only links to pages of Render may not work. Start the release again when the cause is fixed.',
  );
  tell('Links to pages of Render work.');
}

/** An earlier version of the app does not know what a newer one has stored, and could damage it. */
function findMissing(known: readonly MigrationFile[], applied: readonly string[]): MigrationFile[] {
  const unknown = applied.filter((name) => !known.some((file) => file.name === name));
  if (unknown.length > 0) {
    throw new Error(
      `This commit is older than the production database, which already has ${unknown.join(', ')}. Nothing was changed. To go back to an earlier version of the app, see docs/deployment.md, "Going back"`,
    );
  }
  return known.filter(({ name }) => !applied.includes(name));
}

/** The connection can break after Cloudflare has applied them. Then a file that looks as if it failed must not be changed. */
function describeMigrations(
  waiting: readonly string[],
  applied: readonly string[],
  earlier: string | null,
): string {
  const app = `The new version was not published${earlier ? ', and the app runs as before' : ''}.`;
  const failed = waiting.find((name) => !applied.includes(name));
  if (!failed) {
    return `All migrations were applied, only the answer got lost. Do not change their files, and start the release again. ${app}`;
  }
  const done = waiting.filter((name) => applied.includes(name));
  const before =
    done.length > 0 ? ` What was applied before it, and stays: ${done.join(', ')}.` : '';
  return `${failed} failed, and nothing of it was applied.${before} ${app} What to do: docs/deployment.md, "When a migration fails".`;
}

function describeWayBack(earlier: string | null, bookmark: string | null): string {
  if (!earlier) {
    return 'The app is published for the first time, so there is no earlier version to go back to. Start the release again when the cause is fixed.';
  }
  return [
    'The new version is published, but something is wrong. To go back to the version before, which does not touch your data:',
    `  In the Cloudflare dashboard: Workers & Pages, haostudy, Deployments, version ${earlier}, Rollback`,
    `  Or on a computer: npx wrangler rollback ${earlier} --name haostudy`,
    ...(bookmark
      ? [
          `Only when the data itself is damaged, the database can go back to its state before the release (${bookmark}). That removes everything saved since. See docs/deployment.md, "Going back".`,
        ]
      : []),
  ].join('\n');
}

async function orExplain<T>(
  work: Promise<T>,
  explain: (error: unknown) => Promise<string>,
): Promise<T> {
  try {
    return await work;
  } catch (error) {
    const explanation = await explain(error).catch(
      () => 'What is true now could not be found out.',
    );
    throw new Error(`${(error as Error).message}\n\n${explanation}`, { cause: error });
  }
}
