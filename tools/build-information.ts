import { execFileSync } from 'node:child_process';

/** The commit that the code in a folder comes from. A folder without Git must still be usable. */
export function readBuild(folder: string): { commit: string; builtAt: string } {
  // Names the repository, because Git would otherwise take one that the folder happens to be in.
  const git = (...args: string[]) =>
    execFileSync('git', ['--git-dir=.git', '--no-optional-locks', ...args], {
      cwd: folder,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  const builtAt = new Date().toISOString();
  try {
    const commit = git('rev-parse', '--short', 'HEAD');
    const isChanged = git('status', '--porcelain') !== '';
    return { commit: isChanged ? `${commit} with uncommitted changes` : commit, builtAt };
  } catch {
    return { commit: 'unknown, built without Git', builtAt };
  }
}
