import { TableBehaviorExtension } from '@blocknote/core/extensions';
import { closeHistory } from '@tiptap/pm/history';
import { TextSelection } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { documentToPlainText, markdownToBlocks, type DocBlock, type DocTable } from '@/domain';
import { fromEditor, type DocumentEditor } from './editor-schema';
import { showOutsideChange } from './outside-changes';
import { openEditor, outline, paragraph, press, setCursor, shown } from './testing';

const NOTE = `Intro

- Parent
  - Child
    - Grandchild

| Mode | Loss |
| --- | --- |
| RDB | minutes |

> A quote

\`\`\`sql
select 1
\`\`\`

Outro`;

const drawing: DocBlock = {
  id: 'drawing',
  type: 'drawing',
  props: { drawingId: 'drw_1' },
  children: [],
};
const note = (): DocBlock[] => [...markdownToBlocks(NOTE), drawing];
const text = (editor: DocumentEditor) => documentToPlainText(shown(editor)).split('\n');
/** Replaces words wherever they are, as another editor would have done. */
const reword = (blocks: DocBlock[], from: string, to: string): DocBlock[] =>
  JSON.parse(JSON.stringify(blocks).replace(from, to)) as DocBlock[];

function type(editor: DocumentEditor, blockId: string, words: string): void {
  editor.setTextCursorPosition(blockId, 'end');
  editor.insertInlineContent(words);
}
const withNested = (blocks: DocBlock[], id: string): DocBlock[] =>
  blocks.map((block) =>
    block.id === id ? { ...block, children: [paragraph('nested', 'Nested')] } : block,
  );
const idOf = (editor: DocumentEditor, words: string): string => {
  let found = '';
  editor.forEachBlock((block) => {
    if (documentToPlainText([{ ...fromEditor([block])[0]!, children: [] }]) !== words) return true;
    found = block.id;
    return false;
  });
  return found;
};

