import { afterEach, expect, it, vi } from 'vitest';

/** The workspace is known from the moment when the page is loaded. */
async function createIn(path: string) {
  vi.stubGlobal('location', { pathname: path });
  vi.resetModules();
  const { createRegistry } = await import('./registry');
  return createRegistry<{ id: string; spaces?: readonly ('main' | 'tech' | 'life')[] }>();
}
afterEach(() => vi.unstubAllGlobals());

const ENTRIES = [
  { id: 'everywhere' },
  { id: 'practice', spaces: ['tech'] },
  { id: 'old', spaces: ['main', 'tech'] },
] as const;

it.each([
  ['/tech/practice', ['everywhere', 'practice', 'old']],
  ['/life', ['everywhere']],
  ['/main/boards', ['old']],
  ['/wiki', []],
])('has at %s what is for that workspace, in the same order', async (path, expected) => {
  const registry = await createIn(path);
  expect(registry.all()).toEqual([]);
  registry.plug(ENTRIES);
  expect(registry.all().map(({ id }) => id)).toEqual(expected);
  expect(registry.find('practice')?.id).toBe(
    expected.includes('practice') ? 'practice' : undefined,
  );
});

it('refuses two with the same id, because one of them would be found in place of the other', async () => {
  const registry = await createIn('/tech');
  expect(() => registry.plug([{ id: 'a' }, { id: 'b' }, { id: 'a' }])).toThrow('"a"');
});
