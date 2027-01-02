import { GapCursor } from '@tiptap/pm/gapcursor';
import { TextSelection } from '@tiptap/pm/state';
import { beforeEach, expect, it, vi } from 'vitest';
import { COLUMN, COLUMN_LIST, type DocBlock } from '@/domain';
import { TEXT_TYPES } from './block-types';
import { chosenBlocks } from './chosen-blocks';
import { toEditor, type DocumentEditor } from './editor-schema';
import { openEditor, paragraph, shown } from './testing';
import { turnInto } from './turn-into';

const START = '|L1, L2(L3) | R1, R2|, Z';
const column = (id: string, ...children: DocBlock[]): DocBlock => ({
  id,
  type: COLUMN,
  props: { width: 1 },
  children,
});
const list = (id: string, ...children: DocBlock[]): DocBlock => ({
  id,
  type: COLUMN_LIST,
  props: {},
  children,
});

let editor: DocumentEditor;
beforeEach(() => {
  vi.stubGlobal('ClipboardEvent', class extends Event {});
  const left = column(
    'left',
    paragraph('l1', 'L1'),
    paragraph('l2', 'L2', [paragraph('l3', 'L3')]),
  );
  const right = column('right', paragraph('r1', 'R1'), paragraph('r2', 'R2'));
  editor = openEditor([list('list', left, right), paragraph('z', 'Z')]);
});

/** The text in one line, with the columns between strokes. */
const lineOf = (blocks: readonly DocBlock[]): string =>
  blocks
    .map(({ type, content, children }) => {
      if (type === COLUMN_LIST) {
        return `|${children.map((one) => lineOf(one.children)).join(' | ')}|`;
      }
      const words = (content as { text: string }[]).map(({ text }) => text).join('');
      return words + (children.length > 0 ? `(${lineOf(children)})` : '');
    })
    .join(', ');

function choose(from: string, to = from): void {
  const at = new Map<string, number>();
  editor.prosemirrorState.doc.descendants((node, position) => {
    if (node.isText) at.set(node.text!, position);
  });
  editor.transact((tr) =>
    tr.setSelection(TextSelection.create(tr.doc, at.get(from)!, at.get(to)! + to.length)),
  );
}

function copy(): string {
  const copied: Record<string, string> = {};
  const clipboardData = {
    clearData: () => {},
    setData: (type: string, data: string) => void (copied[type] = data),
  };
  const event = new Event('copy', { bubbles: true, cancelable: true });
  editor.domElement!.dispatchEvent(Object.assign(event, { clipboardData }));
  return copied['blocknote/html'] ?? '';
}

it.each([
  ['L1', 'R2', `${START}, |L1, L2(L3) | R1, R2|`, '|L1, L2(L3) | R1, L1, L2(L3), R1, R2, R2|, Z'],
  ['L2', 'R1', `${START}, |L2(L3) | R1|`, '|L1, L2(L3) | R1, L2(L3), R1, R2|, Z'],
  // BlockNote alone copies nothing of this one.
  ['L3', 'R1', `${START}, |L3 | R1|`, '|L1, L2(L3) | R1, L3, R1, R2|, Z'],
  ['R2', 'Z', `${START}R2, Z`, '|L1, L2(L3) | R1R2, Z, R2|, Z'],
])(
  'copies %s to %s, with columns outside of columns and without them inside',
  (from, to, outside, inside) => {
    choose(from, to);
    const copied = copy();
    for (const [place, expected] of [
      ['z', outside],
      ['r1', inside],
    ] as const) {
      editor.setTextCursorPosition(place, 'end');
      editor.pasteHTML(copied, true);
      expect(lineOf(shown(editor))).toBe(expected);
      editor.undo();
      expect(lineOf(shown(editor))).toBe(START);
    }
  },
);

it('lays columns open that get into a column with what is around them', () => {
  const inner = list(
    'inner',
    column('a', paragraph('i1', 'I1')),
    column('b', paragraph('i2', 'I2')),
  );
  editor.insertBlocks(toEditor([paragraph('box', 'Box', [inner])]), 'r1', 'after');
  expect(lineOf(shown(editor))).toBe('|L1, L2(L3) | R1, Box(I1, I2), R2|, Z');
  editor.undo();
  expect(lineOf(shown(editor))).toBe(START);
});

it('makes something else of exactly the lines that are chosen', () => {
  choose('L3', 'R1');
  turnInto(
    editor,
    chosenBlocks(editor)!,
    TEXT_TYPES.find(({ type }) => type === 'quote')!,
  );
  const quotes: string[] = [];
  editor.forEachBlock(({ id, type }) => {
    if (type === 'quote') quotes.push(id);
    return true;
  });
  expect(quotes).toEqual(['l3', 'r1']);
});

it('takes apart what has lost its columns when a block is removed', () => {
  editor.removeBlocks(['r1', 'r2']);
  expect(lineOf(shown(editor))).toBe('L1, L2(L3), Z');
  editor.undo();
  expect(lineOf(shown(editor))).toBe(START);
});

it('lets the cursor stand between two drawings in a column', () => {
  const divider = (id: string): DocBlock => ({ id, type: 'divider', props: {}, children: [] });
  const { doc } = openEditor([
    list('list', column('left', divider('a'), divider('b')), column('right', paragraph('c', 'c'))),
  ]).prosemirrorState;
  const places: unknown[] = [];
  doc.descendants((node, position) => {
    const cursor = new GapCursor(doc.resolve(position)).getBookmark().resolve(doc);
    if (cursor instanceof GapCursor) places.push(node.attrs.id);
  });
  expect(places).toContain('b');
});
