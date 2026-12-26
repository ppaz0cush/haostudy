import { Search, X } from 'lucide-react';
import type { ComponentProps, KeyboardEvent } from 'react';
import { cn } from '../lib/cn';

const FIELD =
  'w-full rounded-md border border-line-strong bg-bg px-2 text-fg outline-none focus:border-accent disabled:opacity-50';

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return <input className={cn(FIELD, 'h-7', className)} autoComplete="off" {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return <textarea className={cn(FIELD, 'resize-y py-1.5 leading-snug', className)} {...props} />;
}

/**
 * For a name or a title that is asked for in a form: Enter sends it, and Shift+Enter starts a new line. It grows with them
 * up to `MAX_LINES`.
 */
export function LineInput({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      rows={1}
      autoComplete="off"
      className={cn(
        FIELD,
        'block field-sizing-content max-h-[calc(5lh+0.5rem)] min-h-7 resize-none py-[3px]',
        className,
      )}
      onKeyDown={submitWithEnter}
      {...props}
    />
  );
}

function submitWithEnter(event: KeyboardEvent<HTMLTextAreaElement>) {
  if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
  event.preventDefault();
  event.currentTarget.form?.requestSubmit();
}

interface SearchInputProps extends Omit<ComponentProps<'input'>, 'value' | 'onChange'> {
  value: string;
  onValueChange: (value: string) => void;
}

export function SearchInput({
  value,
  onValueChange,
  onKeyDown,
  className,
  ...props
}: SearchInputProps) {
  return (
    <div className={cn('relative', className)}>
      <Search
        size={14}
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-2 -translate-y-1/2 text-fg-faint"
      />
      <Input
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          if (event.key !== 'Escape') return;
          event.preventDefault();
          if (value) onValueChange('');
          else event.currentTarget.blur();
        }}
        className="px-7"
        {...props}
      />
      {value && (
        <button
          type="button"
          aria-label="Clear"
          onClick={() => onValueChange('')}
          className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-sm p-0.5 text-fg-faint hover:text-fg"
        >
          <X size={13} aria-hidden />
        </button>
      )}
    </div>
  );
}
