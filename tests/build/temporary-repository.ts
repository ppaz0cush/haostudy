import { execFileSync, spawnSync } from 'node:child_process';

/**
 * Git tells the commands it runs, such as hooks and `git rebase --exec`, which repository they belong
 * to. Without this, tests that create a repository would work in the real one. Neither may they
 * depend on how Git is set up on this computer.
 */
const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' };
for (const name of execFileSync('git', ['rev-parse', '--local-env-vars'], {
  encoding: 'utf8',
}).split('\n')) {
  delete (env as Record<string, string | undefined>)[name];
}

export const run = (folder: string, command: string, ...args: string[]) =>
  spawnSync(command, args, { cwd: folder, encoding: 'utf8', env });

export const git = (folder: string, ...args: string[]) =>
  run(folder, 'git', '-c', 'user.name=Test', '-c', 'user.email=test@localhost', ...args);
