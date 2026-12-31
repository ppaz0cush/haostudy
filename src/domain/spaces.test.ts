import { expect, it } from 'vitest';
import { pathIn, spaceAt, splitPath } from './spaces';

it.each([
  ['/main/concepts/cpt_1', 'main', '/concepts/cpt_1'],
  ['/main', 'main', '/'],
  ['/main?peek=concept:cpt_1', 'main', '/?peek=concept:cpt_1'],
  ['/draft/boards#a', 'draft', '/boards#a'],
  ['/draft', 'draft', '/'],
  // From before the main workspace had an address, or inside of a workspace.
  ['/concepts/cpt_1', null, '/concepts/cpt_1'],
  ['/', null, '/'],
  ['/mainland', null, '/mainland'],
  ['/draftsman/main', null, '/draftsman/main'],
  ['/boards/main', null, '/boards/main'],
])('%s belongs to %s', (path, space, inside) => {
  expect(splitPath(path)).toEqual({ space, inside });
  expect(spaceAt(path)).toBe(space ?? 'main');
});

it('has the pages of both workspaces below their names, and the API of the main one where programs know it', () => {
  expect(pathIn('main', '/concepts/cpt_1#a')).toBe('/main/concepts/cpt_1#a');
  expect(pathIn('draft', '/concepts/cpt_1')).toBe('/draft/concepts/cpt_1');
  expect(pathIn('main', '/api/v1/files/att_1/content')).toBe('/api/v1/files/att_1/content');
  expect(pathIn('draft', '/api/v1/files/att_1/content')).toBe('/draft/api/v1/files/att_1/content');
});
