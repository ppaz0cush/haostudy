import { expect, it, vi } from 'vitest';

/** The page knows its workspace from the moment when it is loaded. */
async function targetIn(workspace: string, href: string) {
  vi.stubGlobal('location', { pathname: workspace });
  vi.resetModules();
  const { peekTargetOf } = await import('./peek');
  return peekTargetOf(href);
}

it.each([
  ['/main', '/concepts/cpt_1#b', { type: 'concept', id: 'cpt_1', blockId: 'b' }],
  ['/main', '/questions/qst_1', { type: 'question', id: 'qst_1' }],
  ['/main', '/boards/brd_1', null],
  // What these were is a concept with the same id there, and no text was rewritten for that.
  ['/tech', '/questions/qst_1#b', { type: 'concept', id: 'qst_1', blockId: 'b' }],
  ['/tech', '/boards/brd_1', { type: 'concept', id: 'brd_1' }],
  ['/life', '/templates/tpl_1', { type: 'concept', id: 'tpl_1' }],
  ['/life', '/folders/fol_1', null],
])('in %s, %s leads to %o', async (workspace, href, expected) => {
  const target = await targetIn(workspace, href);
  if (expected) expect(target).toMatchObject(expected);
  else expect(target).toBeNull();
});
