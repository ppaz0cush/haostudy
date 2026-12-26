import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { transact, useEntities } from '@/data';
import { addQuestion } from '@/data/testing';
import { beginAttempt, deleteAttempts, updateAttempt, type Id } from '@/domain';
import { useAttemptClocks, useRunningClock } from './attempt-clock';

let id: Id;
beforeEach(() => {
  vi.useFakeTimers();
  useAttemptClocks.setState({ clocks: {} });
  const questionId = addQuestion('Design Ticketmaster').id;
  id = transact({ label: 'Begin' }, (tx) => beginAttempt(tx, { questionId, plannedMinutes: 45 }))!;
});
afterEach(() => void vi.useRealTimers());

const open = () => renderHook(() => useRunningClock(id));
const wait = (seconds: number) => {
  act(() => {
    vi.advanceTimersByTime(seconds * 1000);
  });
};
const stored = () => useEntities.getState().attempts.get(id)?.seconds;
const storeSeconds = (seconds: number) =>
  transact({ label: 'Time' }, (tx) => updateAttempt(tx, id, { seconds }));

describe('the clock of an attempt', () => {
  it('counts while the attempt is open, and is stored now and then and when it is left', () => {
    const page = open();
    wait(59);
    expect([page.result.current, stored()]).toEqual([59, 0]);
    wait(31);
    expect([page.result.current, stored()]).toEqual([90, 60]);
    page.unmount();
    wait(500);
    expect(stored()).toBe(90);
    expect(open().result.current).toBe(90);
  });

  it('goes on after a crash with the last second that was seen, and leaves out a night', () => {
    const lastSeen = (secondsAgo: number) =>
      useAttemptClocks.setState({
        clocks: { [id]: { seconds: 100, seenAt: Date.now() - secondsAgo * 1000 } },
      });
    lastSeen(5);
    const page = open();
    expect(page.result.current).toBe(105);
    page.unmount();
    storeSeconds(0);
    lastSeen(8 * 3600);
    expect(open().result.current).toBe(100);
  });

  it('is not disturbed when the clock of the computer is set', () => {
    const page = open();
    wait(10);
    vi.setSystemTime(Date.now() - 3600_000);
    wait(10);
    vi.setSystemTime(Date.now() + 60_000);
    wait(10);
    expect(page.result.current).toBe(30);
  });

  it('counts once when two tabs are open', () => {
    const [one, two] = [open(), open()];
    wait(20);
    expect([one.result.current, two.result.current]).toEqual([20, 20]);
  });

  it('goes on with what another computer has counted', () => {
    useAttemptClocks.setState({ clocks: { [id]: { seconds: 100, seenAt: Date.now() - 1000 } } });
    storeSeconds(900);
    expect(open().result.current).toBe(900);
  });

  it('brings nothing back that was thrown away meanwhile', () => {
    const page = open();
    wait(10);
    transact({ label: 'Throw away' }, (tx) => deleteAttempts(tx, [id]));
    page.unmount();
    expect(stored()).toBeUndefined();
    expect(useAttemptClocks.getState().clocks).toEqual({});
  });
});
