import type { ReactNode } from 'react';
import { EmptyState } from '@/shared/ui/feedback';

/** Shown in place of a text that was written and is not stored. An empty document would hide that it got lost. */
export function MissingText({ action }: { action?: ReactNode }) {
  return (
    <EmptyState
      title="This text is missing"
      description="It was written, but it is not stored any more. An earlier version may be in the version history, and a backup may contain it as well."
      action={action}
    />
  );
}
