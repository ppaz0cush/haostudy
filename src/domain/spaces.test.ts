import { expect, it } from 'vitest';
import {
  isAboutPractice,
  isAboutQuestions,
  isNeverInWiki,
  isOnlyInOld,
  pathIn,
  spaceAt,
  splitPath,
} from './spaces';

it.each([
  ['/main/concepts/cpt_1', 'main', '/concepts/cpt_1'],
  ['/main', 'main', '/'],
  ['/main?peek=concept:cpt_1', 'main', '/?peek=concept:cpt_1'],
  ['/draft/boards#a', 'draft', '/boards#a'],
  ['/draft', 'draft', '/'],
  ['/wiki/concepts/cpt_1?view=viw_1', 'wiki', '/concepts/cpt_1?view=viw_1'],
  ['/wiki', 'wiki', '/'],
  ['/tech/folders/fol_1?view=tbv_1', 'tech', '/folders/fol_1?view=tbv_1'],
  ['/tech', 'tech', '/'],
  ['/life#a', 'life', '/#a'],
  // From before the main workspace had an address, or inside of a workspace.
  ['/concepts/cpt_1', null, '/concepts/cpt_1'],
  ['/', null, '/'],
  ['/mainland', null, '/mainland'],
  ['/draftsman/main', null, '/draftsman/main'],
  ['/wikipedia', null, '/wikipedia'],
  ['/technology', null, '/technology'],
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
  expect(pathIn('tech', '/concepts/cpt_1')).toBe('/tech/concepts/cpt_1');
  expect(pathIn('life', '/api/v1/files/att_1/content')).toBe('/life/api/v1/files/att_1/content');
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

it.each([
  // Which records there are, and whether only the old workspaces can have them, and whether Life never can.
  ['concepts', { id: 'cpt_1', typeId: 'cho_idea' }, false, false],
  ['concepts', { id: 'qst_1', typeId: 'cho_question' }, false, true],
  ['concepts', null, false, false],
  ['choices', { id: 'cho_question' }, false, true],
  ['relationshipTypes', { id: 'rlt_uses' }, false, false],
  ['drawings', { id: 'drw_1' }, false, false],
  ['subpages', { id: 'sub_1' }, true, false],
  ['templates', null, true, false],
])('%s %o in Tech and Life', (table, record, isOld, isPracticed) => {
  expect(isOnlyInOld(table)).toBe(isOld);
  expect(isAboutPractice(table, record)).toBe(isPracticed);
});
