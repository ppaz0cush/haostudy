/** Asks GitHub about the repository. Null when there is no such thing. */
export type AskGitHub = (path: string) => Promise<unknown>;

/** Works inside of a workflow, which has to pass `GITHUB_TOKEN`. */
export const askGitHub: AskGitHub = async (path) => {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_TOKEN } = process.env;
  const response = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}${path}`, {
    headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' },
  });
  if (response.status === 404 || response.status === 422) return null;
  if (!response.ok) throw new Error(`GitHub did not answer as expected (${response.status}).`);
  return response.json();
};
