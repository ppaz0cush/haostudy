/** Runs Git in the project. Fails with the `status` of the command. */
export type Git = (...args: string[]) => string;

/**
 * Whoever works on this project begins with `main`. If the website had something else, the next release from there would
 * take it away from the user again. The workflow "Deploy" asks the same in may-publish.ts.
 */
export function requireOnMain(commit: string, git: Git): void {
  try {
    git('fetch', '--quiet', 'origin', '+refs/heads/main:refs/remotes/origin/main');
  } catch (error) {
    throw new Error('GitHub could not be asked what is on "main". Nothing was changed.', {
      cause: error,
    });
  }
  try {
    git('merge-base', '--is-ancestor', commit, 'refs/remotes/origin/main');
  } catch (error) {
    // Everything else than 1 means that Git could not find out.
    if ((error as { status?: number }).status !== 1) throw error;
    throw new Error(
      `The commit ${commit.slice(0, 7)} is not on the branch "main" at GitHub, and the website only gets what is there. Bring it to "main" and push that, when the user wants it. Nothing was changed.`,
      { cause: error },
    );
  }
}
