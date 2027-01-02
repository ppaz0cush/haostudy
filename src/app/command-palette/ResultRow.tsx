import { Compass, type LucideIcon } from 'lucide-react';
import type { ColorName, TextPart } from '@/domain';
import { cn } from '@/shared/lib/cn';
import { formatShortcut, SHORTCUTS } from '@/shared/shortcuts';
import { Kbd } from '@/shared/ui/Kbd';
import { Dot } from '@/shared/ui/Tag';

export interface Result {
  id: string;
  group: string;
  label: string;
  /** The other name of a concept by which it was found. */
  otherName?: string;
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
  /** This is no result, but shows more of them, and the search stays open. */
  isMore?: true;
  /** Shows the surroundings of a concept. Only a concept has them. */
  explore?: (newTab: boolean) => void;
}

interface ResultRowProps {
  id: string;
  result: Result;
  isActive: boolean;
  onActivate: () => void;
  onChoose: (newTab: boolean) => void;
  onExplore: (newTab: boolean) => void;
}

export function ResultRow({
  id,
  result,
  isActive,
  onActivate,
  onChoose,
  onExplore,
}: ResultRowProps) {
  const { label, otherName, hint, icon: Icon, tone, shortcut, place, passage, explore } = result;
  const hasSecondLine = place !== undefined || passage !== undefined;
  const firstLine = hasSecondLine ? 'h-7' : 'h-8';
  return (
    <div onPointerMove={onActivate} className={cn('rounded-md', isActive && 'bg-active')}>
      {explore && (
        // Beside the option and not in it, where a screen reader would not find it. It floats, so that only the first line gives way to it.
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Explore ${label}`}
          onClick={(event) => onExplore(event.ctrlKey || event.metaKey)}
          className={cn(
            'float-right flex items-center gap-1.5 rounded-md px-2 text-xs text-fg-faint hover:bg-hover hover:text-fg',
            firstLine,
          )}
        >
          <Compass size={14} aria-hidden />
          {isActive && (
            <>
              Explore <Kbd>{formatShortcut(SHORTCUTS.exploreResult.keys)}</Kbd>
            </>
          )}
        </button>
      )}
      <div
        id={id}
        role="option"
        tabIndex={-1}
        aria-selected={isActive}
        aria-keyshortcuts={explore && 'Alt+Enter'}
        onClick={(event) => onChoose(event.ctrlKey || event.metaKey)}
        className={cn('px-2', hasSecondLine && 'pb-1.5')}
      >
        <div className={cn('flex items-center gap-2.5', firstLine)}>
          {tone ? (
            <Dot tone={tone} className="mx-[3px]" />
          ) : (
            <Icon size={14} aria-hidden className="shrink-0 text-fg-muted" />
          )}
          <span className="min-w-0 flex-1 truncate">
            {label}
            {otherName && <span className="text-fg-muted"> · {otherName}</span>}
          </span>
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
    </div>
  );
}
