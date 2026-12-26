import { globSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const ROOT = `${import.meta.dirname}/../..`;

/** Rules belong to the domain (docs/architecture.md). Whoever writes a record directly goes past them, and nothing else would notice. */
it('components and actions change data only through operations of the domain', () => {
  const direct = globSync('src/{app,features}/**/*.{ts,tsx}', { cwd: ROOT })
    .filter((file) => !file.includes('.test.'))
    .filter((file) =>
      /\btx\.(?:put|update|remove)\(/.test(readFileSync(`${ROOT}/${file}`, 'utf8')),
    );
  expect(direct).toEqual([]);
});
