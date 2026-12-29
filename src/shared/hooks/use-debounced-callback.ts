import { useRef } from 'react';
import { UI } from '../config/ui-config';
import { addWaitingInput, removeWaitingInput } from '../lib/waiting-input';
import { useWhenLeaving } from './use-when-leaving';

/**
 * Calls `callback` once the calls pause for `delay` ms, or have gone on for a while without a pause. `flush` runs a
 * waiting call at once. That also happens on unmount and when the page is left, so nothing typed last is lost.
 * `cancel` drops a waiting call and tells whether there was one. What is no input of the user, such as how far something is
 * scrolled, does not count as something that still has to be saved.
 */
export function useDebouncedCallback<A extends unknown[]>(
  callback: (...args: A) => void,
  delay: number,
  { isInput = true }: { isInput?: boolean } = {},
): { call: (...args: A) => void; flush: () => void; cancel: () => boolean } {
  const state = useRef<{ timer?: ReturnType<typeof setTimeout>; args?: A; since?: number }>({});

  const clear = () => {
    clearTimeout(state.current.timer);
    state.current = {};
    removeWaitingInput(state);
  };
  const flush = () => {
    const { args } = state.current;
    clear();
    if (args) callback(...args);
  };

  useWhenLeaving(flush);

  return {
    call: (...args) => {
      const { timer, since = performance.now() } = state.current;
      clearTimeout(timer);
      const left = since + UI.longestInputDelay - performance.now();
      state.current = { args, since, timer: setTimeout(flush, Math.max(0, Math.min(delay, left))) };
      if (isInput) addWaitingInput(state, flush);
    },
    flush,
    cancel: () => {
      const wasWaiting = state.current.args !== undefined;
      clear();
      return wasWaiting;
    },
  };
}
