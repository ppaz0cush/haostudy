import { useEffect, useEffectEvent } from 'react';
import { UI } from '@/shared/config/ui-config';

/**
 * Calls `callback` whenever something may have changed elsewhere, for example in another tab or on another computer: when
 * the user comes back to the page, when the connection does, and regularly while the page is visible.
 */
export function useRecheck(callback: () => void): void {
  const latest = useEffectEvent(callback);
  useEffect(() => {
    const run = () => document.visibilityState === 'visible' && latest();
    const timer = setInterval(run, UI.recheckInterval);
    document.addEventListener('visibilitychange', run);
    window.addEventListener('focus', run);
    window.addEventListener('online', run);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', run);
      window.removeEventListener('focus', run);
      window.removeEventListener('online', run);
    };
  }, []);
}
