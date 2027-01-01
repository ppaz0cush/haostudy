import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it, vi } from 'vitest';
import { NoteHost, openNote } from '.';
import { useOpenNote } from './open-note';

const anchor = { x: 10, y: 10 };
beforeEach(() => {
  useOpenNote.setState({ open: null });
  render(<NoteHost />);
});
const field = (name = 'Note on Redis') => screen.getByRole('textbox', { name });

it('says what was written when it closes, and only if it is different', async () => {
  const onChange = vi.fn();
  act(() => openNote({ anchor, value: 'Fast', label: 'Note on Redis', onChange }));
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(onChange).not.toHaveBeenCalled();

  act(() => openNote({ anchor, value: 'Fast', label: 'Note on Redis', isWriting: true, onChange }));
  await userEvent.type(field(), ' và nhỏ 🎯');
  fireEvent.pointerDown(document.body);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(onChange).toHaveBeenCalledExactlyOnceWith('Fast và nhỏ 🎯');
});

it('loses nothing when another one takes its place', async () => {
  const onChange = vi.fn();
  act(() => openNote({ anchor, value: '', label: 'Note on Redis', isWriting: true, onChange }));
  await userEvent.type(field(), 'In memory');
  act(() => openNote({ anchor, value: 'Other', label: 'Note on Kafka' }));
  expect(onChange).toHaveBeenCalledExactlyOnceWith('In memory');
  expect(field('Note on Kafka')).toHaveValue('Other');
});

it('hands itself over when it becomes a concept, and is not stored as a note any more', async () => {
  const [onChange, onMakeConcept] = [vi.fn(), vi.fn()];
  const label = 'Note on Redis';
  act(() => openNote({ anchor, value: 'Fast', label, onChange, onMakeConcept }));
  await userEvent.type(field(), '!');
  await userEvent.click(screen.getByRole('button', { name: 'Make it a concept' }));
  expect(onMakeConcept).toHaveBeenCalledExactlyOnceWith('Fast!');
  expect(onChange).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('can only be read in an earlier version', () => {
  const given = { anchor, value: 'Fast', label: 'Note on Redis', readOnly: true };
  act(() => openNote({ ...given, onMakeConcept: () => {} }));
  expect(field()).toHaveAttribute('readonly');
  expect(screen.queryByRole('button')).toBeNull();
});
