import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { expect, it, vi } from 'vitest';
import { NoteHost, openNote } from '.';

// Whatever needs its editor is in tests/e2e/notes.spec.ts: this browser cannot tell where something is.
const anchor = new DOMRect(10, 10, 80, 40);

it('closes when the mouse has left it and a shape that is no element', () => {
  render(<NoteHost />, { wrapper: MemoryRouter });
  vi.useFakeTimers();
  act(() => void openNote({ anchor, value: 'Fast', label: 'Note' }));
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
