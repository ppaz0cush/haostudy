import { useEffect, useRef } from 'react';
import { addWaitingInput, removeWaitingInput } from '../lib/waiting-input';
import { useWhenLeaving } from './use-when-leaving';

/**
 * For fields that keep what is typed to themselves until they are left. `callback` takes it over when that happens, when the
 * field disappears, when the page is left and with Ctrl+S. Until then, the app does not claim that everything is saved.
 * With `pause`, it is also called after so many ms without typing, because a crash would lose the text.
 */
export function useUncommittedInput(callback: () => void, pause?: number) {
  const latest = useRef(callback);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    latest.current = callback;
  });

  const clear = () => {
    clearTimeout(timer.current);
    removeWaitingInput(latest);
  };
  const commit = () => {
    clear();
    callback();
  };
  useWhenLeaving(commit);

  return {
    /** Something was typed. Without `pauses`, it is only taken over when the field is left. */
    note: (pauses = true) => {
      const run = () => {
        clear();
        latest.current();
      };
      addWaitingInput(latest, run);
      clearTimeout(timer.current);
      if (pause !== undefined && pauses) timer.current = setTimeout(run, pause);
    },
    /** The field is left. */
    commit,
    /** The user has given up what was typed. */
    clear,
  };
}
