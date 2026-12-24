import type { Readiness } from '@/domain';
import { RATING_CHOICES } from '@/features/questions';
import { cn } from '@/shared/lib/cn';

/** The best answers first, so that progress grows from the left. */
const ORDER = [...RATING_CHOICES].toReversed();

/** Shows at a glance how well a set of questions is known. */
export function ConfidenceBar({
  byConfidence,
  className,
}: {
  byConfidence: Readiness['byConfidence'];
  className?: string;
}) {
  const parts = ORDER.filter(({ value }) => byConfidence[value] > 0);
  const label = parts
    .map(({ value, label: name }) => `${byConfidence[value]} ${name.toLowerCase()}`)
    .join(', ');
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn('flex h-2 gap-px overflow-hidden rounded-full bg-active', className)}
    >
      {parts.map(({ value, tone }) => (
        <span
          key={value}
          data-tone={tone}
          style={{ flexGrow: byConfidence[value] }}
          className={value === 0 ? 'bg-line-strong' : 'bg-tone-solid'}
        />
      ))}
    </span>
  );
}
