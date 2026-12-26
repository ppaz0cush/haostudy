import type { LucideIcon } from 'lucide-react';
import type { ColorName, TextPart } from '@/domain';
import { cn } from '@/shared/lib/cn';
import { formatShortcut } from '@/shared/shortcuts';
import { Dot } from '@/shared/ui/Tag';

export interface Result {
  id: string;
  group: string;
  label: string;
  hint?: string | undefined;
  icon: LucideIcon;
  tone?: ColorName;
  shortcut?: string;
  /** Where the words are, if somebody could not tell. */
  place?: string | undefined;
  /** The text around the words. */
  passage?: readonly TextPart[] | undefined;
  /** `newTab` is true for Ctrl+Enter and Ctrl+click. */
  run: (newTab: boolean) => void;
}

interface ResultRowProps {
  id: string;
  result: Result;
  isActive: boolean;
  onActivate: () => void;
  onChoose: (newTab: boolean) => void;
}

export function ResultRow({ id, result, isActive, onActivate, onChoose }: ResultRowProps) {
  const { label, hint, icon: Icon, tone, shortcut, place, passage } = result;
  const hasSecondLine = place !== undefined || passage !== undefined;
  return (
    <div
      id={id}
      role="option"
      tabIndex={-1}
      aria-selected={isActive}
      onPointerMove={onActivate}
      onClick={(event) => onChoose(event.ctrlKey || event.metaKey)}
      className={cn('rounded-md px-2', hasSecondLine && 'pb-1.5', isActive && 'bg-active')}
    >
      <div className={cn('flex items-center gap-2.5', hasSecondLine ? 'h-7' : 'h-8')}>
        {tone ? (
          <Dot tone={tone} className="mx-[3px]" />
        ) : (
          <Icon size={14} aria-hidden className="shrink-0 text-fg-muted" />
        )}
        <span className="min-w-0 flex-1 truncate">{label}</span>
        {hint && <span className="max-w-52 truncate text-xs text-fg-faint">{hint}</span>}
        {shortcut && <span className="text-xs text-fg-faint">{formatShortcut(shortcut)}</span>}
      </div>
      {hasSecondLine && (
        <p className="ml-6 line-clamp-2 text-xs text-fg-muted">
          {place && <span className="text-fg-faint">{place}</span>}
          {place && passage && ' · '}
          {passage?.map(({ text, isHit }, index) =>
            isHit ? (
              <mark key={index} className="bg-transparent font-semibold text-fg">
                {text}
              </mark>
            ) : (
              text
            ),
          )}
        </p>
      )}
    </div>
  );
}
