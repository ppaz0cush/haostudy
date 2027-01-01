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
  act(() => void openNote({ anchor, value: 'Fast', label: 'Note on Redis', onChange }));
  await userEvent.keyboard('{Escape}');
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(onChange).not.toHaveBeenCalled();

  act(
    () =>
      void openNote({ anchor, value: 'Fast', label: 'Note on Redis', isWriting: true, onChange }),
  );
  await userEvent.type(field(), ' và nhỏ 🎯');
  fireEvent.pointerDown(document.body);
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(onChange).toHaveBeenCalledExactlyOnceWith('Fast và nhỏ 🎯');
});

it('loses nothing when another one takes its place', async () => {
  const onChange = vi.fn();
  act(
    () => void openNote({ anchor, value: '', label: 'Note on Redis', isWriting: true, onChange }),
  );
  await userEvent.type(field(), 'In memory');
  act(() => void openNote({ anchor, value: 'Other', label: 'Note on Kafka', isWriting: true }));
  expect(onChange).toHaveBeenCalledExactlyOnceWith('In memory');
  expect(field('Note on Kafka')).toHaveValue('Other');
});

it('stays while somebody writes in it, whatever the mouse touches on its way', async () => {
  const label = 'Note on Redis';
  act(() => void openNote({ anchor, value: 'Fast', label }));
  await userEvent.type(field(), '!');
  act(() => void openNote({ anchor, value: 'Fast', label }));
  act(() => void openNote({ anchor, value: 'Other', label: 'Note on Kafka' }));
  expect(field()).toHaveValue('Fast!');
  // Whoever asks for another one wants to write there.
  act(() => void openNote({ anchor, value: '', label: 'Note on Kafka', isWriting: true }));
  expect(field('Note on Kafka')).toHaveFocus();
});

it('closes when the mouse has left it and a shape that is no element', () => {
  vi.useFakeTimers();
  act(() => void openNote({ anchor: new DOMRect(10, 10, 80, 40), value: 'Fast', label: 'Note' }));
  const moveTo = (clientX: number, clientY: number) => {
    fireEvent.pointerMove(document.body, { clientX, clientY });
    act(() => void vi.advanceTimersByTime(1000));
  };
  moveTo(60, 30);
  expect(screen.getByRole('dialog')).toBeVisible();
  moveTo(500, 300);
  expect(screen.queryByRole('dialog')).toBeNull();
  vi.useRealTimers();
});

it('hands itself over when it becomes a concept, and is not stored as a note any more', async () => {
  const [onChange, onMakeConcept] = [vi.fn(), vi.fn()];
  const label = 'Note on Redis';
  act(() => void openNote({ anchor, value: 'Fast', label, onChange, onMakeConcept }));
  await userEvent.type(field(), '!');
  await userEvent.click(screen.getByRole('button', { name: 'Make it a concept' }));
  expect(onMakeConcept).toHaveBeenCalledExactlyOnceWith('Fast!');
  expect(onChange).not.toHaveBeenCalled();
  expect(screen.queryByRole('dialog')).toBeNull();
});

it('can only be read in an earlier version', () => {
  const given = { anchor, value: 'Fast', label: 'Note on Redis', readOnly: true };
  act(() => void openNote({ ...given, onMakeConcept: () => {} }));
  expect(field()).toHaveAttribute('readonly');
  expect(screen.queryByRole('button')).toBeNull();
});
