import { expect, it } from 'vitest';
import { buildPageScript } from '../../tools/page-script.ts';

/** Otherwise, TypeScript would ask for them. */
const WITHOUT_TYPES: string = 'jsdom';

it('the script for private pages asks the page for nothing, which can have anything under the same name', async () => {
  const code = await buildPageScript();
  expect(code).not.toContain('\n');
  const [, given = '', inner = ''] = /^\(function\(([\w,]+)\)\{(.*)\}\)\([\w,]+\)$/s.exec(code)!;
  const parameters = new Set(given.split(','));
  const { JSDOM }: { JSDOM: new () => { window: object } } = await import(WITHOUT_TYPES);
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
