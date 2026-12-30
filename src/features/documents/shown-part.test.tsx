import { AllSelection } from '@tiptap/pm/state';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DocBlock } from '@/domain';
import type { DocumentEditor } from './editor-schema';
import { showOutsideChange } from './outside-changes';
import { continueSection, showSection } from './shown-part';
import { openEditor, outline, paragraph, press, setCursor, shown } from './testing';

const heading = (id: string, words: string, level: number): DocBlock => {
  const block = paragraph(id, words);
  return { ...block, type: 'heading', props: { ...block.props, level } };
};
const START = [
  heading('one', 'One', 2),
  paragraph('a', 'first'),
  heading('deep', 'Deep', 3),
  paragraph('b', 'second'),
  paragraph('c', 'third'),
  heading('next', 'Next', 3),
  paragraph('d', 'fourth'),
];

let editor: DocumentEditor;
const lines = () => outline(shown(editor)).filter(Boolean);
const visible = () =>
  [...editor.domElement!.querySelectorAll('.bn-block-outer')]
    .filter((block) => !block.closest('.doc-hidden'))
    .map((block) => block.textContent);
const all = lines;

beforeEach(() => {
  editor = openEditor(START);
  showSection(editor, 'deep');
});

describe('only one section is shown', () => {
  it('with what is below it, or everything again', () => {
    expect(visible()).toEqual(['Deep', 'second', 'third']);
    showSection(editor, 'one');
    expect(visible()).toHaveLength(START.length);
    showSection(editor, 'next');
    expect(visible()).toEqual(['Next', 'fourth']);
    showSection(editor, null);
    expect(visible()).toHaveLength(START.length);
  });

  it('and what is written there is part of the whole text', () => {
    setCursor(editor, 'third');
    press(editor, 'Enter');
    editor.insertInlineContent('new');
    editor.updateBlock('deep', { type: 'paragraph' });
    expect(visible()).toEqual(['Deep', 'second', 'third', 'new']);
    expect(all()).toEqual(['One', 'first', 'Deep', 'second', 'third', 'new', 'Next', 'fourth']);
  });

  it('and nothing reaches what is hidden', () => {
    const before = all();
    editor.setTextCursorPosition('deep', 'start');
    press(editor, 'Backspace');
    press(editor, 'Backspace');
    editor.setTextCursorPosition('c', 'end');
    press(editor, 'Delete');
    editor.setTextCursorPosition('deep');
    editor.moveBlocksUp();
    editor.removeBlocks(['d']);
    expect(all().filter((line) => line !== 'Deep')).toEqual(before.filter((l) => l !== 'Deep'));

    editor.transact((tr) => tr.setSelection(new AllSelection(tr.doc)));
    editor.transact((tr) => tr.deleteSelection());
    expect(all()).toEqual(['One', 'first', 'Next', 'fourth']);
    editor.undo();
    expect(all()).toEqual(before);
  });

  it('and the cursor stays in it', () => {
    editor.setTextCursorPosition('a');
    expect(editor.getTextCursorPosition().block.id).toBe('deep');
    editor.setTextCursorPosition('d');
    expect(editor.getTextCursorPosition().block.id).toBe('c');
    continueSection(editor);
    editor.insertInlineContent('!');
    expect(all()).toContain('third!');
  });

  it('and what others write arrives everywhere', () => {
    showOutsideChange(editor, [
      paragraph('z', 'above'),
      ...START.map((block) => (block.id === 'd' ? paragraph('d', 'changed') : block)),
    ]);
    expect(all()).toContain('changed');
    expect(visible()).toEqual(['Deep', 'second', 'third']);
  });
});
