import { expect, it } from 'vitest';
import { EMPTY_SEARCH_FILTER, type Space } from '@/domain';
import {
  searchDefaultIn,
  searchDefaultSetting,
  searchTemplateSetting,
  searchTemplatesIn,
} from './search-templates';

const finds = (more: object = {}) => ({
  filters: { ...EMPTY_SEARCH_FILTER, types: ['concept'], ...more },
});
const template = (name: string, patch: object = {}) => ({
  name,
  workspace: 'main',
  order: 1,
  ...finds(),
  ...patch,
});

it('a template that is not understood is left out, and the others stay', () => {
  const good = template('Ôn tập 🚀', finds({ topicIds: ['top_gone'] }));
  const wrong = {
    deleted: null,
    text: 'concept',
    list: [template('In a list')],
    nameless: template('  '),
    unordered: template('Unordered', { order: '1' }),
    elsewhere: template('Elsewhere', { workspace: 'other' }),
    everything: template('Everything', { filters: EMPTY_SEARCH_FILTER }),
    missing: template('Missing filter', { filters: { types: ['concept'] } }),
    // Without what is new in them, they would find more than their names promise.
    newerType: template('Newer type', finds({ types: ['concept', 'video'] })),
    newerFilter: template('Newer filter', finds({ colors: ['red'] })),
    newerField: template('Newer field', { icon: '🚀' }),
    // There are no questions in Draft.
    inDraft: template('Questions', { workspace: 'draft', ...finds({ types: ['question'] }) }),
  };
  const settings = {
    'preferences.theme': 'dark',
    ...Object.fromEntries(
      Object.entries({ ...wrong, good }).map(([id, value]) => [searchTemplateSetting(id), value]),
    ),
  };
  expect(searchTemplatesIn(settings, 'main')).toEqual([{ id: 'good', ...good }]);
  expect(searchTemplatesIn(settings, 'draft')).toEqual([]);
});

it('each workspace has its own templates, in their order, and one that it begins with', () => {
  const settings = {
    [searchTemplateSetting('b')]: template('B', { order: 2 }),
    [searchTemplateSetting('c')]: template('C', { order: 1 }),
    [searchTemplateSetting('a')]: template('A', { order: 2 }),
    [searchTemplateSetting('d')]: template('D', { workspace: 'draft' }),
    [searchDefaultSetting('main')]: 'a',
    [searchDefaultSetting('draft')]: 'a',
  };
  const names = (space: Space) => searchTemplatesIn(settings, space).map(({ name }) => name);
  expect(names('main')).toEqual(['C', 'A', 'B']);
  expect(names('draft')).toEqual(['D']);
  expect(searchDefaultIn(settings, 'main')?.name).toBe('A');
  expect(searchDefaultIn(settings, 'draft')).toBeNull();
  const without = { ...settings, [searchTemplateSetting('a')]: null };
  expect(searchDefaultIn(without, 'main')).toBeNull();
});
