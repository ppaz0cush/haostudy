import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useWhenLeaving } from '../hooks/use-when-leaving';
import { cn } from '../lib/cn';

interface InlineEditProps {
  label: string;
  value: string;
  onCommit: (value: string) => void;
  placeholder?: string;
  /** Grows with its content and keeps line breaks out of titles. */
  multiline?: boolean;
  required?: boolean;
  autoFocus?: boolean;
  onDone?: () => void;
  className?: string;
}

/**
 * Text that is edited where it is shown. Enter or leaving in any way commits, also when the field
 * disappears or the page is closed. Escape restores.
 */
export function InlineEdit({
  label,
  value,
  onCommit,
  placeholder,
  multiline,
  required,
  autoFocus,
  onDone,
  className,
}: InlineEditProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  /** What is typed, but not committed yet. Enter ends the field twice: it loses the focus and disappears. */
  const uncommitted = useRef<string | null>(null);
  /** What had the focus before the field opened. The keys go on there, for example in a table. */
  const cameFrom = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!autoFocus) return;
    // Later than a menu that has opened the field: it gives the focus back first, which would end the editing.
    queueMicrotask(() => {
      cameFrom.current = document.activeElement as HTMLElement | null;
      field.current?.focus();
      field.current?.select();
    });
  }, [autoFocus]);

  const commit = () => {
    const next = uncommitted.current?.replace(/\s*\n\s*/g, ' ').trim();
    uncommitted.current = null;
    if (next !== undefined && next !== value && (next || !required)) onCommit(next);
  };
  useWhenLeaving(commit);

  const leave = () => {
    field.current?.blur();
    cameFrom.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' && !(multiline && event.shiftKey)) {
      event.preventDefault();
      leave();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      uncommitted.current = null;
      leave();
    }
  };

  return (
    <textarea
      ref={field}
      aria-label={label}
      rows={1}
      spellCheck={false}
      placeholder={placeholder}
      value={draft ?? value}
      onChange={(event) => {
        uncommitted.current = event.target.value;
        setDraft(event.target.value);
      }}
      onBlur={() => {
        commit();
        setDraft(null);
        onDone?.();
      }}
      onKeyDown={onKeyDown}
      className={cn(
        '-mx-1 block field-sizing-content w-[calc(100%+0.5rem)] resize-none rounded-sm bg-transparent px-1 outline-none hover:bg-hover focus:bg-bg focus:ring-1 focus:ring-accent',
        !multiline && 'overflow-hidden whitespace-nowrap',
        className,
      )}
    />
  );
}
