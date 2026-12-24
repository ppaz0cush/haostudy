import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
