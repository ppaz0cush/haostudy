import { expect, it } from 'vitest';
import { isAboutQuestions, isNeverInWiki, pathIn, spaceAt, splitPath } from './spaces';

it.each([
  ['/main/concepts/cpt_1', 'main', '/concepts/cpt_1'],
  ['/main', 'main', '/'],
  ['/main?peek=concept:cpt_1', 'main', '/?peek=concept:cpt_1'],
  ['/draft/boards#a', 'draft', '/boards#a'],
  ['/draft', 'draft', '/'],
  ['/wiki/concepts/cpt_1?view=viw_1', 'wiki', '/concepts/cpt_1?view=viw_1'],
  ['/wiki', 'wiki', '/'],
  // From before the main workspace had an address, or inside of a workspace.
  ['/concepts/cpt_1', null, '/concepts/cpt_1'],
  ['/', null, '/'],
  ['/mainland', null, '/mainland'],
  ['/draftsman/main', null, '/draftsman/main'],
  ['/wikipedia', null, '/wikipedia'],
  ['/boards/main', null, '/boards/main'],
])('%s belongs to %s', (path, space, inside) => {
  expect(splitPath(path)).toEqual({ space, inside });
  expect(spaceAt(path)).toBe(space ?? 'main');
});

it('has the pages of every workspace below their names, and the API of the main one where programs know it', () => {
  expect(pathIn('main', '/concepts/cpt_1#a')).toBe('/main/concepts/cpt_1#a');
  expect(pathIn('draft', '/concepts/cpt_1')).toBe('/draft/concepts/cpt_1');
  expect(pathIn('main', '/api/v1/files/att_1/content')).toBe('/api/v1/files/att_1/content');
  expect(pathIn('draft', '/api/v1/files/att_1/content')).toBe('/draft/api/v1/files/att_1/content');
  expect(pathIn('wiki', '/concepts/cpt_1')).toBe('/wiki/concepts/cpt_1');
  expect(pathIn('wiki', '/api/v1/files/att_1/content')).toBe('/wiki/api/v1/files/att_1/content');
});

it.each([
  // Which records there are, and whether they are about questions, and never in the Wiki.
  ['concepts', {}, false, false],
  ['documents', {}, false, false],
  ['templates', {}, false, false],
  ['subpages', { scope: 'concepts' }, false, false],
  ['savedViews', { scope: 'concepts' }, false, false],
  ['subpages', { scope: 'boards' }, false, true],
  ['savedViews', { scope: 'questions' }, true, true],
  ['boards', {}, false, true],
  ['relationshipTypes', {}, false, true],
  ['questions', {}, true, true],
  // Of a record that is deleted, only the table is known.
  ['relationships', null, false, true],
  ['subpages', null, false, false],
])('%s %o', (table, record, isOfQuestions, isNever) => {
  expect(isAboutQuestions(table, record)).toBe(isOfQuestions);
  expect(isNeverInWiki(table, record)).toBe(isNever);
});
