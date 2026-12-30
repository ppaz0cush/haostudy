import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { prepareConfiguration, renderAddress, type Configuration } from './configuration.ts';
import { requireOnMain } from './on-main.ts';
import { createProduction } from './production.ts';
import { release } from './release.ts';
import { loadSettings, readSettings } from './settings.ts';
import { checkRender, checkServer } from './smoke-test.ts';
import { tell, tellFailure } from './tell.ts';
import { wranglerWith } from './wrangler.ts';

/**
 * Publishes what `npm run build` has made: with `npm run release` on the computer of the user, or in the workflow "Deploy"
 * at GitHub. The workflow does it after every merge. See docs/deployment.md.
 *
 *   node tools/release/deploy.ts            publishes
 *   node tools/release/deploy.ts --check    only checks the settings and the build
 */
const BUILT = 'dist/haostudy/wrangler.json';
const COMPLETE = 'dist/haostudy/wrangler.production.json';
/** The public address of Render. Nothing in it has to be completed. */
const RENDER = 'server/render/door/wrangler.jsonc';

const run = (program: string, ...args: string[]) =>
  execFileSync(program, args, { encoding: 'utf8' }).trim();
const git = (...args: string[]) => run('git', ...args);

/** The workflow has looked at that, and at the branch, before it comes here. */
function requireChecks(commit: string): void {
  const which = ['--commit', commit, '--branch', 'main', '--workflow', 'check.yml', '--limit', '1'];
  const [check] = JSON.parse(run('gh', 'run', 'list', ...which, '--json', 'conclusion')) as {
    conclusion: string;
  }[];
  if (check?.conclusion !== 'success') {
    throw new Error(
      `GitHub has not checked the commit ${commit.slice(0, 7)}, or something in it does not work. Push it, and wait until its "Check" is green. Nothing was changed.`,
    );
  }
}

try {
  loadSettings();
  const settings = readSettings(process.env);
  if (git('status', '--porcelain')) {
    throw new Error('Only a commit can be published, and there are changes that are not in one');
  }
  const built = JSON.parse(readFileSync(BUILT, 'utf8')) as Configuration;
  writeFileSync(COMPLETE, JSON.stringify(prepareConfiguration(built, settings)));
  tell('The settings and the build are complete.');

  if (!process.argv.includes('--check')) {
    const commit = git('rev-parse', 'HEAD');
    if (!process.env.GITHUB_ACTIONS) {
      requireOnMain(commit, git);
      requireChecks(commit);
    }
    await release({
      commit,
      migrations: readdirSync('server/migrations')
        .filter((name) => name.endsWith('.sql'))
        .toSorted()
        .map((name) => ({ name, sql: readFileSync(`server/migrations/${name}`, 'utf8') })),
      startedAt: new Date(),
      production: createProduction(wranglerWith(COMPLETE)),
      checkServer: async () => (await checkServer(settings.address, { commit })).forEach(tell),
      publishRender: async () => {
        await createProduction(wranglerWith(RENDER)).deploy(`Commit ${commit.slice(0, 7)}`);
        await checkRender(renderAddress(settings.address));
      },
      tell,
    });
  }
} catch (error) {
  tellFailure(error);
}
