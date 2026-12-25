import { appendFileSync } from 'node:fs';

/** Also shown on the page of the run in GitHub, where nobody has to look for it in the log. */
export function tell(text: string): void {
  process.stdout.write(`${text}\n`);
  const { GITHUB_STEP_SUMMARY: page } = process.env;
  if (page) appendFileSync(page, `${text.replaceAll('\n', '  \n')}\n\n`);
}

export function tellFailure(error: unknown): void {
  tell(`**This did not work.**\n${(error as Error).message}`);
  process.exitCode = 1;
}
