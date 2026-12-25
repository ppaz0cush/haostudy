// @ts-expect-error Babel 7 comes without types, and one call is not worth a package for them.
import { transformSync } from '@babel/core';
import { globSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const ROOT = `${import.meta.dirname}/../..`;
const FILES = globSync('src/**/*.{ts,tsx}', { cwd: ROOT }).filter(
  (file) => !file.includes('.test.'),
);

interface CompilerEvent {
  kind: string;
  fnLoc?: { start: { line: number }; end: { line: number } } | null;
  detail?: { options?: { reason?: string }; reason?: string };
  reason?: string;
}

/** What React Compiler leaves as it is, except where the code asks for that. */
function findSkipped(file: string): string[] {
  const code = readFileSync(`${ROOT}/${file}`, 'utf8');
  // Nothing to do for the compiler without a component or a hook.
  if (file.endsWith('.ts') && !/\buse[A-Z]/.test(code)) return [];
  const lines = code.split('\n');
  const skipped: string[] = [];
  const logger = {
    logEvent: (_: string | null, event: CompilerEvent) => {
      if (!['CompileError', 'CompileSkip', 'PipelineError'].includes(event.kind)) return;
      const { start, end } = event.fnLoc ?? { start: { line: 1 }, end: { line: lines.length } };
      const source = lines.slice(start.line - 1, end.line).join('\n');
      if (source.includes(`'use no memo'`)) return;
      const reason = event.detail?.options?.reason ?? event.detail?.reason ?? event.reason;
      skipped.push(`${file}:${start.line} ${reason}`);
    },
  };
  transformSync(code, {
    filename: file,
    babelrc: false,
    configFile: false,
    code: false,
    parserOpts: { plugins: file.endsWith('x') ? ['typescript', 'jsx'] : ['typescript'] },
    plugins: [['babel-plugin-react-compiler', { panicThreshold: 'none', logger }]],
  });
  return skipped;
}

/**
 * The compiler skips what it does not understand without a word, and the component renders more often than
 * it has to. Write it differently, or state the reason next to a 'use no memo' directive.
 * Compiling the whole app takes long on a busy computer, and that must not refuse a commit.
 */
it('React Compiler optimizes every component', { timeout: 120_000 }, () => {
  expect(FILES.length).toBeGreaterThan(200);
  expect(FILES.flatMap(findSkipped)).toEqual([]);
});
