import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('allows exactly the scripts that are written into index.html', () => {
  const scripts = readFileSync('index.html', 'utf8').matchAll(/<script>(.*?)<\/script>/gs);
  const hashes = [...scripts].map(
    ([, script = '']) => `'sha256-${createHash('sha256').update(script).digest('base64')}'`,
  );
  const [, sources = ''] =
    /script-src ([^;]+);/.exec(readFileSync('public/_headers', 'utf8')) ?? [];
  // When this fails, the script was changed: put its new hash into public/_headers.
  expect(sources.split(' ')).toEqual(["'self'", ...hashes]);
});
