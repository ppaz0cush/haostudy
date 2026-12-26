import { act, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useComputer, useLastBackup, useSaveStatus, watchForChanges } from '@/data';
import { BackupReminder } from './BackupReminder';

const on = (day: number) => vi.setSystemTime(new Date(2027, 0, day, 12));
const saveSomething = () => act(() => useSaveStatus.setState({ lastSavedAt: Date.now() }));
const reminder = () => screen.queryByRole('link')?.textContent ?? null;

let stopWatching: () => void;
beforeEach(() => {
  vi.useFakeTimers();
  on(1);
  useLastBackup.setState({ at: null, changedSince: null });
  useSaveStatus.setState({ lastSavedAt: null });
  useComputer.setState({ status: null });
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

    // It did not know yet that something was changed here before.
    act(() => useLastBackup.setState({ changedSince: new Date(2027, 0, 1).toISOString() }));
    expect(reminder()).toBeNull();

    saveSomething();
    on(38);
    saveSomething();
    expect(reminder()).toContain('Last backup');
  });

  it('comes at once when the backup of the day or its copy has failed, and goes when one has worked', () => {
    const says = (problem: string | null, ofCopy: string | null) =>
      act(() => {
        const second = { folder: 'D:\\HaoStudy', at: null, problem: ofCopy };
        useComputer.setState({
          status: { backup: { last: null, problem, second }, version: null },
        });
      });
    says('No space left', null);
    expect(reminder()).toBe('The backup has failed');
    says(null, 'The folder does not exist');
    expect(reminder()).toBe('The backup has failed');
    says(null, null);
    expect(reminder()).toBeNull();
  });
});
