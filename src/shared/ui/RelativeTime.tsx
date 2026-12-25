import { useSyncExternalStore } from 'react';
import { UI } from '@/shared/config/ui-config';
import { formatDateTime, formatRelative } from '@/shared/lib/format';

function onTick(listener: () => void): () => void {
  const timer = setInterval(listener, UI.relativeTimeInterval);
  return () => clearInterval(timer);
}

/** Says how long ago something was, also while the page stays open. Pointing at it shows the exact time. */
export function RelativeTime({ at, className }: { at: string; className?: string }) {
  // Only a text that has changed is drawn again, so that a table full of dates costs nothing.
  const text = useSyncExternalStore(onTick, () => formatRelative(at));
  return (
    <time dateTime={at} title={formatDateTime(at)} className={className}>
      {text}
    </time>
  );
}
