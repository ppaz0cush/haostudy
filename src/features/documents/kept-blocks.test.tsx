import { expect, it } from 'vitest';
import { documentToPlainText, markdownToBlocks } from '@/domain';
import { openEditor, press, setCursor, shown } from './testing';

const TABLE = '| a | b |\n| --- | --- |\n| c | d |';
const CODE = '```\ncode\n```';

/** Presses Delete behind the last of these words, or in the empty line below them. */
function deleteBehind(words: string, markdown: string, isBelow = false): string[] {
  const editor = openEditor(markdownToBlocks(markdown));
  setCursor(editor, words);
  if (isBelow) press(editor, 'Enter');
  press(editor, 'Delete');
  editor.insertInlineContent('|');
  return documentToPlainText(shown(editor)).split('\n');
}

it.each([
  ['a table below a line', 'top', `top\n\n${TABLE}`, ['top|', 'a | b', 'c | d']],
  ['code below a line', 'top', `top\n\n${CODE}`, ['top|', 'code']],
  ['a line below code', 'code', `${CODE}\n\nend`, ['code|', 'end']],
  ['code below code', 'code', `${CODE}\n\n${CODE.replace('code', 'more')}`, ['code|', 'more']],
  [
    'a table in a list',
    'top',
    `- top\n\n  ${TABLE.replaceAll('\n', '\n  ')}`,
    ['top|', 'a | b', 'c | d'],
  ],
])('Delete does not take away %s', (_, words, markdown, expected) => {
  expect(deleteBehind(words, markdown)).toEqual(expected);
});

it('takes only the empty line above a table', () => {
  expect(deleteBehind('top', `top\n\n${TABLE}`, true)).toEqual(['top', '|a | b', 'c | d']);
});

it('still joins two lines', () => {
  expect(deleteBehind('top', 'top\n\nend')).toEqual(['top|end']);
});
