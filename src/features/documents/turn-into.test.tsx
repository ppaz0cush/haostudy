import { describe, expect, it } from 'vitest';
import { blocksToMarkdown, markdownToBlocks } from '@/domain';
import { TEXT_TYPES } from './block-types';
import { isLeftOpen } from './left-open';
import { openEditor, shown } from './testing';
import { turnInto } from './turn-into';

const typeOf = (label: string) => TEXT_TYPES.find((type) => type.label === label)!;

function turnFirst(markdown: string, label: string) {
  const blocks = markdownToBlocks(markdown);
  const editor = openEditor(blocks);
  turnInto(editor, editor.document.slice(0, 1), typeOf(label));
  return { editor, ids: blocks.map(({ id }) => id) };
}
const markdownOf = (editor: ReturnType<typeof openEditor>) => blocksToMarkdown(shown(editor));

const NOTE = '## One\n\nFirst\n\n### Small\n\nSecond\n\n## Two\n\nThird\n';

/** Boxes need the real view, so the scenarios try them. */
describe('making something else of a line', () => {
  it('folds a heading with everything up to the next one, and takes that back', () => {
    const { editor, ids } = turnFirst(NOTE, 'Toggle heading 2');
    expect(markdownOf(editor)).toBe(
      '<details>\n<summary><h2>One</h2></summary>\n\nFirst\n\n### Small\n\nSecond\n\n</details>\n\n## Two\n\nThird\n',
    );
    turnInto(editor, [editor.document[0]!], typeOf('Heading 2'));
    expect(markdownOf(editor)).toBe(NOTE);
    expect(editor.document.map(({ id }) => id)).toEqual(ids);
  });

  it.each([
    [NOTE, 'Toggle heading 2', true],
    ['- One\n  - Inside\n', 'Toggle', true],
    ['One\n', 'Toggle', false],
  ])(
    'leaves open what has something inside, because its text would seem to be gone: %j',
    (text, label, isOpen) => {
      localStorage.clear();
      const { ids } = turnFirst(text, label);
      expect(isLeftOpen(ids[0]!)).toBe(isOpen);
    },
  );

  it('is one step to undo', () => {
    const { editor } = turnFirst(NOTE, 'Toggle heading 2');
    editor.undo();
    expect(markdownOf(editor)).toBe(NOTE);
  });
});
