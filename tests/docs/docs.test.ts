import { existsSync, readdirSync, readFileSync, readlinkSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '../..');
const IGNORED = new Set([
  'node_modules',
  '.git',
  'dist',
  'dist-app',
  'dist-test',
  'test-results',
  'playwright-report',
  '.wrangler',
]);

function filesBelow(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    if (IGNORED.has(entry.name)) return [];
    const path = join(directory, entry.name);
    return entry.isDirectory() ? filesBelow(path) : [path];
  });
}

const files = filesBelow(ROOT);
const names = new Set(files.map((file) => basename(file)));
const documents = files.filter((file) => file.endsWith('.md'));

/** Agents rely on the documentation to find their way, so it must not name what no longer exists. */
describe('documentation', () => {
  it('names only files that exist', () => {
    const missing = documents.flatMap((document) => {
      const mentioned = readFileSync(document, 'utf8').matchAll(
        /`((?:[\w.@-]+\/)*[\w.-]+\.(?:tsx?|css|cjs|yaml|md))`/g,
      );
      return [...mentioned]
        .map(([, path = '']) => path)
        .filter(
          (path) =>
            !['', 'src', 'src/data', 'src/shared', 'src/features'].some((folder) =>
              existsSync(join(ROOT, folder, path)),
            ) &&
            !existsSync(join(dirname(document), path)) &&
            !(path.includes('/') ? false : names.has(path)),
        )
        .map((path) => `${relative(ROOT, document)}: ${path}`);
    });
    expect(missing).toEqual([]);
  });

  it('has working links', () => {
    const broken = documents.flatMap((document) =>
      [...readFileSync(document, 'utf8').matchAll(/\]\((?!https?:|#|asset:)([^)#\s]+)/g)]
        .map(([, target = '']) => target)
        .filter((target) => !existsSync(join(dirname(document), target)))
        .map((target) => `${relative(ROOT, document)}: ${target}`),
    );
    expect(broken).toEqual([]);
  });

  it('describes every module', () => {
    const layers = [
      'app',
      'contract',
      'data',
      'domain',
      'features',
      'mock-data',
      'navigation',
      'shared',
      '../server',
    ];
    const features = readdirSync(join(ROOT, 'src/features'), { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => `features/${entry.name}`);
    const undocumented = [...layers, ...features].filter(
      (name) => !existsSync(join(ROOT, 'src', name, 'README.md')),
    );
    expect(undocumented).toEqual([]);
  });
});

it('the status stays short, because every agent reads it first', () => {
  const lines = readFileSync(join(ROOT, 'docs/STATUS.md'), 'utf8').split('\n');
  expect(lines.length, 'Remove what is no longer news from docs/STATUS.md').toBeLessThan(80);
});

/** Every tool looks for its instructions in another place. All of them must end up in the same files. */
describe('instructions for AI tools', () => {
  const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

  it('reach Claude Code', () => {
    expect(read('CLAUDE.md').trim()).toBe('@AGENTS.md');
    expect(read('AGENTS.md')).toContain('# Working on HaoStudy');
  });

  it('reach Gemini CLI', () => {
    expect(JSON.parse(read('.gemini/settings.json'))).toMatchObject({
      context: { fileName: 'AGENTS.md' },
    });
  });

  it('include every skill for Claude Code, which does not look into .agents', () => {
    const skills = readdirSync(join(ROOT, '.agents/skills'));
    const linked = readdirSync(join(ROOT, '.claude/skills'));
    expect(linked.map((name) => readlinkSync(join(ROOT, '.claude/skills', name)))).toEqual(
      skills.map((name) => `../../.agents/skills/${name}`),
    );
  });
});
