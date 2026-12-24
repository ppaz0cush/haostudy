import { useEffect, useEffectEvent, useRef } from 'react';

const LEAVING = ['pagehide', 'beforeunload', 'visibilitychange'] as const;

/**
 * Calls `callback` once the calls pause for `delay` ms. `flush` runs a waiting call at once.
 * That also happens on unmount and when the page is left, so nothing typed last is lost.
 * `cancel` drops a waiting call and tells whether there was one.
 */
export function useDebouncedCallback<A extends unknown[]>(
  callback: (...args: A) => void,
  delay: number,
): { call: (...args: A) => void; flush: () => void; cancel: () => boolean } {
  const latest = useEffectEvent(callback);
  const state = useRef<{ timer?: ReturnType<typeof setTimeout>; args?: A }>({});

  const flush = () => {
    const { timer, args } = state.current;
    clearTimeout(timer);
    state.current = {};
    if (args) callback(...args);
  };

  useEffect(() => {
    const pending = state;
    const run = () => {
      const { timer, args } = pending.current;
      clearTimeout(timer);
      pending.current = {};
      if (args) latest(...args);
    };
    // Capturing makes this run before the data layer secures its unsaved changes.
    for (const type of LEAVING) window.addEventListener(type, run, { capture: true });
    return () => {
      for (const type of LEAVING) window.removeEventListener(type, run, { capture: true });
      run();
    };
  }, []);

  return {
    call: (...args) => {
      clearTimeout(state.current.timer);
      state.current = { args, timer: setTimeout(flush, delay) };
    },
    flush,
    cancel: () => {
      const wasWaiting = state.current.args !== undefined;
      clearTimeout(state.current.timer);
      state.current = {};
      return wasWaiting;
    },
  };
}
