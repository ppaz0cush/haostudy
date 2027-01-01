import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { useUncommittedInput } from '../hooks/use-uncommitted-input';
import { cn } from '../lib/cn';

const PAUSE = 1500;

interface InlineEditProps {
  label: string;
  value: string;
  onCommit: (value: string) => void;
  placeholder?: string;
  /** Long lines go on in the next one. Without it they are cut off, as in tables. */
  wrap?: boolean;
  required?: boolean;
  /** Why this cannot be taken, which is shown below the field. Nothing changes then, and what was typed stays in the field until it can be taken or is given up. */
  problemOf?: (value: string) => ReactNode;
  /** What could be only the beginning, and would do more than change this text. It is not taken while he may still be typing. */
  isRisky?: (value: string) => boolean;
  /** For a field that is only there while something is renamed. */
  autoFocus?: boolean;
  /** The field has lost the focus or has disappeared, for example together with its row in a table. */
  onDone?: () => void;
  className?: string;
}

/**
 * Text that is edited where it is shown. Shift+Enter starts a new line. Enter or leaving in any way commits, also when
 * the field disappears, the page is closed or the user switches to another window. Whoever comes back from there goes on in the
 * field. Escape restores what was there before. A field that is always there also commits when the user stops typing. One
 * for renaming does not: its row would move to another place in the table meanwhile.
 */
export function InlineEdit({
  label,
  value,
  onCommit,
  placeholder,
  wrap,
  required,
  problemOf,
  isRisky,
  autoFocus,
  onDone,
  className,
}: InlineEditProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  /** What is typed, but not committed yet. Enter ends the field twice: it loses the focus and disappears. */
  const uncommitted = useRef<string | null>(null);
  /** What was committed while the user was still in the field, for example by switching to another window. */
  const replaced = useRef<{ before: string; by: string } | null>(null);
  /** What had the focus before the field opened. The keys go on there, for example in a table. */
  const cameFrom = useRef<HTMLElement | null>(null);
  const isGivenUp = useRef(false);

  const findProblem = (typed: string | null): ReactNode => {
    const next = typed?.trim();
    return next === undefined || next === value ? null : problemOf?.(next);
  };
  const problem = findProblem(draft);

  useEffect(() => {
    if (!autoFocus) return;
    // Later than a menu that has opened the field: it gives the focus back first, which would end the editing.
    queueMicrotask(() => {
      // React runs this twice during development, and the second time the field has it already.
      if (document.activeElement !== field.current) {
        cameFrom.current = document.activeElement as HTMLElement | null;
      }
      field.current?.focus();
      field.current?.select();
    });
  }, [autoFocus]);

  const takeOver = () => {
    const typed = uncommitted.current?.trim();
    uncommitted.current = null;
    if (typed === undefined) return;
    const before = replaced.current?.by === value ? replaced.current.before : value;
    // The beginning of it may have been taken while he was typing.
    const next = findProblem(typed) ? before : typed;
    if (next === value || (!next && required)) return;
    replaced.current = { before, by: next };
    onCommit(next);
  };
  const input = useUncommittedInput(takeOver, autoFocus ? undefined : PAUSE);

  // Without this, whoever shows the field would show it again as soon as its row is back, and it takes the focus.
  const onDisappeared = useEffectEvent(() => onDone?.());
  useEffect(() => {
    const element = field.current;
    // Later, because React also runs this for a field that stays, to find mistakes during development.
    return () => queueMicrotask(() => element?.isConnected || onDisappeared());
  }, []);

  // The one that was in the way is gone or called something else, and he is not writing here any more.
  const hasProblem = Boolean(problem);
  const hadProblem = useRef(false);
  const onFree = useEffectEvent(() => {
    if (draft === null || document.activeElement === field.current) return;
    uncommitted.current = draft;
    takeOver();
    setDraft(null);
    onDone?.();
  });
  useEffect(() => {
    if (hadProblem.current && !hasProblem) onFree();
    hadProblem.current = hasProblem;
  }, [hasProblem]);

  const leave = () => {
    field.current?.blur();
    cameFrom.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (!problem) leave();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      isGivenUp.current = true;
      uncommitted.current = null;
      input.clear();
      // Unless it was changed elsewhere in the meantime.
      if (replaced.current?.by === value) onCommit(replaced.current.before);
      leave();
    }
  };

  const text = (
    <textarea
      ref={field}
      aria-label={label}
      aria-invalid={problem ? true : undefined}
      rows={1}
      spellCheck={false}
      placeholder={placeholder}
      value={draft ?? value}
      onChange={(event) => {
        uncommitted.current = event.target.value;
        setDraft(event.target.value);
        input.note(!isRisky?.(event.target.value));
      }}
      onBlur={(event) => {
        input.commit();
        const isComingBack = document.activeElement === event.currentTarget;
        const isRefused = problem && !isGivenUp.current;
        isGivenUp.current = false;
        // A space or a new line at the end is not committed, but the next word follows after it.
        setDraft(isRefused || (isComingBack && draft && /\s$/.test(draft)) ? draft : null);
        if (isComingBack || isRefused) return;
        replaced.current = null;
        onDone?.();
      }}
      onKeyDown={onKeyDown}
      className={cn(
        '-mx-1 block field-sizing-content max-h-[5lh] w-[calc(100%+0.5rem)] resize-none rounded-sm bg-transparent px-1 outline-none hover:bg-hover focus:bg-bg focus:ring-1 focus:ring-accent',
        !wrap && 'overflow-x-hidden whitespace-pre',
        className,
      )}
    />
  );
  if (!problemOf) return text;
  return (
    <div className="relative w-full min-w-0">
      {text}
      {problem}
    </div>
  );
}
