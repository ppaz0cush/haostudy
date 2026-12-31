import { expect, it } from 'vitest';
import { searchDefaultSetting, searchTemplateSetting } from '@/contract';
import { fieldsInWords, titleOf } from './fields';

it('says in the words of the app what an AI has done with the templates of the search', () => {
  const template = {
    type: 'setting',
    id: searchTemplateSetting('sea_1'),
    title: 'Ôn tập',
  } as const;
  expect(titleOf(template)).toBe('Search template: Ôn tập');
  const field = (name: string, from: string, to: string, isList = false) => ({
    name,
    from,
    to,
    isList,
  });
  expect(
    fieldsInWords(template, [
      field('types', 'concept', 'subpage, board', true),
      field('titlesOnly', 'no', 'yes'),
      field('order', '1', '2'),
    ]),
  ).toEqual([
    { label: 'Type', isList: true, values: { from: 'Concept', to: 'Page, board' } },
    { label: 'Titles only', isList: false, values: { from: 'no', to: 'yes' } },
    { label: 'Order', isList: false, values: null },
  ]);

  const name = searchDefaultSetting('main');
  const first = { type: 'setting', id: name, title: name } as const;
  expect(titleOf(first)).toBe('Search begins with');
  expect(fieldsInWords(first, [field('template', '', 'ôn tập')])).toEqual([
    { label: '', isList: false, values: { from: 'Everything', to: 'ôn tập' } },
  ]);
});
