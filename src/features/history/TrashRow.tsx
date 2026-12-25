import type { LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { formatDateTime, formatRelative } from '@/shared/lib/format';
import { Button } from '@/shared/ui/Button';

interface TrashRowProps {
  icon: LucideIcon;
  title: string;
  description: ReactNode;
  /** For example "Deleted". */
  verb: string;
  at: string;
  actor: string;
  onRestore: () => Promise<void>;
  onDelete: () => Promise<void>;
}

/** Something that can be restored or deleted for good. */
export function TrashRow(props: TrashRowProps) {
  const { icon: Icon, title, description, verb, at, actor, onRestore, onDelete } = props;
  const [isBusy, setBusy] = useState(false);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    await action();
    setBusy(false);
  };
  return (
    <li
      aria-label={title}
      className="flex items-start gap-3 border-b border-line py-2.5 last:border-0"
    >
      <Icon size={15} aria-hidden className="mt-0.5 shrink-0 text-fg-faint" />
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 font-medium break-words">{title}</p>
        <p className="text-fg-muted">{description}</p>
        <p className="text-xs text-fg-faint">
          {verb}{' '}
          <time dateTime={at} title={formatDateTime(at)}>
            {formatRelative(at)}
          </time>{' '}
          by {actor}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <Button disabled={isBusy} onClick={() => void run(onRestore)}>
          Restore
        </Button>
        <Button variant="ghost" disabled={isBusy} onClick={() => void run(onDelete)}>
          Delete for good…
        </Button>
      </div>
    </li>
  );
}
