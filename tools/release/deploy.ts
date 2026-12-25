import { execFileSync } from 'node:child_process';
import { appendFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { prepareConfiguration, type Configuration } from './configuration.ts';
import { createProduction } from './production.ts';
import { release } from './release.ts';
import { readSettings } from './settings.ts';
import { checkServer } from './smoke-test.ts';
import { wranglerWith } from './wrangler.ts';

/**
 * Publishes what `npm run build` has made. Meant for the workflow "Deploy", which only starts by hand and with the
 * approval of the user. See docs/deployment.md.
 *
 *   node tools/release/deploy.ts            publishes
 *   node tools/release/deploy.ts --check    only checks the settings and the build
 */
const BUILT = 'dist/haostudy/wrangler.json';
const COMPLETE = 'dist/haostudy/wrangler.production.json';

const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();

/** Also shown on the page of the run in GitHub, where nobody has to look for it in the log. */
function tell(text: string): void {
  process.stdout.write(`${text}\n`);
  const { GITHUB_STEP_SUMMARY: page } = process.env;
  if (page) appendFileSync(page, `${text.replaceAll('\n', '  \n')}\n\n`);
}

try {
  const settings = readSettings(process.env);
  if (git('status', '--porcelain')) {
    throw new Error('Only a commit can be published, and there are changes that are not in one');
  }
  const built = JSON.parse(readFileSync(BUILT, 'utf8')) as Configuration;
  writeFileSync(COMPLETE, JSON.stringify(prepareConfiguration(built, settings)));
  tell('The settings and the build are complete.');

  if (!process.argv.includes('--check')) {
    const commit = git('rev-parse', 'HEAD');
    await release({
      commit,
      migrations: readdirSync('server/migrations')
        .filter((name) => name.endsWith('.sql'))
        .toSorted(),
      startedAt: new Date(),
      production: createProduction(wranglerWith(COMPLETE)),
      checkServer: async () => (await checkServer(settings.address, { commit })).forEach(tell),
      tell,
    });
  }
} catch (error) {
  tell(`**This did not work.**\n${(error as Error).message}`);
  process.exitCode = 1;
}
