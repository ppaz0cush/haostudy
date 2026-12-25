import { cn } from '../lib/cn';

export interface Progress {
  label: string;
  /** From 0 to 1; null when it cannot be measured. */
  value: number | null;
}

/** For work that takes longer than a moment. */
export function ProgressBar({ label, value }: Progress) {
  const percent = value === null ? null : Math.round(value * 100);
  return (
    <div>
      <div className="flex justify-between gap-4 text-fg-muted">
        <span>{label}</span>
        {percent !== null && <span className="tabular-nums">{percent}%</span>}
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuenow={percent ?? undefined}
        className="mt-2 h-1.5 overflow-hidden rounded-full bg-active"
      >
        <div
          className={cn(
            'h-full rounded-full bg-accent-solid transition-[width] duration-200',
            percent === null && 'animate-pulse motion-reduce:animate-none',
          )}
          style={{ width: `${percent ?? 100}%` }}
        />
      </div>
    </div>
  );
}
