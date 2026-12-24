import { useEffect, useEffectEvent, useRef } from 'react';

/**
 * Calls `callback` once the calls pause for `delay` ms. `flush` runs a waiting call at once,
 * which also happens on unmount so that nothing typed last is lost.
 */
export function useDebouncedCallback<A extends unknown[]>(
  callback: (...args: A) => void,
  delay: number,
): { call: (...args: A) => void; flush: () => void } {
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
    return () => {
      const { timer, args } = pending.current;
      clearTimeout(timer);
      pending.current = {};
      if (args) latest(...args);
    };
  }, []);

  return {
    call: (...args) => {
      clearTimeout(state.current.timer);
      state.current = { args, timer: setTimeout(flush, delay) };
    },
    flush,
  };
}
