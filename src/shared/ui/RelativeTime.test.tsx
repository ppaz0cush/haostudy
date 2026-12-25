import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RelativeTime } from './RelativeTime';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

it('goes on counting while the page stays open', () => {
  render(<RelativeTime at={new Date().toISOString()} />);
  expect(screen.getByText('just now')).toBeInTheDocument();
  act(() => void vi.advanceTimersByTime(3 * 60_000));
  expect(screen.getByText('3m ago')).toBeInTheDocument();
});
