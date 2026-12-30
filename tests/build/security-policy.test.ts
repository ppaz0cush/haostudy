import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it.each(['index.html', 'render.html'])(
  'allows exactly the scripts that are written into %s',
  (page) => {
    const scripts = readFileSync(page, 'utf8').matchAll(/<script>(.*?)<\/script>/gs);
    const hashes = [...scripts].map(
      ([, script = '']) => `'sha256-${createHash('sha256').update(script).digest('base64')}'`,
    );
    const [, sources = ''] =
      /script-src ([^;]+);/.exec(readFileSync('public/_headers', 'utf8')) ?? [];
    // When this fails, the script was changed: put its new hash into public/_headers. It is the same in both.
    expect(sources.split(' ')).toEqual(["'self'", ...hashes]);
  },
);
