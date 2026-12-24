import type { ColorName } from '@/domain';
import { cn } from '../lib/cn';

const TONES: readonly ColorName[] = ['gray', 'red', 'orange', 'amber', 'teal', 'green'];

/** Five small bars, e.g. for confidence. Null means that nothing was recorded yet. */
export function LevelMeter({ level, label }: { level: number | null; label: string }) {
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      data-tone={TONES[level ?? 0]}
      className="inline-flex gap-0.5"
    >
      {[1, 2, 3, 4, 5].map((step) => (
        <span
          key={step}
          className={cn(
            'h-3 w-1.5 rounded-[2px]',
            step <= (level ?? 0) ? 'bg-tone-solid' : 'bg-active',
          )}
        />
      ))}
    </span>
  );
}
