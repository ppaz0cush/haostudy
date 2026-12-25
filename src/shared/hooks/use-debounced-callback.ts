import { useRef } from 'react';
import { useWhenLeaving } from './use-when-leaving';

/**
 * Calls `callback` once the calls pause for `delay` ms. `flush` runs a waiting call at once.
 * That also happens on unmount and when the page is left, so nothing typed last is lost.
 * `cancel` drops a waiting call and tells whether there was one.
 */
export function useDebouncedCallback<A extends unknown[]>(
  callback: (...args: A) => void,
  delay: number,
): { call: (...args: A) => void; flush: () => void; cancel: () => boolean } {
  const state = useRef<{ timer?: ReturnType<typeof setTimeout>; args?: A }>({});

  const flush = () => {
    const { timer, args } = state.current;
    clearTimeout(timer);
    state.current = {};
    if (args) callback(...args);
  };

  useWhenLeaving(flush);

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
