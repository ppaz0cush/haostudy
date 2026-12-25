import type { Production } from './production.ts';

export interface Plan {
  /** The complete name of the commit that was built. */
  commit: string;
  /** The files in `server/migrations` of this commit, in order. */
  migrations: readonly string[];
  /** For the name of the backup. */
  startedAt: Date;
  production: Production;
  /** Fails when the published app does not work as it should. */
  checkServer: () => Promise<void>;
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
  const waiting = findWaiting(plan.migrations, applied);
  tell(earlier ? `Running until now: version ${earlier}` : 'This is the first release.');

  let bookmark: string | null = null;
  if (applied.length > 0) {
    bookmark = await production.bookmark();
    const time = plan.startedAt.toISOString().slice(0, 19).replaceAll(':', '-');
    const backup = await production.backUp(`before-release/${time}-${commit.slice(0, 7)}`);
    tell(`Backup of the database: ${backup.path} (tables: ${backup.tables}, rows: ${backup.rows})`);
    tell(`State of the database before the release, for Time Travel: ${bookmark}`);
  }

  if (waiting.length > 0) {
    await orExplain(production.applyMigrations(), async () => {
      const done = (await production.appliedMigrations()).filter((name) => waiting.includes(name));
      return `The migration that failed was not applied at all. ${
        done.length > 0 ? `These were, and stay: ${done.join(', ')}. ` : ''
      }The new version was not published${earlier ? ', and the app runs as before' : ''}. What to do: docs/deployment.md, "When a migration fails".`;
    });
    tell(`Applied: ${waiting.join(', ')}`);
  } else {
    tell('The database needs no change.');
  }

  await orExplain(production.deploy(`Commit ${commit.slice(0, 7)}`), async () =>
    // Cloudflare may already run the new version when a later part of the same step fails.
    (await production.currentVersion()) === earlier
      ? `The new version was not published${earlier ? ', and the app runs as before' : ''}. ${
          waiting.length > 0 ? 'The migrations stay: earlier versions can work with them. ' : ''
        }Start the release again when the cause is fixed.`
      : describeWayBack(earlier, bookmark),
  );
  tell(`Published: commit ${commit}`);

  await orExplain(plan.checkServer(), async () => describeWayBack(earlier, bookmark));
  tell('The published app works as it should.');
}

/** An earlier version of the app does not know what a newer one has stored, and could damage it. */
function findWaiting(known: readonly string[], applied: readonly string[]): string[] {
  const unknown = applied.filter((name) => !known.includes(name));
  if (unknown.length > 0) {
    throw new Error(
      `This commit is older than the production database, which already has ${unknown.join(', ')}. Nothing was changed. To go back to an earlier version of the app, see docs/deployment.md, "Going back"`,
    );
  }
  return known.filter((name) => !applied.includes(name));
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

async function orExplain<T>(work: Promise<T>, explain: () => Promise<string>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    const explanation = await explain().catch(() => 'What is true now could not be found out.');
    throw new Error(`${(error as Error).message}\n\n${explanation}`, { cause: error });
  }
}
