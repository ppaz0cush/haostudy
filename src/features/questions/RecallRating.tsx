import { CONFIDENCE_LEVELS, type Confidence } from '@/domain';
import { cn } from '@/shared/lib/cn';
import { useShortcut } from '@/shared/shortcuts';
import { CONFIDENCE_CHOICES } from './labels';

interface RecallRatingProps {
  value: Confidence | null;
  onRate: (confidence: Confidence) => void;
}

/** Five answers to "how well did you know it?", also on the keys 1 to 5. */
export function RecallRating({ value, onRate }: RecallRatingProps) {
  useShortcut(CONFIDENCE_LEVELS.map(String), (event) => {
    const level = CONFIDENCE_LEVELS.find((candidate) => String(candidate) === event.key);
    if (level) onRate(level);
  });
  return (
    <div role="group" aria-label="How well did you recall it?" className="flex gap-1.5">
      {CONFIDENCE_CHOICES.map((choice) => (
        <button
          key={choice.value}
          type="button"
          data-tone={choice.tone}
          aria-pressed={choice.value === value}
          onClick={() => onRate(choice.value)}
          className={cn(
            'flex h-9 min-w-0 flex-1 items-center justify-center gap-1.5 rounded-md border border-line-strong font-medium hover:border-tone-line hover:bg-tone-bg hover:text-tone-fg',
            choice.value === value && 'border-tone-solid bg-tone-bg text-tone-fg',
          )}
        >
          <kbd className="text-xs text-fg-faint">{choice.value}</kbd>
          <span className="truncate">{choice.label}</span>
        </button>
      ))}
    </div>
  );
}
