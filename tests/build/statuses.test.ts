import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const files = readdirSync('server', { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.ts') && !/\.test\.ts$|^testing/.test(file))
  .map((file) => join('server', file));

/** For all workspaces but the main one, the statements of the server are changed on their way to the database (`server/workspaces/spaces.ts`). What is no statement is not. */
it('only statements name the status of a workspace', () => {
  expect(files.length).toBeGreaterThan(100);
  const compared = files.flatMap((file) =>
    [
      ...readFileSync(file, 'utf8').matchAll(
        /[=!]== ?'(draft-)?(current|kept|importing)(-wiki|-tech|-life)?'/g,
      ),
    ].map(([found]) => `${file}: ${found}`),
  );
  expect(
    compared,
    'This would not be true for the other workspaces. Use isCurrent and its neighbors (server/workspaces/workspaces.ts)',
  ).toEqual([]);
});

/** The word is the end of a status in one workspace, and the beginning in another. What looks for only one of them silently leaves out somebody's data. */
it('whatever has to see every workspace looks for the word anywhere in the status', () => {
  const tools = readdirSync('tools', { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.ts'))
    .map((file) => join('tools', file));
  const incomplete = [...files, ...tools].flatMap((file) =>
    [
      ...readFileSync(file, 'utf8').matchAll(
        /LIKE '(?!%\w+%')[^']*(current|kept|importing)[^']*'/g,
      ),
    ].map(([found]) => `${file}: ${found}`),
  );
  expect(incomplete, "Say LIKE '%current%'").toEqual([]);
});
