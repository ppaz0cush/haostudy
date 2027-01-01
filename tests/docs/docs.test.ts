import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(import.meta.dirname, '../..');
const IGNORED = new Set([
  'node_modules',
  '.git',
  'dist',
  'dist-test',
  'test-results',
  'playwright-report',
  '.wrangler',
  '.tmp',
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

/** As GitHub writes them in addresses. */
const sectionsOf = (document: string): Set<string> =>
  new Set(
    [...readFileSync(document, 'utf8').matchAll(/^#+ (.+)$/gm)].map(([, title = '']) =>
      title
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\s_-]/gu, '')
        .replaceAll(' ', '-'),
    ),
  );

/** It says what will be there. */
const PLANS = join(ROOT, 'docs/redesign');

/** Agents rely on the documentation to find their way, so it must not name what no longer exists. */
describe('documentation', () => {
  it('names only files that exist', () => {
    const present = documents.filter((document) => dirname(document) !== PLANS);
    const missing = present.flatMap((document) => {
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

  it('has working links, also to sections', () => {
    const links = /\]\((?!https?:|asset:)([^)#\s]*)(?:#([^)\s]+))?\)/g;
    const broken = documents.flatMap((document) =>
      [...readFileSync(document, 'utf8').matchAll(links)]
        .filter(([, path, section]) => {
          const target = path ? join(dirname(document), path) : document;
          if (!existsSync(target)) return true;
          return section && target.endsWith('.md') && !sectionsOf(target).has(section);
        })
        .map(([link]) => `${relative(ROOT, document)}: ${link}`),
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

/** One tool keeps them for itself, and takes them along when it leaves. */
it('no document needs the notes of one AI tool, except for the line that explains them', () => {
  const NOTES = '.github/skills';
  const depending = documents
    .map((document) => relative(ROOT, document))
    .filter(
      (path) =>
        !path.startsWith(NOTES) && path !== 'AGENTS.md' && !path.startsWith('docs/decisions'),
    )
    .filter((path) => readFileSync(join(ROOT, path), 'utf8').includes(NOTES));
  expect(depending).toEqual([]);
});
