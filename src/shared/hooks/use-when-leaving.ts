import { useEffect, useEffectEvent } from 'react';

const LEAVING = ['pagehide', 'beforeunload', 'visibilitychange'] as const;

/**
 * Calls `callback` when the component disappears and when the page is left, which is the last chance to
 * save what was typed. Leaving a page fires several of these events, and the user may come back, so
 * `callback` has to remember what it has saved.
 */
export function useWhenLeaving(callback: () => void): void {
  const latest = useEffectEvent(callback);
  useEffect(() => {
    const run = () => latest();
    // Capturing makes this run before the data layer secures its unsaved changes when a tab is hidden. When it is closed,
    // the order is another one, and the data layer asks for what was typed (`waiting-input`).
    for (const type of LEAVING) window.addEventListener(type, run, { capture: true });
    return () => {
      for (const type of LEAVING) window.removeEventListener(type, run, { capture: true });
      run();
    };
  }, []);
}
