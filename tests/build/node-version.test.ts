import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const { engines, devEngines, devDependencies } = JSON.parse(
  readFileSync('package.json', 'utf8'),
) as {
  engines: { node: string };
  devDependencies: Record<string, string>;
  devEngines: { runtime: { version: string } };
};

describe('the version of Node', () => {
  // `npm ci` reads the first and `npm start` the second, and npm offers no way to write it only once.
  it('is the same wherever the project names it', () => {
    expect(devEngines.runtime.version).toBe(engines.node);
    // GitHub and version managers use the oldest one that is allowed, in its newest state.
    const used = readFileSync('.nvmrc', 'utf8').trim();
    const [, oldest] = /^\^((\d+)\.\d+)\.0 /.exec(engines.node)!;
    expect(oldest).toMatch(new RegExp(`^${used}\\.`));
    // Newer types would allow what this version cannot do yet.
    expect(devDependencies['@types/node']).toMatch(new RegExp(`^${used}\\.`));
    expect(readFileSync('README.md', 'utf8')).toContain(`Node.js](https://nodejs.org) ${oldest} `);
  });
});
