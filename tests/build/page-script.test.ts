import { expect, it } from 'vitest';
import { buildPageScript } from '../../tools/page-script.ts';

it('the script for private pages asks the page for nothing, which can have anything under the same name', async () => {
  const code = await buildPageScript();
  expect(code).not.toContain('\n');
  // It is a script at all.
  expect(() => new Function(code)).not.toThrow();
  const [, given = '', inner = ''] = /^\(function\(([\w,]+)\)\{(.*)\}\)\([\w,]+\)$/s.exec(code)!;
  const parameters = new Set(given.split(','));
  const { JSDOM } = (await import('jsdom' as string)) as { JSDOM: new () => { window: object } };
  const known = [
    ...Object.getOwnPropertyNames(new JSDOM().window),
    ...Object.getOwnPropertyNames(globalThis),
  ];
  // Everything with a capital letter, and functions. Words such as "name" also stand for something of its own.
  const builtIn = known.filter(
    (name) =>
      /^[A-Z]/.test(name) || typeof (globalThis as Record<string, unknown>)[name] === 'function',
  );
  const used = builtIn.filter((name) =>
    new RegExp(`(?<![.\\w$'"\`])${name}\\b(?!['"\`:])`).test(inner),
  );
  expect(new Set(used.filter((name) => !parameters.has(name)))).toEqual(new Set());
});
