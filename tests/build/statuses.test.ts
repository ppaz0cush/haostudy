import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const files = readdirSync('server', { recursive: true, encoding: 'utf8' })
  .filter((file) => file.endsWith('.ts') && !/\.test\.ts$|^testing/.test(file))
  .map((file) => join('server', file));

/** For Draft, the statements of the server are changed on their way to the database (`server/workspaces/draft.ts`). What is no statement is not. */
it('only statements name the status of a workspace', () => {
  expect(files.length).toBeGreaterThan(100);
  const compared = files.flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/[=!]== ?'(draft-)?(current|kept|importing)'/g)].map(
      ([found]) => `${file}: ${found}`,
    ),
  );
  expect(
    compared,
    'This would not be true for Draft. Use isCurrent and its neighbors (server/workspaces/workspaces.ts)',
  ).toEqual([]);
});