describe('showing what was written elsewhere', () => {
  it.each([
    ['text in a nested list', (blocks: DocBlock[]) => reword(blocks, 'Grandchild', 'Great')],
    ['a cell of a table', (blocks: DocBlock[]) => reword(blocks, 'minutes', 'seconds')],
    ['another drawing', (blocks: DocBlock[]) => reword(blocks, 'drw_1', 'drw_2')],
    ['another kind of block', (blocks: DocBlock[]) => reword(blocks, '"quote"', '"paragraph"')],
    ['a new order', (blocks: DocBlock[]) => blocks.toReversed()],
    [
      'blocks added and removed',
      (blocks: DocBlock[]) => blocks.toSpliced(1, 2, paragraph('n', 'New')),
    ],
    ['repeated letters', (blocks: DocBlock[]) => reword(blocks, 'Intro', 'Introo')],
    ['a completely different text', () => [paragraph('x', 'Something else')]],
  ])('shows %s exactly', (_, change) => {
    const editor = openEditor(note());
    const next = change(note());
    showOutsideChange(editor, next);
    expect(shown(editor)).toEqual(shown(openEditor(next)));
  });

  it('shows an empty document as an empty line', () => {
    const editor = openEditor(note());
    showOutsideChange(editor, []);
    expect(text(editor).join('')).toBe('');
    expect(editor.document).toHaveLength(1);
  });

  it('is not undone, while own changes before and after it are', () => {
    const editor = openEditor(note());
    const start = shown(editor);
    type(editor, idOf(editor, 'Intro'), ' mine');
    const mine = shown(editor);
    const changed = reword(reword(mine, 'Grandchild', 'Great'), 'minutes', 'seconds');
    showOutsideChange(editor, [...changed, paragraph('n', 'New')]);
    type(editor, idOf(editor, 'Outro'), ' mine');

    editor.undo();
    editor.undo();
    editor.undo();
    const expected = reword(reword(start, 'Grandchild', 'Great'), 'minutes', 'seconds');
    expect(text(editor)).toEqual(
      documentToPlainText([...expected, paragraph('n', 'New')]).split('\n'),
    );
    editor.redo();
    expect(text(editor)[0]).toBe('Intro mine');
  });

  it('keeps own steps in a paragraph that was changed elsewhere, too', () => {
    const editor = openEditor(note());
    type(editor, idOf(editor, 'Intro'), ' mine');
    showOutsideChange(editor, reword(shown(editor), 'Intro mine', 'The intro mine'));
    editor.undo();
    expect(text(editor)[0]).toBe('The intro');
  });

  describe('undo and redo keep what was written elsewhere', () => {
    const start = [
      paragraph('a', 'Alpha'),
      paragraph('b', 'Beta'),
      { ...paragraph('c', 'Gamma'), children: [paragraph('nested', 'Nested')] },
    ];
    const half = { id: 'half', content: paragraph('half', 'ma').content };
    const at = (editor: DocumentEditor, id: string) => editor.setTextCursorPosition(id, 'start');

    it.each<{
      name: string;
      here: (editor: DocumentEditor) => void;
      elsewhere: (blocks: DocBlock[]) => DocBlock[];
      undone: string[];
    }>([
      {
        name: 'in a block that was moved here',
        here: (editor) => {
          at(editor, 'c');
          editor.moveBlocksUp();
        },
        elsewhere: (blocks) => reword(blocks, 'Gamma', 'Gamma KEEP'),
        undone: ['Alpha', 'Beta', 'Gamma KEEP', '  Nested'],
      },
      {
        name: 'in a block with nested blocks that was indented here',
        here: (editor) => {
          at(editor, 'c');
          editor.nestBlock();
        },
        elsewhere: (blocks) => reword(reword(blocks, 'Gamma', 'KEEP'), 'Nested', 'KEEP, too'),
        undone: ['Alpha', 'Beta', 'KEEP', '  KEEP, too'],
      },
      {
        name: 'below a block that was moved here',
        here: (editor) => {
          at(editor, 'c');
          editor.moveBlocksUp();
        },
        elsewhere: (blocks) =>
          blocks.map((block) =>
            block.id === 'c'
              ? { ...block, children: [...block.children, paragraph('n', 'KEEP')] }
              : block,
          ),
        undone: ['Alpha', 'Beta', 'Gamma', '  Nested', '  KEEP'],
      },
      {
        name: 'in the place from which a block was moved here',
        here: (editor) => {
          at(editor, 'nested');
          editor.moveBlocksUp();
        },
        elsewhere: (blocks) =>
          blocks.map((block) =>
            block.id === 'c' ? { ...block, children: [paragraph('n', 'KEEP')] } : block,
          ),
        // The block cannot go back below "Gamma" and stays where it is.
        undone: ['Alpha', 'Beta', 'Nested', 'Gamma', '  KEEP'],
      },
      {
        name: 'within words that were typed here',
        here: (editor) => type(editor, 'c', ' one two'),
        elsewhere: (blocks) => reword(blocks, 'one two', 'one KEEP two'),
        undone: ['Alpha', 'Beta', 'GammaKEEP', '  Nested'],
      },
      {
        name: 'in a block that was added here',
        here: (editor) => editor.insertBlocks([paragraph('n', 'New') as never], 'c', 'before'),
        elsewhere: (blocks) => reword(blocks, 'New', 'New KEEP'),
        undone: ['Alpha', 'Beta', 'New KEEP', 'Gamma', '  Nested'],
      },
      {
        name: 'in a block that was moved here, by deleting some of it',
        here: (editor) => {
          at(editor, 'c');
          editor.moveBlocksUp();
        },
        elsewhere: (blocks) =>
          blocks.map((block) =>
            block.id === 'c'
              ? { ...block, children: [{ ...block.children[0]!, content: [] }] }
              : block,
          ),
        undone: ['Alpha', 'Beta', 'Gamma', '  '],
      },
      {
        name: 'by moving the block that was moved here, too',
        here: (editor) => {
          at(editor, 'c');
          editor.moveBlocksUp();
        },
        elsewhere: ([a, c, b]) => [{ ...a!, children: [c!] }, b!],
        // It is there once, and where it was put last.
        undone: ['Alpha', '  Gamma', '    Nested', 'Beta'],
      },
      {
        name: 'by joining the block that was moved here to another one',
        here: (editor) => {
          at(editor, 'c');
          editor.moveBlocksUp();
        },
        elsewhere: ([a, c, b]) => [
          a!,
          { ...b!, content: paragraph('b', 'BetaGamma').content, children: c!.children },
        ],
        undone: ['Alpha', 'BetaGamma', '  Nested'],
      },
      {
        name: 'by deleting what is below the block that was moved here',
        here: (editor) => {
          at(editor, 'c');
          editor.moveBlocksUp();
        },
        elsewhere: ([a, c, b]) => [a!, { ...c!, children: [] }, b!],
        undone: ['Alpha', 'Beta', 'Gamma'],
      },
      {
        name: 'by formatting the second half of a line that was split here',
        here: (editor) => {
          at(editor, 'b');
          editor.transact((tr) =>
            tr.setSelection(TextSelection.create(tr.doc, tr.selection.from + 2)),
          );
          press(editor, 'Enter');
        },
        elsewhere: (blocks) =>
          blocks.map((block, index) => (index === 2 ? { ...block, type: 'quote' } : block)),
        undone: ['Alpha', 'Beta', 'Gamma', '  Nested'],
      },
      {
        name: 'in front of a word that begins with the same letters',
        here: (editor) => {
          at(editor, 'c');
          editor.insertInlineContent('cat ');
        },
        elsewhere: (blocks) => reword(blocks, 'cat Gamma', 'car cat Gamma'),
        undone: ['Alpha', 'Beta', 'car Gamma', '  Nested'],
      },
      {
        name: 'in a line above, which begins with the letters that were typed here',
        here: (editor) => {
          at(editor, 'c');
          editor.insertInlineContent('The ');
        },
        elsewhere: (blocks) =>
          blocks.flatMap((block) =>
            block.id === 'c' ? [paragraph('c', 'This is new.'), { ...block, id: 'n' }] : [block],
          ),
        undone: ['Alpha', 'Beta', 'This is new.', 'Gamma', '  Nested'],
      },
      {
        name: 'in a word that begins with the letters that were typed here',
        here: (editor) => {
          at(editor, 'c');
          editor.insertInlineContent('The ');
        },
        elsewhere: (blocks) => reword(blocks, 'The Gamma', 'This is KEEP'),
        undone: ['Alpha', 'Beta', 'This is KEEP', '  Nested'],
      },
      {
        name: 'by splitting the line behind words that were typed here',
        here: (editor) => {
          setCursor(editor, 'Gam');
          editor.insertInlineContent(' mine');
        },
        elsewhere: (blocks) =>
          blocks.flatMap((block) =>
            block.id === 'c' ? [paragraph('c', 'Gam mine'), { ...block, ...half }] : [block],
          ),
        undone: ['Alpha', 'Beta', 'Gam', 'ma', '  Nested'],
      },
    ])('$name', ({ here, elsewhere, undone }) => {
      const editor = openEditor(start);
      // An older step, which must still find its place afterwards.
      type(editor, 'a', ' mine');
      editor.transact((tr) => closeHistory(tr));
      here(editor);
      showOutsideChange(editor, elsewhere(shown(editor)));
      const written = outline(shown(editor));

      editor.undo();
      expect(outline(shown(editor))).toEqual(['Alpha mine', ...undone.slice(1)]);
      editor.redo();
      expect(outline(shown(editor))).toEqual(written);
      editor.undo();
      editor.undo();
      expect(outline(shown(editor))).toEqual(undone);
      editor.redo();
      editor.redo();
      expect(outline(shown(editor))).toEqual(written);
    });

    it('and own text that cannot return to where it was', () => {
      const [first, last] = [paragraph('n', 'First'), paragraph('m', 'Last')];
      const parent = { ...paragraph('a', 'Alpha'), children: [first, last] };
      const editor = openEditor([parent, paragraph('b', 'Beta')]);
      type(editor, 'b', ' mine');
      editor.transact((tr) => closeHistory(tr));
      at(editor, 'n');
      press(editor, 'Backspace');
      expect(outline(shown(editor))).toEqual(['AlphaFirst', '  Last', 'Beta mine']);
      // Nothing is below "Alpha" any more, and undo can only put a block next to others.
      const [joined, beta] = shown(editor);
      showOutsideChange(editor, [{ ...joined!, children: [] }, last, beta!]);
      const written = outline(shown(editor));
      editor.undo();
      expect(outline(shown(editor))).toEqual(written);
      editor.undo();
      expect(outline(shown(editor))).toEqual(['AlphaFirst', 'Last', 'Beta']);
      editor.redo();
      editor.redo();
      expect(outline(shown(editor))).toEqual(written);
    });

    it('and own text in a line that was joined here and split elsewhere', () => {
      const [first, last] = [paragraph('n', 'First second'), paragraph('m', 'Last')];
      const editor = openEditor([{ ...paragraph('a', 'Alpha'), children: [first, last] }]);
      at(editor, 'n');
      press(editor, 'Backspace');
      expect(outline(shown(editor))).toEqual(['AlphaFirst second', '  Last']);
      const split = [paragraph('a', 'AlphaFirst'), paragraph('half', 'second', [last])];
      showOutsideChange(editor, split);
      // "First" would be taken out of the line, but could not go back below it.
      editor.undo();
      expect(outline(shown(editor))).toEqual(['AlphaFirst', 'second', '  Last']);
    });

    it('and what was below a block that is not there any more', () => {
      const editor = openEditor(start);
      at(editor, 'c');
      editor.moveBlocksUp();
      // Joined to the block above, which leaves the nested one behind, right below.
      const [a, c, b] = shown(editor);
      const joined = { ...a!, content: paragraph('a', 'AlphaGamma').content };
      showOutsideChange(editor, [joined, ...c!.children, b!]);
      editor.undo();
      expect(outline(shown(editor)).toSorted()).toEqual(['AlphaGamma', 'Beta', 'Nested']);
    });

    it('and every block of a document in which an id was stored twice', () => {
      const editor = openEditor([paragraph('a', 'Alpha'), paragraph('b', 'Beta')]);
      const twins = [paragraph('a', 'Alpha'), paragraph('b', 'Beta'), paragraph('a', 'Twin')];
      showOutsideChange(editor, twins);
      expect(shown(editor).map(({ id }) => id)).toEqual(['a', 'b', 'a']);
      type(editor, 'b', ' mine');
      editor.undo();
      expect(outline(shown(editor))).toEqual(['Alpha', 'Beta', 'Twin']);
      editor.redo();
      expect(outline(shown(editor))).toEqual(['Alpha', 'Beta mine', 'Twin']);
    });

    it('also after something was typed in the middle of it', () => {
      const editor = openEditor(start);
      at(editor, 'c');
      editor.moveBlocksUp();
      showOutsideChange(editor, reword(shown(editor), 'Gamma', 'Gamma KEEP THIS'));
      setCursor(editor, 'KEEP');
      editor.insertInlineContent(' all of');
      expect(outline(shown(editor))).toContain('Gamma KEEP all of THIS');
      editor.undo();
      editor.undo();
      expect(outline(shown(editor))).toEqual(['Alpha', 'Beta', 'Gamma KEEP THIS', '  Nested']);
    });
  });

  describe('leaves the cursor where it is', () => {
    const list = `- Parent
  - First child
  - Second child

Outro

| Mode | Loss |
| --- | --- |
| RDB | minutes |
| AOF | seconds |`;
    const colored = (blocks: DocBlock[], id: string): DocBlock[] =>
      blocks.map((block) => ({
        ...block,
        props: block.id === id ? { ...block.props, textColor: 'red' } : block.props,
        children: colored(block.children, id),
      }));

    it.each<[string, string, (blocks: DocBlock[], id: string) => DocBlock[], string]>([
      [
        'in a cell while others change',
        'RD',
        (blocks) => reword(reword(blocks, 'Loss', 'Lost'), 'seconds', 'a second'),
        'RD!B',
      ],
      [
        'in a cell while a row and a column are added',
        'RD',
        (blocks) =>
          blocks.map((block) => {
            if (block.type !== 'table') return block;
            const content = block.content as DocTable;
            const [head, ...rows] = content.rows.map(({ cells }) => ({
              cells: [...cells, cells[0]!],
            }));
            return { ...block, content: { ...content, rows: [head!, ...rows, rows[0]!] } };
          }),
        'RD!B',
      ],
      [
        'in a nested block while its neighbors change',
        'Fir',
        (blocks) => reword(reword(blocks, 'Parent', 'Father'), 'Second', 'Next'),
        'Fir!st child',
      ],
      [
        'in a nested block while one is added and one is removed',
        'Fir',
        ([first, ...others]) => [
          {
            ...first!,
            children: [paragraph('n', 'New'), first!.children[0]!],
          },
          ...others,
        ],
        'Fir!st child',
      ],
      [
        'in a cell with a text that is replaced',
        'min',
        (blocks) => reword(blocks, 'minutes', 'a day'),
        'a d!ay',
      ],
      ['in a block that gets a color', 'Out', colored, 'Out!ro'],
      ['in a block that gets something nested', 'Out', withNested, 'Out!ro'],
      [
        'in a block that becomes another kind',
        'Out',
        (blocks, id) => blocks.map((b) => (b.id === id ? { ...b, type: 'quote' } : b)),
        'Out!ro',
      ],
      [
        'in a block that is moved',
        'Out',
        (blocks, id) => {
          const moved = blocks.find((block) => block.id === id)!;
          return [...blocks.filter((block) => block !== moved), moved];
        },
        'Out!ro',
      ],
      [
        'in a block that gets a new line above, which takes over its id',
        'Out',
        (blocks, id) =>
          blocks.flatMap((block) =>
            block.id === id ? [paragraph(id, 'Other line'), { ...block, id: 'below' }] : [block],
          ),
        'Out!ro',
      ],
    ])('%s', (_, cursor, change, expected) => {
      const editor = openEditor(markdownToBlocks(list));
      editor.focus();
      setCursor(editor, cursor);
      const next = change(shown(editor), editor.getTextCursorPosition().block.id);
      showOutsideChange(editor, next);
      expect(shown(editor)).toEqual(shown(openEditor(next)));
      expect(editor.isFocused()).toBe(true);
      editor.insertInlineContent('!');
      expect(JSON.stringify(shown(editor))).toContain(`"${expected}"`);
    });

    it('but next to a drawing when its line is gone, so that nothing replaces the drawing', () => {
      const editor = openEditor([paragraph('a', 'Alpha'), drawing, paragraph('b', 'Beta')]);
      editor.focus();
      setCursor(editor, 'Al');
      showOutsideChange(editor, [drawing, paragraph('b', 'Beta')]);
      editor.insertInlineContent('!');
      expect(shown(editor)[0]!.type).toBe('drawing');
      expect(text(editor).at(-1)).toBe('!Beta');
    });
  });
});

it('undo keeps a word in merged cells whose own row was deleted elsewhere', () => {
  const [editor, other] = [0, 1].map(() =>
    openEditor(markdownToBlocks('| a | |\n| --- | --- |\n| b | KEEP |')),
  ) as [DocumentEditor, DocumentEditor];
  const { id } = editor.document[0]!;
  const table = editor.getExtension(TableBehaviorExtension)!;
  const cells = { anchor: { row: 0, col: 1 }, head: { row: 1, col: 1 } };
  expect(table.mergeCells({ id, ...cells })).toBe(true);
  showOutsideChange(other, shown(editor));
  const row = { id: other.document[0]!.id, rowIndex: 1 };
  other.getExtension(TableBehaviorExtension)!.deleteRow(row);
  showOutsideChange(editor, shown(other));
  expect(text(editor)).toEqual(['a | KEEP']);
  editor.undo();
  expect(text(editor)).toEqual(['a | KEEP']);
});
