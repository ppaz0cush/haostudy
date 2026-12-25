import { BlockNoteEditor } from '@blocknote/core';
import { closeHistory } from '@tiptap/pm/history';
import { TextSelection } from '@tiptap/pm/state';
import { describe, expect, it } from 'vitest';
import { documentToPlainText, markdownToBlocks, type DocBlock, type DocTable } from '@/domain';
import { fromEditor, schema, toEditor, type DocumentEditor } from './editor-schema';
import { showOutsideChange } from './outside-changes';
import { keepOutsideText } from './outside-text';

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

function openEditor(blocks: DocBlock[]): DocumentEditor {
  const editor = BlockNoteEditor.create({
    schema,
    extensions: [keepOutsideText],
    initialContent: toEditor(blocks),
  });
  // Undo does nothing in an editor that is not on the page.
  editor.mount(document.body.appendChild(document.createElement('div')));
  return editor;
}

const shown = (editor: DocumentEditor) => fromEditor(editor.document);
const text = (editor: DocumentEditor) => documentToPlainText(shown(editor)).split('\n');
/** One line for each block, indented like the block. */
const outline = (blocks: DocBlock[], indentation = ''): string[] =>
  blocks.flatMap((block) => [
    indentation + documentToPlainText([{ ...block, children: [] }]),
    ...outline(block.children, `${indentation}  `),
  ]);
/** Replaces words wherever they are, as another editor would have done. */
const reword = (blocks: DocBlock[], from: string, to: string): DocBlock[] =>
  JSON.parse(JSON.stringify(blocks).replace(from, to)) as DocBlock[];
const paragraph = (id: string, words: string): DocBlock => ({ ...markdownToBlocks(words)[0]!, id });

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
    /** Puts the cursor behind the given words, which may be in the middle of a block or in a cell. */
    function setCursor(editor: DocumentEditor, words: string): void {
      let position = 0;
      editor.prosemirrorState.doc.descendants((node, start) => {
        if (node.text?.includes(words)) position = start + node.text.indexOf(words) + words.length;
      });
      editor.focus();
      editor.transact((tr) => tr.setSelection(TextSelection.create(tr.doc, position)));
    }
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
      setCursor(editor, cursor);
      const next = change(shown(editor), editor.getTextCursorPosition().block.id);
      showOutsideChange(editor, next);
      expect(shown(editor)).toEqual(shown(openEditor(next)));
      expect(editor.isFocused()).toBe(true);
      editor.insertInlineContent('!');
      expect(JSON.stringify(shown(editor))).toContain(`"${expected}"`);
    });
  });
});
