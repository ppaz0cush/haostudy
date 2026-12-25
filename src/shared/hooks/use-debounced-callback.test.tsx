import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handOverInput, useHasWaitingInput } from '../lib/waiting-input';
import { useDebouncedCallback } from './use-debounced-callback';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const setup = () => {
  const save = vi.fn();
  const hook = renderHook(() => useDebouncedCallback(save, 300));
  return { save, type: (text: string) => act(() => hook.result.current.call(text)), ...hook };
};

describe('useDebouncedCallback', () => {
  it('waits for a pause and passes the latest value on once', () => {
    const { save, type } = setup();
    type('a');
    vi.advanceTimersByTime(200);
    type('ab');
    vi.advanceTimersByTime(299);
    expect(save).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(save.mock.calls).toEqual([['ab']]);
  });

  it('does not wait for ever when somebody types without a pause', () => {
    const { save, type } = setup();
    for (let letters = 1; letters <= 25; letters++) {
      type('a'.repeat(letters));
      vi.advanceTimersByTime(100);
    }
    expect(save.mock.calls).toEqual([['a'.repeat(20)]]);
    vi.advanceTimersByTime(300);
    expect(save).toHaveBeenLastCalledWith('a'.repeat(25));
  });

  it('says that something waits, and hands it over when asked', () => {
    const { save, type, result } = setup();
    const { result: isWaiting } = renderHook(useHasWaitingInput);
    expect(isWaiting.current).toBe(false);
    type('a');
    expect(isWaiting.current).toBe(true);
    act(handOverInput);
    expect(save.mock.calls).toEqual([['a']]);
    expect(isWaiting.current).toBe(false);

    type('ab');
    act(() => void result.current.cancel());
    expect(isWaiting.current).toBe(false);
  });

  it.each(['pagehide', 'visibilitychange'])('does not lose the last value on %s', (type) => {
    const hook = setup();
    hook.type('last words');
    window.dispatchEvent(new Event(type));
    expect(hook.save).toHaveBeenCalledWith('last words');
    vi.advanceTimersByTime(1000);
    expect(hook.save).toHaveBeenCalledTimes(1);
  });

  it('does not lose the last value when the component disappears', () => {
    const { save, type, unmount } = setup();
    type('last words');
    unmount();
    expect(save).toHaveBeenCalledWith('last words');
  });
});
