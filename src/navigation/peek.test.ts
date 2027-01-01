import { expect, it, vi } from 'vitest';

/** The page knows its workspace from the moment when it is loaded. */
async function targetIn(workspace: string, href: string) {
  vi.stubGlobal('location', { pathname: workspace });
  vi.resetModules();
  const { peekTargetOf } = await import('./peek');
  return peekTargetOf(href);
}

it.each([
  ['/tech', '/concepts/cpt_1#b', { type: 'concept', id: 'cpt_1', blockId: 'b' }],
  ['/tech', '/questions/qst_1', null],
  ['/life', '/concepts/cpt_1', { type: 'concept', id: 'cpt_1' }],
  ['/life', '/folders/fol_1', null],
])('in %s, %s leads to %o', async (workspace, href, expected) => {
  const target = await targetIn(workspace, href);
  if (expected) expect(target).toMatchObject(expected);
  else expect(target).toBeNull();
});
