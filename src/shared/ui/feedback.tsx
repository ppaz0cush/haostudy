import type { LucideIcon } from 'lucide-react';
import { LoaderCircle } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../lib/cn';
import { Button } from './Button';

interface EmptyStateProps {
  icon?: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn('flex flex-col items-center justify-center px-6 py-10 text-center', className)}
    >
      {Icon && <Icon size={22} strokeWidth={1.5} aria-hidden className="mb-2 text-fg-faint" />}
      <p className="font-medium">{title}</p>
      {description && <p className="mt-0.5 max-w-90 text-fg-muted">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

/** Appears only after a moment, so fast loads do not flicker. */
export function Loading({ label = 'Loading…', className }: { label?: string; className?: string }) {
  return (
    <div
      role="status"
      className={cn(
        'flex animate-appear items-center justify-center gap-2 p-6 text-fg-faint',
        className,
      )}
    >
      <LoaderCircle size={15} aria-hidden className="animate-spin" />
      {label}
    </div>
  );
}

/** In the place of something that `useLoaded` has not got. */
export function LoadProblem({ reason, onRetry }: { reason: string; onRetry: () => void }) {
  return (
    <EmptyState
      title="This could not be loaded"
      description={reason}
      action={<Button onClick={onRetry}>Try again</Button>}
    />
  );
}
