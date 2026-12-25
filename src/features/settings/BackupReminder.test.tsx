import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSaveStatus } from '@/data';
import { BackupReminder } from './BackupReminder';
import { useLastBackup, watchForChanges } from './last-backup';

const on = (day: number) => vi.setSystemTime(new Date(2027, 0, day, 12));
const saveSomething = () => act(() => useSaveStatus.setState({ lastSavedAt: Date.now() }));
const reminder = () => screen.queryByRole('link')?.textContent ?? null;

let stopWatching: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  on(1);
  useLastBackup.setState({ at: null, changedSince: null });
  useSaveStatus.setState({ lastSavedAt: null });
  stopWatching = watchForChanges();
  render(<BackupReminder />, { wrapper: MemoryRouter });
});
afterEach(() => {
  stopWatching();
  vi.useRealTimers();
});

describe('the reminder of a backup', () => {
  it('counts from the first change that is in no backup, also while the app stays open', () => {
    saveSomething();
    on(7);
    saveSomething();
    expect(reminder()).toBeNull();
    on(9);
    saveSomething();
    expect(reminder()).toBe('No backup yet');
  });

  it('stays away when nothing was changed since the last backup', () => {
    saveSomething();
    act(() => useLastBackup.setState({ at: new Date().toISOString(), changedSince: null }));
    on(30);
    // For example a second tab, which shares the time of the backup.
    act(() => useLastBackup.setState({ at: new Date().toISOString() }));
    expect(reminder()).toBeNull();

    saveSomething();
    on(38);
    saveSomething();
    expect(reminder()).toContain('Last backup');
  });
});
