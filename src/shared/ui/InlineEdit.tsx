import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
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

/** Text that is edited where it is shown. Enter or leaving commits, Escape restores. */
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
  const cancelled = useRef(false);

  useEffect(() => {
    if (!autoFocus) return;
    field.current?.focus();
    field.current?.select();
  }, [autoFocus]);

  const finish = () => {
    const next = draft?.replace(/\s*\n\s*/g, ' ').trim();
    if (!cancelled.current && next !== undefined && next !== value && (next || !required)) {
      onCommit(next);
    }
    cancelled.current = false;
    setDraft(null);
    onDone?.();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Enter' && !(multiline && event.shiftKey)) {
      event.preventDefault();
      event.currentTarget.blur();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      cancelled.current = true;
      event.currentTarget.blur();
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
      onChange={(event) => setDraft(event.target.value)}
      onBlur={finish}
      onKeyDown={onKeyDown}
      className={cn(
        '-mx-1 block field-sizing-content w-[calc(100%+0.5rem)] resize-none rounded-sm bg-transparent px-1 outline-none hover:bg-hover focus:bg-bg focus:ring-1 focus:ring-accent',
        !multiline && 'overflow-hidden whitespace-nowrap',
        className,
      )}
    />
  );
}
